import test from 'node:test'
import assert from 'node:assert/strict'
import {calendar,platformListing,myGov,govIndia,safeLink,unstopDetails,mission,kerala} from '../collectors.js'
import {collect,results,sources} from '../scraper.js'

const example = {id:'u1',title:'2027 Buildathon', org:'New Labs', city:'Mumbai', platform:'Unstop',
  mode:'Hybrid', deadline:'2027-05-28T10:00Z',url:'https://example.com/apply'}
const event = platformListing(example)
test('India eligibility does not follow an Indian sponsor to an overseas venue',()=>{
  assert.equal(event.category,'Company')
  assert.equal(platformListing({...example,org:'IIT Kanpur',city:'Tokyo'}),undefined)
  assert.equal(platformListing({...example,mode:'Online',title:'Global Hackathon',org:'IIT Kanpur'}),undefined)
  assert.equal(platformListing({...example,mode:'Online',org:'IIT Kanpur'}).category,'College')
  assert.equal(platformListing({...example,title:'Cash quiz'}),undefined)
  assert.equal(safeLink('javascript:alert(1)'),'')
  assert.equal(safeLink('https://secret@example.org'),'')
})
test('calendar extracts folded lines and prizes without treating starts as registrations',()=>{
  const input = [
    'BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:u1@brabble.ai','SUMMARY:Test hackathon closes',
    'DTSTART:20270528T100000Z','DESCRIPTION:New Labs · via Unstop\\nPrize: ₹50K\\nRegistra',
    ' tion closes at this time.','URL:https://example.com/apply','LOCATION:Mumbai','END:VEVENT','END:VCALENDAR'
  ].join('\r\n')
  const [match]=calendar(input)
  assert.equal(match.prize,'₹50K')
  assert.equal(match.deadline,event.deadline)
  assert.equal(match.title,'Test hackathon')
  assert.deepEqual(calendar(input.replace('closes at','starts at')),[])
})
test('official notices skip closed events, and keep submission windows distinct',()=>{
  const input='<div class="challenge_item"><div class="sbm-open"></div><span class="subm-last-date">01/01/2027 - 25/01/2027</span><div class="chl_info"><h3 class="chl-title"><a href="https://example.com">Rail Hackathon</a></h3></div></div>'
  assert.equal(myGov(input)[0].until,'2027-01-25T18:29:59.000Z')
  assert.equal(myGov(input)[0].deadline,undefined)
  assert.equal(myGov(input.replace('Hackathon','Survey')).length,0)
  assert.deepEqual(govIndia('<ul><li><a class="grid_title">Hackathon</a><span class="closed">Closed</span></li></ul>'),[])
  assert.throws(()=>mission('<h1>site down</h1>'))
})
test('Unstop details keep the first deadline and team size',()=>{
  const result=unstopDetails('<h1>Title</h1><div class="reg_box"><div class="item">Team Size <strong>2-4</strong></div></div><div class="dates_box"><ul><li><strong>20 Dec\'26, 11:59 PM IST</strong>Registration Deadline</li></ul></div>')
  assert.equal(result.team,'2-4')
  assert.equal(result.deadline,'2026-12-20T18:29:00.000Z')
})
test('Kerala events only carry the event date, never an invented application deadline',()=>{
  const input = {name:'State Hackathon',start_date:'2027-02-01',link:'https://example.com/register'}
  const matches = kerala(JSON.stringify({data:[input,{...input,name:'Networking day'}]}))
  assert.equal(matches.length,1)
  assert.equal(matches[0].category,'Government')
  assert.equal(matches[0].until,'2027-01-31T18:30:00.000Z')
  assert.equal(matches[0].deadline,undefined)
  assert.deepEqual(kerala('[]'),[])
})
test('deduplicate by route and expire with no refresh',()=>{
  const state={calendar:{success:1,rows:[event]},latest:{success:2,rows:[{...event,id:'t2',team:'4'}]}}
  const {events}=results(state,5)
  assert.equal(events.length,1)
  assert.equal(events[0].team,'4')
  assert.equal(results(state,Date.parse(event.deadline)).events.length,0)
})
test('a failed source keeps its previous snapshot while fresh sources are cached',async()=>{
  const now=Date.now()
  const previous=Object.fromEntries(sources.map(([id])=>[id,{checked:now,success:now,rows:[]}]))
  previous.calendar={success:1,checked:1,rows:[event]}
  let attempts=0
  const updated=await collect(previous,async()=>{attempts++;throw Error('test timeout')},now)
  assert.equal(attempts,1)
  assert.equal(updated.calendar.error,true)
  assert.equal(updated.calendar.rows[0].id,event.id)
  assert.equal(updated.calendar.success,1)
})

test('Unstop event stages and round deadlines remain distinct from registration',()=>{
  const info=unstopDetails('<h1>Demo</h1><div class="reg_box"></div><div id="detail-tab"><p class="default-editor">AI and robotics</p></div><div class="round-info"><h3>Final pitch</h3></div><ul class="dates_box"><li><strong>20 Dec 2026 IST</strong><span>Presentation</span></li></ul>')
  assert.deepEqual(info.stages,['Final pitch'])
  assert.deepEqual(info.topics,['AI','Robotics'])
  assert.equal(info.dates[0].name,'Presentation')
  assert.equal(info.deadline,undefined)
})
