import test from 'node:test'
import assert from 'node:assert/strict'
import {discover,discovery} from '../discovery.js'
import {inspect,refreshEvery} from '../links.js'
import {sources,results} from '../scraper.js'
import {coverage} from '../directory.js'

test('new registry has one row per collector and the original register remains distinct',()=>{
  assert.equal(sources.length,new Set(sources.map(([id])=>id)).size)
  const rows=coverage({},[])
  assert.equal(rows.length,new Set(rows.map(s=>s.id)).size)
  for(const {id,url,home} of discovery)assert.ok(rows.some(s=>s.id===id && s.url===(home||url) && !s.planned))
})

test('Scrapy batches due sources, preserves prior results on error and retries independently',async()=>{
  const previous=Object.fromEntries(discovery.map(({id,url})=>[id,{success:10,checked:10,url,rows:[{id}]}]))
  const now=10+refreshEvery
  await discover(previous,now-1,false,()=>assert.fail())
  const cached=await discover(previous,now,false,async ids=>{
    assert.equal(ids.length,discovery.length)
    return {...previous,techsnap:{error:true,reason:'HTTP 403'}}
  })
  assert.equal(cached.techsnap.reason,'HTTP 403')
  assert.equal(cached.techsnap.success,10)
  assert.equal(cached.techsnap.rows.length,1)
  const fresh=await discover(cached,now+600000,false,async ids=>{
    assert.deepEqual(ids,['techsnap'])
    return {techsnap:{url:previous.techsnap.url,rows:[]}}
  })
  assert.equal(fresh.techsnap.rows.length,0)
  assert.ok(!fresh.techsnap.error)
})

test('a directory can add a route without discarding a known registration deadline',()=>{
  const event={id:'goa',title:'Goa Buildathon 27',org:'Goa',city:'Goa',url:'https://unstop.com/hackathons/goa',platform:'Unstop',deadline:'2026-12-31'}
  const extra={...event,title:event.title.toUpperCase(),org:'Directory',url:'https://goa.devfolio.co/',platform:'Devfolio',deadline:undefined,until:'2027-01-16'}
  const {events}=results({latest:{rows:[event],success:100},contesthunt:{rows:[extra],success:101}},50)
  assert.equal(events.length,1)
  assert.equal(events[0].alternate.url,extra.url)
  assert.equal(events[0].deadline,event.deadline)
})

test('a feed replaces Brabble’s redirect with the host’s own page and adds the poster',()=>{
  const event={id:'unstop-1',title:'Craft N Code (Haryana)',org:'IIIT',city:'',mode:'Online',url:'https://brabble.ai/s/unstop-1',platform:'Unstop',deadline:'2026-12-31T01:46:00.000Z'}
  const direct={...event,id:'direct',url:'https://unstop.com/hackathons/craft-n-code-haryana-1',poster:'https://img.example.org/a.png'}
  const {events}=results({latest:{rows:[event],success:100},unstopstates:{rows:[direct],success:101}},50)
  assert.equal(events.length,1)
  assert.deepEqual([events[0].id,events[0].url,events[0].poster],['unstop-1',direct.url,direct.poster])
})

test('one event on two sites merges by name with the same state or closing day, never on a generic name',()=>{
  const event={id:'a',title:'SKYVEX’27',org:'TIT',city:'Bhopal',mode:'In-person',url:'https://unstop.com/hackathons/a-1',platform:'Unstop',deadline:'2027-01-09T18:30:00.000Z'}
  const other={...event,id:'b',title:'SKYVEX 2027 – National Finals',city:'',url:'https://skyvex.devfolio.co/',platform:'Devfolio',deadline:'2027-01-09T18:29:00.000Z'}
  const count=(first,second)=>results({latest:{rows:[first],success:100},devfolioapi:{rows:[second],success:101}},50).events.length
  assert.equal(count(event,other),1)
  assert.equal(count(event,{...other,city:'Kochi'}),2)
  assert.equal(count(event,{...other,deadline:'2027-02-20T18:29:00.000Z'}),2)
  assert.equal(count({...event,title:'Hackathon 2027'},{...other,title:'Hackathon 2027'}),2)
})

test('HackIndia requires an enabled control and open registration',()=>{
  const final='https://hackindia.org/2027/event'
  const check=body=>inspect({body,final,method:'GET',code:200},final).state
  assert.equal(check('Registration open <button>Register now →</button>'),'action')
  assert.equal(check('Registration open <button disabled>Register now →</button>'),'unknown')
  assert.equal(check('Registration closed <button>Register now →</button>'),'closed')
})

test('Polyground sign-up links preserve the host’s precise registration cutoff',()=>{
  const final='https://polyground.app/events/example'
  const body='Registration Open<div>Registration Deadline</div>Sat, Dec 19, 2099, 10:00 AM UTC<a href="/auth/signup?callbackUrl=/hackathons/example">Sign Up to Register</a>'
  const result=inspect({body,final,method:'GET',code:200},final)
  assert.equal(result.state,'signin')
  assert.equal(result.details.deadline,'2099-12-19T10:00:00.000Z')
})

test('initials in front of a name do not make a second listing',()=>{
  const event={id:'nsm',title:'AI for Science Hackathon 2027',org:'National Supercomputing Mission',city:'',url:'https://form.example.org/a',platform:'Jotform',deadline:'2027-01-04T18:29:00.000Z'}
  const copy={...event,id:'copy',title:'NSM – AI for Science Hackathon 2027',url:'https://internshala.com/competitions/nsm/',platform:'Internshala',deadline:'2027-01-04T18:29:59.000Z'}
  const {events}=results({nsm:{rows:[event],success:100},internshala:{rows:[copy],success:101}},50)
  assert.equal(events.length,1)
  assert.equal(events[0].alternate.platform,'Internshala')
})

test('a short link and the host page are one event, with the date the host publishes',()=>{
  const short={id:'b',title:'Ti Forge 2.0',org:'Rajalakshmi Engineering College, Chennai',platform:'Unstop',mode:'Offline',city:'Chennai',url:'https://brabble.ai/s/unstop-1885153',deadline:'2027-01-18T18:30:00.000Z',source:'https://brabble.ai/hackathons'}
  const host={id:'u',title:'Ti Forge 2.0',org:'Rajalakshmi Engineering College',platform:'Unstop',city:'Chennai',region:'Tamil Nadu',url:'https://unstop.com/hackathons/ti-forge-20-chennai-1885153',deadline:'2027-01-01T06:42:00.000Z'}
  const {events}=results({brabble:{rows:[short],success:100},unstopstates:{rows:[host],success:101}},50)
  assert.equal(events.length,1)
  assert.equal(events[0].url,host.url)
  assert.equal(events[0].deadline,host.deadline)
})

test('27 and 2027 name the same edition, while two hosts on one site stay apart',()=>{
  const at={city:'Thrissur',region:'Kerala',deadline:'2027-01-06T18:29:00.000Z'}
  const rows=[{...at,id:'u',title:'HACKnSKY 2027',org:'Christ College of Engineering',platform:'Unstop',url:'https://unstop.com/hackathons/hacknsky-1863289'},
    {...at,id:'t',title:'HACKnSKY 2027',org:'Another College',platform:'Unstop',deadline:'2027-01-13T18:29:00.000Z',url:'https://unstop.com/hackathons/hacknsky-1863999'}]
  const other={...at,id:'e',title:'HacknSky 27',org:'DELTA',platform:'Eventopia',url:'https://eventopia.in/event/hacknsky'}
  const {events}=results({unstopstates:{rows,success:100},eventopia:{rows:[other],success:101}},50)
  assert.equal(events.length,2)
  assert.equal(events.find(e=>e.id==='u').alternate.platform,'Eventopia')
})

test('a shared name without a venue needs the same closing day, and one host closing twice in a minute is one event',()=>{
  const nexus={id:'m',title:'Hacknexus',org:'Mastermind Research',city:'',platform:'Unstop',url:'https://unstop.com/hackathons/hacknexus-1746846',deadline:'2026-12-30T18:30:00.000Z'}
  const other={id:'d',title:'Hack Nexus 2027',org:'Listed on Devfolio',city:'',platform:'Devfolio',url:'https://hack-nexus.devfolio.co/',deadline:'2026-12-31T18:29:00.000Z'}
  const vishwa={id:'v',title:'VishwaNova 2.0: National Level Project Hackathon',org:'MIT World Peace University',city:'Pune',platform:'Unstop',url:'https://unstop.com/hackathons/vishwanova-1830666',deadline:'2026-12-25T18:29:00.000Z'}
  const again={...vishwa,id:'w',title:vishwa.title+' 2027',url:'https://unstop.com/hackathons/vishwanova-1858769',deadline:'2026-12-25T18:29:30.000Z'}
  const {events}=results({unstopstates:{rows:[nexus,vishwa,again],success:100},devfolioapi:{rows:[other],success:101}},50)
  assert.deepEqual(events.map(e=>e.id).sort(),['d','m','v'])
})

test('a college near Delhi is one event whether a site says Uttar Pradesh or Delhi NCR',()=>{
  const row={id:'i',title:'HACKNOVATE 8.0',org:'ABESIT',city:'Ghaziabad',region:'Uttar Pradesh',platform:'Internshala',url:'https://internshala.com/competitions/hacknovate-8-0/',deadline:'2027-01-20T18:29:59.000Z'}
  const near={...row,id:'h',org:'Hack2skill',city:'Delhi NCR',region:'Delhi',platform:'Hack2skill',url:'https://hack2skill.com/event/hacknovate8',deadline:undefined,until:'2027-02-15T03:30:00.000Z'}
  const far={...near,id:'f',city:'Lucknow',region:'Uttar Pradesh',platform:'Internshala',url:'https://internshala.com/competitions/hacknovate-lucknow/',deadline:'2027-01-30T18:29:59.000Z'}
  const {events}=results({internshala:{rows:[row],success:100},techsnap:{rows:[near,far],success:101}},50)
  assert.deepEqual(events.map(e=>e.id).sort(),['f','i'])
})
