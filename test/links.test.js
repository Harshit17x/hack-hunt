import test from 'node:test'
import assert from 'node:assert/strict'
import {checkLink,inspect,visit,publicAddress,destinations} from '../links.js'

const url='https://events.example.com/build'
const page={code:200,body:'<h1>Test</h1><p>Team size</p><p>2 - 4</p><button>Apply now</button>',final:'https://hack.devfolio.co/',method:'GET'}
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
