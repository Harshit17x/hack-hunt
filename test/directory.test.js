import test from 'node:test'
import assert from 'node:assert/strict'
import {directoryPage,coverage,register,assignCategory} from '../directory.js'
import {targets} from '../endpoints.js'
import {collect,sources} from '../scraper.js'
import {refreshEvery} from '../links.js'

test('the original 36 register entries have individual coverage, including manual LinkedIn',()=>{
  const rows = coverage({},[]).filter(item=>item.planned)
  assert.equal(rows.length,36)
  assert.equal(new Set(rows.map(x=>x.name)).size,36)
  assert.equal(rows.find(x=>x.name==='LinkedIn').kind,'Manual')
  assert.ok(register.every(({id})=>['brabble','unstop','linkedin'].includes(id)||sources.some(([key])=>key===id)))
  assert.equal(assignCategory({org:'Walmart Global Tech',title:'Sparkathon'}),'Company')
  assert.equal(assignCategory({org:'ISRO',title:'Space Hackathon'}),'Government')
})
test('a homepage is monitored without fabricating a registration for a past announcement',()=>{
  const fixture='<title>ISRO</title><p>'+('Updates '.repeat(15))+'</p><a href="/final">2026 Hackathon Grand Finale</a><a href="/new">AI Hackathon announcement</a>'
  const result=directoryPage('isro',fixture,targets.isro)
  assert.deepEqual(result.rows,[])
  assert.deepEqual(result.leads.map(x=>x.url),['https://www.isro.gov.in/new'])
  assert.equal(directoryPage('rajasthan','<div id="app"></div>',targets.rajasthan).kind,'Manual')
})
test('reviewed notices automatically disappear after their validity period',()=>{
  const old=directoryPage('ownly','',targets.ownly,Date.parse('2030-01-01'))
  assert.equal(old.rows.length,0)
  assert.equal(old.kind,'Reviewed')
})
test('refresh is due after half an hour even for the calendar',async()=>{
  const checked=1000
  const previous=Object.fromEntries(sources.map(([id])=>[id,{checked,success:checked,rows:[]}]))
  const latest=await collect(previous,async()=>assert.fail('unexpected refresh'),checked+refreshEvery-10)
  assert.equal(latest.calendar.checked,checked)
  const at=checked+refreshEvery
  for(const [key,value] of Object.entries(previous))if(key!=='calendar')value.checked=at
  let count=0
  await collect(previous,async()=>{count++;throw Error('test offline')},at)
  assert.equal(count,1)
  assert.equal(refreshEvery,1800000)
})

test('a university department is a campus host, not a government agency',()=>{
  const category=org=>assignCategory({org,title:'Code Relay',category:'College'})
  assert.equal(category('Bharati Vidyapeeth Deemed University Department of Engineering and Technology'),'College')
  assert.equal(category('Department of Computer Science, Karpagam Academy of Higher Education'),'College')
  assert.equal(category('Department of Science and Technology, Gujarat'),'Government')
  assert.equal(category('Institute of Governance, Government of Kerala'),'Government')
})
