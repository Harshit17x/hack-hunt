import {createHash} from 'node:crypto'
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import sharp from 'sharp'
import {readImage} from './links.js'

// Organizers' artwork, copied once and re-encoded as WebP. The page only ever loads these local files,
// so opening HackHunt sends nothing to the image hosts and a dead image never reaches a card.
const folder='.cache/posters/', file=folder+'index.json', dayMs=86400000
const formats=new Set(['jpeg','png','webp','gif','avif','heif'])
// Share images that belong to a website, and title cards a platform generates when there is no poster.
const stock=/^https:\/\/(?:brabble\.ai|cdn\.jotfor\.ms|lh3\.googleusercontent\.com)\/|\/og$|lambda-pdfs\/|event-default|contesthunt\.png|startupgrantsindia\.com\/|\/open_graph\.|hackathons?-og\.|\/og(?:-image|-default)?\.(?:png|jpe?g)$|placeholder|default[-_](?:banner|cover|image)/i

export const posterId=url=>createHash('sha256').update(url).digest('hex').slice(0,20)
export const usable=url=>/^https:\/\//.test(url||'')&&!stock.test(url)

export async function readPosters(){
  try{return JSON.parse(await readFile(file,'utf8'))}
  catch(e){if(e.code!=='ENOENT')throw e;return {}}
}

export function posterFor(url,index){
  const entry=index[url]
  if(!entry?.ok)return
  const id=posterId(url)
  return {src:'/posters/'+id+'.webp',full:'/posters/'+id+'-full.webp',w:entry.w,h:entry.h,tone:entry.tone}
}

export async function encode(data){
  const image=sharp(data,{limitInputPixels:60_000_000,failOn:'error'})
  const meta=await image.metadata()
  if(!formats.has(meta.format))throw Error('Unsupported image')
  const full=await image.rotate().resize({width:1600,height:2200,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer({resolveWithObject:true})
  const {width:w,height:h}=full.info
  if(w<280||h<140||w/h>4.2||w/h<.4)throw Error('Too small for a poster')
  const thumb=await sharp(full.data).resize({width:680,withoutEnlargement:true}).webp({quality:76}).toBuffer()
  const {dominant:{r,g,b}}=await sharp(thumb).stats()
  return {thumb,full:full.data,w,h,tone:'#'+[r,g,b].map(n=>n.toString(16).padStart(2,'0')).join('')}
}

export async function warm(urls,index,{fetchImage=readImage,now=Date.now()}={}){
  await mkdir(folder,{recursive:true})
  const pending=urls.filter(url=>!index[url]||(!index[url].ok&&now-index[url].checked>dayMs))
  if(!pending.length)return 0
  const byHost=Object.values(Object.groupBy(pending,url=>new URL(url).hostname))
  let added=0,saving=Promise.resolve()
  const save=()=>saving=saving.then(async()=>{
    const tmp=file+'.'+process.pid
    await writeFile(tmp,JSON.stringify(index))
    await rename(tmp,file)
  })
  async function host(list){
    // Two downloads at a time from any one image host.
    const queue=list.values()
    await Promise.all([0,1].map(async()=>{
      for(const url of queue){
        try{
          const {thumb,full,...info}=await encode(await fetchImage(url))
          const base=folder+posterId(url)
          await Promise.all([writeFile(base+'.webp',thumb),writeFile(base+'-full.webp',full)])
          index[url]={ok:true,checked:now,...info}
          added++
          if(added%20===0)await save()
        }catch(e){index[url]={ok:false,checked:now,reason:String(e.message).slice(0,80)}}
        await wait(120)
      }
    }))
  }
  const hosts=byHost.values()
  await Promise.all(Array.from({length:5},async()=>{for(const list of hosts)await host(list)}))
  await save()
  return added
}

/** Drop copies of posters whose events left the listings over a month ago. */
export async function prune(urls,index,now=Date.now()){
  const current=new Set(urls)
  for(const [url,entry] of Object.entries(index)){
    if(current.has(url)){entry.seen=now;continue}
    if(usable(url)&&now-(entry.seen||entry.checked)<30*dayMs)continue
    const base=folder+posterId(url)
    await Promise.all([rm(base+'.webp',{force:true}),rm(base+'-full.webp',{force:true})])
    delete index[url]
  }
}
