import test from 'node:test'
import assert from 'node:assert/strict'
import {renderable} from '../render.js'
import {collectDynamic,inspectDisplay,dynamicListing} from '../dynamic.js'
const now=Date.parse('2026-12-18T10:30:00+05:30')
const url='https://bhashini.gov.in/sahyogi/hackathon/new-hackathon'
const control={label:'Register Now',href:'',disabled:false}
const current={text:'Registrations are now open! Registration Opens\t17 December 2026\nLast Date for Registration and Proposal Submission\t21 December 2026',controls:[control]}
test('dynamic displays allow only the fixed public event paths without credentials',()=>{
  assert.ok(renderable(url))
  for(const bad of ['https://linkedin.com/posts/foo','https://hack2skill.com/login','https://bhashini.gov.in.evil.example/hackathon','https://x@bhashini.gov.in/hackathon','https://hack2skill.com/event/a?redirect=b'])assert.equal(renderable(bad),false)
})
test('a disabled action, a login wall and a closed registration cannot be labeled active',()=>{
  assert.equal(inspectDisplay(current,now).state,'action')
  assert.equal(inspectDisplay({...current,controls:[{...control,disabled:true}]},now).state,'unknown')
  assert.equal(inspectDisplay({...current,controls:[{...control,href:'https://hack2skill.com/login'}]},now).state,'signin')
  assert.equal(inspectDisplay({...current,text:'Registration Closed!'},now).state,'closed')
  assert.equal(inspectDisplay(current,Date.parse('2026-12-24')).state,'closed')
  assert.equal(inspectDisplay(current,Date.parse('2026-12-15')).state,'upcoming')
})
test('BHASHINI follows public detail links once, counts closed calls and ignores other domains',async()=>{
  const stale=url+'-closed'
  const directory={controls:[url,url,stale,'https://unrelated.example/'].map(href=>({label:'View More',href}))}
  const result=await collectDynamic('bhashini','list',async u=>u==='list'?directory:u===stale?{...current,text:'Registration Closed!'}:current,now)
  assert.equal(result.rows.length,1)
  assert.equal(result.excluded.length,1)
  assert.equal(result.rows[0].deadline,'2026-12-21T18:29:59.000Z')
})
test('Hack2skill needs local participation evidence and a real competition',()=>{
  const item={...current,text:'NEST 3.0\nRegistration closes in (24 January 2027, 23:59 IST) Teams of 1 to 4. Grand Finale in Hyderabad'}
  const row=dynamicListing('hack2skill','https://hack2skill.com/event/nest3/',item,now)
  assert.equal(row.team,'1 to 4')
  assert.equal(dynamicListing('hack2skill',url,{...item,text:item.text.replace('Grand Finale in Hyderabad','International hackathon')},now),undefined)
})

test('application login redirects and a linked registration step remain distinct from the event page',()=>{
  assert.equal(inspectDisplay({loginRequired:true},now).state,'signin')
  const link='https://hack2skill.com/event/sample/'
  const page={text:'Local hackathon\nOpen to participants across India. LAST DATE TO REGISTER Fri 01 Jan 2027',controls:[{...control,href:link+'registration'}]}
  assert.equal(dynamicListing('hack2skill',link,page,now).applicationStep.url,link+'registration')
})
test('iStart joins dated notices to their details and ignores past workshops',async()=>{
  const directory={text:'Oct 25, 2026\nPast workshop\nDec 25, 2026\nJaipur hackathon',controls:[100,101].map(i=>({href:'https://istart.rajasthan.gov.in/events/'+i,label:'KNOW MORE'}))}
  const result=await collectDynamic('rajasthan','list',async u=>u==='list'?directory:current,now)
  assert.equal(result.rows.length,1)
  assert.equal(result.rows[0].title,'Jaipur hackathon')
  assert.ok(result.rows[0].url.endsWith('/101'))
})
