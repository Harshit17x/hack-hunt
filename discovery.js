import {execFile} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {refreshEvery} from './links.js'

const local=path=>fileURLToPath(new URL(path,import.meta.url))
export const discovery=JSON.parse(readFileSync(local('./scrapy-sources.json'),'utf8'))
export const discoveryIds=new Set(discovery.map(s=>s.id))

async function crawl(ids){
  const {stdout}=await promisify(execFile)(local('./.venv/bin/python'),[local('./india_spider.py'),...ids],
    {timeout:900000,killSignal:'SIGKILL',maxBuffer:12*1024*1024})
  return JSON.parse(stdout)
}

export async function discover(previous,now,force=false,run=crawl){
  const updates={}, pending=[]
  for(const source of discovery){
    const before=previous[source.id]
    if(!force && before?.url===source.url && (now-before.checked<600000 || (!before.error && now-before.success<refreshEvery))){
      updates[source.id]=before
    }else pending.push(source)
  }
  if(!pending.length)return updates
  let scraped={}, problem='No usable Scrapy response'
  try{
    scraped=await run(pending.map(s=>s.id))
  }catch(error){
    problem=error.code==='ENOENT'?'Set up the project Python environment':error.killed?'Scrapy timed out':'Scrapy failed · check Python dependencies'
    console.warn(problem)
  }
  for(const {id,url} of pending){
    const snapshot=scraped?.[id]
    if(snapshot?.url===url && !snapshot.error && Array.isArray(snapshot.rows)){
      updates[id]={...snapshot,success:now,checked:now}
    }else{
      const before=previous[id]?.url===url?previous[id]:null
      updates[id]={rows:[],...before,url,checked:now,error:true,reason:snapshot?.reason||problem}
    }
  }
  console.log('Scrapy checked',pending.length,'sources,',pending.filter(s=>updates[s.id].error).length,'unavailable')
  return updates
}
