import test from 'node:test'
import assert from 'node:assert/strict'
import {discover,discovery} from '../discovery.js'
import {inspect,sixHours} from '../links.js'
import {sources,results} from '../scraper.js'
import {coverage} from '../directory.js'

test('new registry has one row per collector and the original register remains distinct',()=>{
  assert.equal(sources.length,new Set(sources.map(([id])=>id)).size)
  const rows=coverage({},[])
  assert.equal(rows.length,new Set(rows.map(s=>s.id)).size)
  for(const {id,url} of discovery)assert.ok(rows.some(s=>s.id===id && s.url===url && !s.planned))
})

test('Scrapy batches due sources, preserves prior results on error and retries independently',async()=>{
  const previous=Object.fromEntries(discovery.map(({id,url})=>[id,{success:10,checked:10,url,rows:[{id}]}]))
  const now=10+sixHours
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
