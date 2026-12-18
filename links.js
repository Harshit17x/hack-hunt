import {lookup} from 'node:dns/promises'
import {BlockList,isIP} from 'node:net'
import {request} from 'node:https'
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {load} from 'cheerio'
import {unstopDetails} from './collectors.js'

export const sixHours=6*3600_000
const restricted=new BlockList()
for(const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
  const [ip,bits]=subnet.split('/')
  restricted.addSubnet(ip,+bits)
}
export const publicAddress = ip=>isIP(ip)===4&&!restricted.check(ip)
const short = s=>String(s||'').replace(/\s+/g,' ').trim()

// Check the destination at every hop, and pin the validated public IPv4 address to this connection.
async function readPage(url,method){
  if(url.protocol!=='https:'||url.port||url.username||url.password||isIP(url.hostname)||!url.hostname.includes('.')||/(^|\.)(linkedin\.com|localhost|local|internal)\.?$/i.test(url.hostname))throw Error('Unsupported destination')
  const {address}=await lookup(url.hostname,{family:4})
  if(!publicAddress(address))throw Error('Nonpublic destination')
  return new Promise((resolve,reject)=>{
    const req=request(url,{method,agent:false,family:4,lookup:(_host,_options,cb)=>cb(null,address,4),
      signal:AbortSignal.timeout(15000),headers:{'user-agent':'HackHuntIndia/1.1 (public listing link check)','accept':'text/html,application/json,application/xml,*/*'}},res=>{
      const {statusCode:code,headers}=res
      const finish=(body='')=>resolve({code,location:headers.location,body})
      if(method==='HEAD'||code>=300){finish();res.destroy();return}
      const chunks=[]
      let size=0
      res.on('error',reject)
      res.on('data',buf=>{
        size+=buf.length
        if(size>5*1024*1024){reject(Error('Response too large'));res.destroy();return}
        chunks.push(buf)
      })
      res.on('end',()=>finish(Buffer.concat(chunks).toString('utf8')))
    })
    req.on('error',reject)
    req.end()
  })
}

const nextSlot=new Map()
export async function visit(raw,method='GET',reader=readPage){
  let url=new URL(raw)
  for(let hop=0;hop<6;hop++){
    const host=url.hostname.replace(/^.*\.(devfolio\.co|devpost\.com|hackerearth\.com)$/,'$1')
    if(reader===readPage){
      const start=Math.max(Date.now(),nextSlot.get(host)||0)
      nextSlot.set(host,start+1100)
      if(start>Date.now())await wait(start-Date.now())
    }
    if(host==='devpost.com')method='HEAD'
    const result=await reader(url,method)
    if([301,302,303,307,308].includes(result.code)&&result.location){
      url=new URL(result.location,url)
      continue
    }
    return {...result,final:url.href,method}
  }
  throw Error('Redirect loop')
}

export function inspect({code,body='',final,method},original){
  const result={code,final,state:'reached',reason:'Page responded'}
  const flag=(state,reason)=>({...result,state,reason})
  if ([404,410].includes(code))return flag('broken','Page not found')
  if ([401,403,405,429,451].includes(code))return flag('blocked','Site limited verification')
  if (code<200 || code>=300)return flag('unknown','Server error')
  const url=new URL(final)
  if(/\/(login|signin|sign-in|auth|captcha)([/?]|$)/i.test(url.pathname))return flag('blocked','Sign-in required')
  if(url.pathname==='/' && new URL(original).pathname!=='/')return flag('unknown','Redirect to homepage')
  if(method==='HEAD')return flag('reached','HTTP headers only')
  if(!body.trim())return flag('unknown','Empty page')
  const $=load(body)
  const title=short($('title').first().text())
  $('script,style,noscript').remove()
  const text=short($('body').text())
  if(/404( page)? (error|not found)|page (?:not found|does not exist)|^not found$/i.test(title))return flag('broken','Missing event page')
  if(/just a moment|request rejected|access denied|captcha|attention required|verify (?:that )?you are human/i.test(title+' '+text.slice(0,200)))return flag('blocked','Browser verification required')
  if(/(?:this form|this event|registrations?|applications?) (?:has |have |is |are )?(?:now )?(?:closed|ended|over|expired|no longer accepting)/i.test(text.slice(0,1500))){
    return flag('closed','Registration appears closed')
  }
  if(!text && !$('form').length)return flag('unknown','Requires JavaScript')
  const details={}
  if(url.hostname.endsWith('.devfolio.co')){
    details.team=short($('p').filter((_,el)=>short($(el).text()).toLowerCase()==='team size').first().next().text())
  }
  if(!details.team)details.team=text.match(/team size\s*:?\s*((?:\d{1,2}\s*(?:-|–|to)\s*)?\d{1,2}\b|individual|solo)/i)?.[1]
  if(!details.team||details.team.length>45)delete details.team
  const action=/apply (now|with)|register (now|here|for)|participate now|join hackathon|submit (?:your )?(proposal|application)/i.test(text)
  const form=$('form').find('input:not([type=hidden]),textarea,select').length>0
  return {...result,details,...(action||form ? {state:'action',reason:form?'Form fields found':'Application action found'}:{})}
}

export async function checkLink(url,requestPage=visit){
  const target=new URL(url)
  const unstop=target.hostname==='unstop.com' && /^\/(hackathons|competitions)\/[\w-]+\/?$/.test(target.pathname)
  try {
    const first=await requestPage(url,unstop?'HEAD':'GET')
    let result=inspect(first,url)
    if(unstop&&result.state==='reached'){
      try{
        const amp=await requestPage(target.origin+target.pathname.replace(/\/$/,'')+'/amp')
        if(amp.code===200){
          const details=unstopDetails(amp.body)
          const closed=details.closed||Date.parse(details.deadline)<=Date.now()
          result={...result,details,state:closed?'closed':'event',reason:closed?'Registration closed':'Event details found'}
        }
      }catch{ /* Keep the canonical HTTP response even when the optional detail page fails. */ }
    }
    return {...result,checked:Date.now()}
  }catch(e){return {checked:Date.now(),state:'unknown',reason:e.code||e.message}}
}

const file='.cache/links.json'
export async function readLinks(){
  try{return JSON.parse(await readFile(file,'utf8'))}
  catch(e){if(e.code!=='ENOENT')throw e;return {}}
}
export function destinations(rows){
  return [...new Set(rows.flatMap(e=>[e.url,e.alternate?.url].filter(Boolean)))]
}
export async function audit(rows,checks,{onProgress=()=>{},force=false}={}){
  const urls=destinations(rows)
  const pending=urls.filter(u=>force||!checks[u]||Date.now()-checks[u].checked>=sixHours)
  let done=urls.length-pending.length, saving=Promise.resolve()
  await mkdir('.cache',{recursive:true})
  const tmp=file+'.'+process.pid
  const checkpoint=()=>saving=saving.then(async()=>{
    await writeFile(tmp,JSON.stringify(checks))
    await rename(tmp,file)
  })
  onProgress(done,urls.length)
  const groups=Object.values(Object.groupBy(pending,u=>new URL(u).hostname.split('.').slice(-2).join('.')))
  async function worker(){
    while(groups.length){
      for(const url of groups.shift()){
        checks[url]=await checkLink(url)
        done++
        onProgress(done,urls.length)
        if(done%5===0)await checkpoint()
      }
    }
  }
  await Promise.all(Array.from({length:4},worker))
  await checkpoint()
  return checks
}

if(import.meta.main){
  const {readCache,results}=await import('./scraper.js')
  const {events}=results(await readCache())
  const checks=await audit(events,await readLinks(),{onProgress:(n,t)=>{if(n%10===0||n===t)console.log(n+'/'+t)}})
  const all=destinations(events).map(u=>checks[u])
  console.log(Object.fromEntries(Object.entries(Object.groupBy(all,a=>a.state)).map(([k,items])=>[k,items.length])))
}
