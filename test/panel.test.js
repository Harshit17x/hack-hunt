import test from 'node:test'
import assert from 'node:assert/strict'
import {formatTeam,nextRun,panel,report} from '../panel.js'
import {refreshEvery,sixHours,inspect} from '../links.js'

const now=Date.UTC(2026,11,18)
const url='https://example.org/hack'
const alternate={url:'https://forms.example.org/register',platform:'Forms'}
const event={id:'example',platform:'Host',org:'Organizer',city:'Pune',title:'=Example',url,alternate,deadline:new Date(now+86400000).toISOString()}
const state={latest:{rows:[event],success:now,checked:now}}
test('the earliest partial cache controls the half-hour cycle, and empty or stale caches are due immediately',()=>{
  assert.equal(nextRun({},now),now)
  assert.equal(nextRun({...state,other:{checked:now+10}},now),now+1800000)
  assert.ok(nextRun({old:{checked:now-refreshEvery-1}},now)<now)
})
test('team sizes include ranges in organizer rules, individuals and fixed teams',()=>{
  const {details}=inspect({code:200,body:'Each team must consist of 4–6 members.',final:url},url)
  assert.equal(formatTeam(details.team),'4–6')
  assert.equal(formatTeam('1 to 4 Members'),'1–4')
  assert.equal(formatTeam('Individual'),'Solo')
  assert.equal(formatTeam(3),'3')
  assert.equal(formatTeam(),'')
})
test('inactive links are suppressed while the CSV retains both URLs and escapes formula titles',()=>{
  const checks={[url]:{checked:now,state:'broken',code:404},[alternate.url]:{checked:now,state:'signin',code:401}}
  const data=panel(state,checks,now)
  assert.equal(data.events[0].url,alternate.url)
  assert.equal(data.events[0].check.state,'signin')
  assert.equal(data.audit.checked,2)
  assert.match(report(data.links),/"'=Example"/)
  assert.match(report(data.links),/404/)
  checks[alternate.url].state='closed'
  assert.equal(panel(state,checks,now).events.length,0)
})
test('a manual browser check expires after six hours',()=>{
  const cache={latest:{...state.latest,rows:[{...event,browserChecked:new Date(now).toISOString()}]}}
  const checks={[url]:{checked:now,state:'unknown',code:200}}
  assert.equal(panel(cache,checks,now).events[0].check.state,'browser')
  assert.equal(panel(cache,checks,now+sixHours).events[0].check.state,'stale')
})

test('a broken downstream step prevents an active listing from being treated as open',()=>{
  const step={url:'https://example.org/form',platform:'Form'}
  const cache={latest:{...state.latest,rows:[{...event,applicationStep:step}]}}
  const data=panel(cache,{[url]:{checked:now,state:'action'},[step.url]:{state:'broken',checked:now}},now)
  assert.equal(data.events[0].availability,'Broken application step')
  assert.equal(data.links.length,3)
  assert.equal(data.audit.counts.broken,1)
  assert.match(report(data.links),/Broken application step/)
})

test('regional search distinguishes government sponsorship, campus calls and closed rounds',()=>{
  const gujarat={...event,alternate:undefined,id:'college',category:'College',mode:'In-person',city:'Surat',url:'https://example.org/campus'}
  const sponsored={...gujarat,id:'supported',city:'Ahmedabad',url:'https://example.org/sponsored',opens:'2027-01-01T00:00:00+05:30',governmentRole:'Government-sponsored'}
  const local={latest:{success:now,rows:[gujarat,sponsored]}}
  const data=panel(local,{[sponsored.url]:{state:'action'}},now)
  assert.ok(data.events.every(e=>e.region==='Gujarat'))
  assert.equal(data.events.find(e=>e.id==='college').governmentRole,undefined)
  assert.equal(data.events.find(e=>e.id==='supported').availability,'Opens later')
  assert.equal(data.archived.find(e=>e.title.includes('HackTheHurdle')).deadline,'2026-12-13')
  assert.equal(data.links.length,2)
})
