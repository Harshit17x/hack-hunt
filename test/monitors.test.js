import test from 'node:test'
import assert from 'node:assert/strict'
import {monitor,publicMentions,socialMonitor} from '../monitors.js'
import {coverage} from '../directory.js'

test('forecasts and closure reports are monitor evidence only',()=>{
  const data=monitor('infyUnstop','<p>HackWithInfy 2027 dates have not been announced.</p>','https://unstop.com/blog/hackwithinfy/amp')
  assert.equal(data.rows.length,0)
  assert.match(data.leads[0].name,/awaiting dates/)
  const info=coverage({infosys:{error:true,reason:'HTTP 403',rows:[]},infyUnstop:{success:10,url:data.leads[0].url,...data}},[]).find(s=>s.id==='infosys')
  assert.equal(info.kind,'Fallback')
  assert.match(info.reason,/HTTP 403/)
  assert.equal(info.count,0)
})
test('Gujarat index allows only relevant public articles on the expected host',()=>{
  const xml='<urlset><loc>https://www.justahmedabad.com/section/city/gujarat-incubator-hackathon</loc><loc>https://evil.example/section/city/stbi</loc><loc>https://www.justahmedabad.com/section/city/other</loc></urlset>'
  assert.equal(monitor('savliNews',xml).leads.length,1)
})
test('LinkedIn discovery uses partner links and optional web index without visiting LinkedIn',async()=>{
  const url='https://www.linkedin.com/posts/org_hackathon-india-2027'
  const mentions=publicMentions('<a href="'+url+'?tracking=xx">Event</a>')
  const offline=await socialMonitor([{mentions}],null,()=>assert.fail())
  assert.equal(offline.leads[0].url,url)
  const result=await socialMonitor([{mentions}],'dummy',async endpoint=>{
    assert.equal(endpoint.hostname,'api.search.brave.com')
    return {ok:true,json:async()=>({web:{results:[{title:'Hackathon India',url},{title:'Hackathon India',url:'https://linkedin.com.example.org/posts/no'}]}})}
  })
  assert.equal(result.leads.length,1)
  assert.deepEqual(result.rows,[])
})
