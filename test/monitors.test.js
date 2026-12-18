import test from 'node:test'
import assert from 'node:assert/strict'
import {monitor,publicMentions,socialMonitor,socialUpdates} from '../monitors.js'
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

test('Reddit and X APIs keep tokens on their hosts and reject unrelated or overseas posts',async()=>{
  const state=await socialUpdates([],Date.parse('2027-05-01'),{X_BEARER_TOKEN:'x-token',REDDIT_ACCESS_TOKEN:'r-token'},async(url,options)=>{
    assert.equal(options.redirect,'error')
    if(url.hostname==='oauth.reddit.com'){
      assert.equal(options.headers.Authorization,'Bearer r-token')
      return {ok:true,json:async()=>({data:{children:[
        {data:{title:'AI hackathon in Pune',permalink:'/r/pune/comments/123/pune/',created_utc:1809129600}},
        {data:{title:'Hackathon in Seattle',permalink:'/r/seattle/comments/567/s/',created_utc:1809129600}}
      ]}})}
    }
    assert.equal(url.hostname,'api.x.com')
    assert.equal(options.headers.Authorization,'Bearer x-token')
    return {ok:true,json:async()=>({data:[{id:'456',text:'Delhi hackathon 2027'},{id:'9',text:'Delhi event'}]})}
  })
  assert.deepEqual(state.x.leads.map(x=>x.url),['https://x.com/i/status/456'])
  assert.deepEqual(state.reddit.leads.map(x=>x.url),['https://www.reddit.com/r/pune/comments/123/pune/'])
  assert.equal(state.reddit.rows.length,0)
  assert.ok(!JSON.stringify(state).includes('-token'))
})
test('keyless discovery keeps reviewed posts separate, drops expired and unsafe links',async()=>{
  const mentions=publicMentions('<p>Goa Buildathon <a href="https://x.com/goa/status/12">Read</a><a href="https://x.com.evil.org/goa/status/34">Fake</a></p>')
  const now=Date.parse('2026-12-18T10:00:00Z')
  const state=await socialUpdates([{mentions}],now,{},()=>assert.fail('No credentials'))
  assert.equal(state.x.kind,'Indirect')
  assert.deepEqual(state.x.leads.map(x=>x.url),['https://x.com/goa/status/12'])
  assert.ok(state.linkedin.leads.length)
  assert.equal(coverage(state,[],Date.parse('2027-01-01')).find(s=>s.id==='reddit').leads.length,0)
})
test('a blocked API uses partner notices and never logs credentials to the public cache',async()=>{
  const state=await socialUpdates([],Date.now(),{X_BEARER_TOKEN:'secret'},async()=>{throw Error('secret')})
  assert.match(state.x.reason,/unavailable/)
  assert.ok(!JSON.stringify(state).includes('secret'))
})
