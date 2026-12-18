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
  const {events,status}=await (await get('/api/events')).json()
  assert.ok(Array.isArray(events) && status.length>=6)
  assert.equal((await get('/api/details?id=https://example.com')).status,404)
  assert.equal((await get('/api/refresh')).status,405)
  assert.equal((await get('/.cache/events.json')).status,404)
  assert.equal((await get('/.git/config')).status,404)
})
