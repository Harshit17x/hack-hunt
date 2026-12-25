import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import sharp from 'sharp'
import {encode,posterFor,posterId,prune,usable,warm} from '../posters.js'
import {readImage} from '../links.js'
import {unstopDetails} from '../collectors.js'
import {panel} from '../panel.js'
import {app} from '../server.js'

const picture=(width,height)=>sharp({create:{width,height,channels:3,background:'#c03020'}}).png().toBuffer()
const now=Date.now(), later=new Date(now+5*86400000).toISOString()
const row=(id,poster)=>({id,title:'Hack '+id,org:'Org',city:'Pune',mode:'In-person',category:'College',platform:'Devfolio',url:'https://'+id+'.devfolio.co/',deadline:later,poster})

test('posters are re-encoded, sized and rejected when they are not usable images',async()=>{
  const {thumb,full,w,h,tone}=await encode(await picture(2400,1200))
  assert.deepEqual([w,h],[1600,800])
  assert.equal((await sharp(thumb).metadata()).format,'webp')
  assert.equal((await sharp(thumb).metadata()).width,680)
  assert.ok(full.length)
  assert.match(tone,/^#[0-9a-f]{6}$/)
  await assert.rejects(encode(await picture(120,60)),/Too small/)
  await assert.rejects(encode(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"/>')),/Unsupported/)
  await assert.rejects(encode(Buffer.from('<html>not an image</html>')))
})

test('poster downloads refuse local, insecure and credentialed addresses',async()=>{
  for(const url of ['http://example.org/a.png','https://127.0.0.1/a.png','https://localhost/a.png','https://user:pw@example.org/a.png','https://example.org:8443/a.png'])
    await assert.rejects(readImage(url),/Unsupported/)
})

test('a failed image waits a day, a copied one is not fetched again, and old copies are pruned',async t=>{
  const here=process.cwd(), folder=await mkdtemp(join(tmpdir(),'hackhunt-'))
  process.chdir(folder)
  t.after(async()=>{process.chdir(here);await rm(folder,{recursive:true})})
  const good='https://img.example.org/good.png',bad='https://img.example.org/bad.png',index={},asked=[]
  const fetchImage=async url=>{asked.push(url);if(url===bad)throw Error('HTTP 404');return picture(1400,800)}
  assert.equal(await warm([good,bad],index,{fetchImage,now}),1)
  assert.equal(await warm([good,bad],index,{fetchImage,now:now+3600000}),0)
  assert.deepEqual(asked.sort(),[bad,good])
  await warm([good,bad],index,{fetchImage,now:now+86400001})
  assert.equal(asked.length,3)
  assert.equal(posterFor(good,index).src,'/posters/'+posterId(good)+'.webp')
  assert.equal(posterFor(bad,index),undefined)
  await prune([],index,now+20*86400000)
  assert.ok(index[good])
  await prune([],index,now+40*86400000)
  assert.deepEqual(index,{})
  assert.deepEqual(await readdir('.cache/posters'),['index.json'])
})

test('site banners and generated title cards never stand in for a poster',()=>{
  assert.ok(usable('https://assets.devfolio.co/hackathons/a/cover.png'))
  assert.ok(!usable('https://d8it4huxumps7.cloudfront.net/lambda-pdfs/opportunity-bannerImages/1.png'))
  assert.ok(!usable('https://brabble.ai/og?k=HACKATHON&t=Craft+N+Code'))
  assert.ok(!usable('https://techsnap.in/events/unbound/og'))
  assert.ok(!usable('https://www.startupgrantsindia.com/gujarat-spacetech-hackathon-2026/opengraph-image'))
  assert.ok(!usable('https://www.knowafest.com/images/knowafest-event-default.png'))
  const banner='https://site.example.org/banner.png',own='https://site.example.org/own.png'
  const index=Object.fromEntries([banner,own].map(url=>[url,{ok:true,checked:now,w:1400,h:800,tone:'#112233'}]))
  const state={devfolioapi:{success:now,checked:now,rows:['a','b','c','d'].map(id=>row(id,banner)).concat(row('e',own))}}
  const {events,artwork}=panel(state,{},now,index)
  assert.deepEqual(artwork,[own])
  assert.deepEqual(events.filter(e=>e.poster).map(e=>e.id),['e'])
  assert.equal(events.find(e=>e.id==='e').poster.src,'/posters/'+posterId(own)+'.webp')
})

test('only an organizer upload counts as an Unstop poster',()=>{
  const page=src=>'<h1>Hack</h1><div class="reg_box"></div><amp-img src="'+other+'?d=278x162"></amp-img><amp-img src="'+src+'?d=700x400"></amp-img>'
  const other='https://d8it4huxumps7.cloudfront.net/uploads/images/opportunity/mobile_banner/featured.jpg'
  const upload='https://d8it4huxumps7.cloudfront.net/uploads/images/opportunity/mobile_banner/a.jpg'
  const poster=src=>unstopDetails(page(src)).poster
  assert.equal(poster(upload),upload)
  assert.equal(poster('https://d8it4huxumps7.cloudfront.net/lambda-pdfs/opportunity-bannerImages/a.png'),undefined)
})

test('the poster route serves only cached poster names',async t=>{
  const {server}=await app({loadState:async()=>({}),loadChecks:async()=>({}),loadPosters:async()=>({})})
  server.listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const get=path=>fetch('http://127.0.0.1:'+server.address().port+path)
  for(const path of ['/posters/index.json','/posters/..%2Fevents.json','/posters/'+'0'.repeat(20)+'.webp','/posters/https:%2F%2Fexample.org%2Fa.png'])
    assert.equal((await get(path)).status,404)
})
