import {app} from '../server.js'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'

test('local read API works without login and rejects unknown sources and files',async t=>{
  const {server}=await app()
  server.listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const get=(path,options)=>fetch('http://127.0.0.1:'+server.address().port+path,options)
  const {events,status,audit,last,next}=await (await get('/api/events')).json()
  assert.ok(Array.isArray(events) && status.length>=72 && status.some(s=>s.id==='hackindia'))
  assert.ok(audit.checked<=audit.total)
  if(last)assert.equal(next-last,1800000)
  const report=await get('/api/registration-links.csv')
  assert.match(report.headers.get('content-disposition'),/attachment/)
  assert.match(await report.text(),/Application page/)
  assert.equal((await get('/api/details?id=https://example.com')).status,404)
  assert.equal((await get('/api/refresh')).status,405)
  assert.equal((await get('/.cache/events.json')).status,404)
  assert.equal((await get('/.git/config')).status,404)
})

test('a half-hour tick refreshes listings and checks due links even without a browser, with no overlapping cycles',async t=>{
  const interval=30*60*1000
  t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2026,11,18)})
  const times=[],checks=[]
  const {server,refresh}=await app({
    loadState:async()=>({}),loadChecks:async()=>({}),loadPosters:async()=>({}),
    update:async force=>{assert.ok(force);times.push(Date.now());return {}},
    check:async(_,__,options)=>checks.push(options.force)
  })
  t.after(()=>server.emit('close'))
  const first=refresh()
  assert.equal(first,refresh())
  await first
  t.mock.timers.tick(interval-1)
  assert.equal(times.length,1)
  t.mock.timers.tick(1)
  assert.equal(times.length,2)
  await refresh()
  t.mock.timers.tick(interval)
  await refresh()
  assert.equal(times[2]-times[0],interval*2)
  // Links are looked at every cycle, but only reopened when their own six hours are up.
  assert.deepEqual(checks,[undefined,undefined,undefined])
})
