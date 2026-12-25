import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectUnstop,checkLink,inspect,visit,publicAddress,destinations} from '../links.js'

const url='https://events.example.com/build'
const page={code:200,body:'<h1>Test</h1><p>Team size</p><p>2 - 4</p><button>Apply now</button>',final:'https://hack.example.org/',method:'GET'}
test('private addresses and unsafe redirects cannot be contacted',async()=>{
  for(const ip of ['0.0.0.0','127.0.0.1','::1','192.168.1.2','10.0.0.1','169.254.169.254','172.16.1.10','::ffff:127.0.0.1'])assert.equal(publicAddress(ip),false)
  assert.equal(publicAddress('93.184.216.34'),true)
  for (const target of ['http://a.b','https://127.0.0.1','https://x.local/','https://user@x.org','https://abc.org:3000'])await assert.rejects(visit(target),/Unsupported destination/)
  await assert.rejects(visit(url,'GET',async()=>({code:302,location:url})),/Redirect loop/)
})
test('page and form checks are distinguished from blocked, closed, and broken destinations',async()=>{
  const item=inspect(page,page.final)
  assert.equal(item.state,'action')
  assert.equal(item.details.team,'2 - 4')
  assert.equal(inspect({...page,code:404},url).state,'broken')
  assert.equal(inspect({...page,code:403},url).state,'blocked')
  assert.equal(inspect({...page,body:'Registration is closed.'},page.final).state,'closed')
  assert.notEqual(inspect({...page,body:'External registration Overview Registration Reviews'},page.final).state,'closed')
  assert.equal(inspect({...page,code:503},url).state,'unknown')
  assert.equal(inspect({...page,method:'HEAD'},page.final).state,'reached')
  assert.equal((await checkLink(url,async()=>{throw Error('timeout')})).state,'unknown')
})
test('include alternate links and avoid checking a destination twice',()=>{
  assert.deepEqual(destinations([{url,alternate:{url:page.final}},{url}]),[url,page.final])
})
test('Devpost link checks request headers only',async()=>{
  const result=await visit('https://test.devpost.com/','GET',async(_,method)=>({method,code:200}))
  assert.equal(result.method,'HEAD')
})

test('registration copy, generic navigation and disabled buttons are insufficient',()=>{
  for(const body of ['<p>Register now</p>','<button disabled>Apply now</button>','<button aria-disabled="true">Register now</button>','<a href="#">Apply now</a>']){
    assert.equal(inspect({...page,body},page.final).state,'unknown')
  }
  assert.equal(inspect({...page,body:'This form is no longer accepting responses.<button>Apply now</button>'},page.final).state,'closed')
})
test('Unstop requires an event-specific link, an enabled registration action and a future deadline',()=>{
  const url='https://unstop.com/hackathons/sample-123'
  const html='<h1>Sample</h1><div class="reg_box">Team</div><div class="dates_box"><li>Registration Deadline <strong>20 Dec\'26, 11:59 PM IST</strong></li></div><a class="register_btns" href="https://unstop.com/competitions/123/register">Register</a>'
  const now=Date.parse('2026-12-18')
  assert.equal(inspectUnstop(html,url,now).state,'listed')
  assert.equal(inspectUnstop(html.replace('123','456'),url,now).state,'unknown')
  assert.equal(inspectUnstop(html,url,now+5*86400000).state,'closed')
})
test('forms require an enabled progression step and an actual form',()=>{
  const final='https://docs.google.com/forms/x'
  const body='<form><input type="text"><button>Next</button></form>'
  assert.equal(inspect({...page,final,body},final).state,'form')
  assert.equal(inspect({...page,final,body:body.replace('button>Next','button disabled>Next')},final).state,'unknown')
})
test('dynamic soft 404 is caught even when a web app returns 200',async()=>{
  const url='https://app.hidevs.xyz/hackathons/moss-inference-hackathon-2027'
  const verify=eventResponse=>checkLink(url,async()=>({...page,final:url,body:'<div></div>'}),async()=>({text:'Hackathon Not Found',controls:[],eventResponse}))
  assert.equal((await verify(503)).state,'unknown')
  const response=await verify(404)
  assert.equal(response.state,'broken')
})
test('secondary application steps are audited as distinct destinations',()=>{
  assert.deepEqual(destinations([{url,applicationStep:{url:page.final}}]),[url,page.final])
})
