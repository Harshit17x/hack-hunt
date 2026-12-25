import {lookup} from 'node:dns/promises'
import {BlockList,isIP} from 'node:net'
import {request} from 'node:https'
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {load} from 'cheerio'
import {inspectDisplay} from './dynamic.js'
import {renderable,rendered} from './render.js'
import {safeLink,unstopDetails} from './collectors.js'

// Listings are read every half hour. A registration link is opened again every six hours.
export const refreshEvery=30*60_000
export const sixHours=6*3600_000
const restricted=new BlockList()
for(const subnet of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
  const [ip,bits]=subnet.split('/')
  restricted.addSubnet(ip,+bits)
}
export const publicAddress = ip=>isIP(ip)===4&&!restricted.check(ip)
const short = s=>String(s||'').replace(/\s+/g,' ').trim()

// Check the destination at every hop, and pin the validated public IPv4 address to this connection.
async function readPage(url,method,{limit=5*1024*1024,binary=false,accept='text/html,application/json,application/xml,*/*'}={}){
  if(url.protocol!=='https:'||url.port||url.username||url.password||isIP(url.hostname)||!url.hostname.includes('.')||/(^|\.)(linkedin\.com|localhost|local|internal)\.?$/i.test(url.hostname))throw Error('Unsupported destination')
  const {address}=await lookup(url.hostname,{family:4})
  if(!publicAddress(address))throw Error('Nonpublic destination')
  return new Promise((resolve,reject)=>{
    const req=request(url,{method,agent:false,family:4,lookup:(_host,_options,cb)=>cb(null,address,4),
      signal:AbortSignal.timeout(15000),headers:{'user-agent':'HackHuntIndia/1.1 (public listing link check)',accept}},res=>{
      const {statusCode:code,headers}=res
      const finish=(body='')=>resolve({code,location:headers.location,body})
      if(method==='HEAD'||code>=300){finish();res.destroy();return}
      const chunks=[]
      let size=0
      res.on('error',reject)
      res.on('data',buf=>{
        size+=buf.length
        if(size>limit){reject(Error('Response too large'));res.destroy();return}
        chunks.push(buf)
      })
      res.on('end',()=>finish(binary?Buffer.concat(chunks):Buffer.concat(chunks).toString('utf8')))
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

// Posters use the same address checks as pages, at every redirect.
export async function readImage(raw){
  let url=new URL(raw)
  for(let hop=0;hop<4;hop++){
    const {code,location,body}=await readPage(url,'GET',{limit:15*1024*1024,binary:true,accept:'image/webp,image/png,image/jpeg,image/*'})
    if([301,302,303,307,308].includes(code)&&location){url=new URL(location,url);continue}
    if(code!==200)throw Error('HTTP '+code)
    return body
  }
  throw Error('Redirect loop')
}

export function inspect({code,body='',final,method},original){
  const result={code,final,state:'reached',reason:'Page responded'}
  const flag=(state,reason)=>({...result,state,reason})
  if ([404,410].includes(code))return flag('broken','Page not found')
  if (code===401)return flag('signin','Sign-in required')
  if ([403,405,429,451].includes(code))return flag('blocked','Site limited verification')
  if (code<200 || code>=300)return flag('unknown','Server error')
  const url=new URL(final)
  if(/\/(login|signin|sign-in|auth)([/?]|$)/i.test(url.pathname))return flag('signin','Sign-in required')
  if(url.pathname==='/' && new URL(original).pathname!=='/')return flag('unknown','Redirect to homepage')
  if(method==='HEAD')return flag('reached','HTTP headers only')
  if(!body.trim())return flag('unknown','Empty page')
  const $=load(body)
  const nextData=$('#__NEXT_DATA__').text()
  const title=short($('title').first().text())
  const share=$('meta[property="og:image"],meta[name="twitter:image"]').first().attr('content')
  $('script,style,noscript').remove()
  const text=short($('body').text())
  if(/404( page)? (error|not found)|page (?:not found|does not exist)|^not found$/i.test(title))return flag('broken','Missing event page')
  if(/just a moment|request rejected|access denied|captcha|attention required|verify (?:that )?you are human/i.test(title+' '+text.slice(0,200)))return flag('blocked','Browser verification required')
  if(/(?:is )?no longer accepting responses|this form (?:is |has been )?(?:closed|disabled)|entries are closed|registration limit reached|all spots (?:are )?filled/i.test(text))return flag('closed','Form is closed or full')
  if(/(?:this form|this event|registrations?|applications?) (?:has |have |is |are )?(?:now )?(?:closed|ended|over|expired|no longer accepting)\b/i.test(text.slice(0,3200))){
    return flag('closed','Registration appears closed')
  }
  if(!text && !$('form').length)return flag('unknown','Requires JavaScript')
  const details={}
  try{details.poster=safeLink(new URL(share,url).href)}catch{ /* No share image on this page. */ }
  if(!share||!details.poster)delete details.poster
  details.team=short($('p,dt').filter((_,el)=>short($(el).text()).toLowerCase()==='team size').first().next().text())
  if(!details.team)details.team=text.match(/team size\s*:?\s*((?:\d{1,2}\s*(?:-|–|to)\s*)?\d{1,2}\b|individual|solo)/i)?.[1]
  if(!details.team)details.team=text.match(/team must (?:consist of|have)\s*(\d{1,2}\s*(?:–|-|to)\s*\d{1,2})/i)?.[1]
  if(!details.team||details.team.length>45)delete details.team
  Object.assign(result,{details})
  const active=selector=>$(selector).filter((_,el)=>!$(el).closest('[disabled],[aria-disabled="true"],[hidden],.disabled,[style*="display:none"],[style*="display: none"]').length)
  const hasButton=(selector,pattern)=>active(selector).toArray().some(el=>pattern.test(short($(el).text()||$(el).val())))
  if(/^(form\.jotform\.com|docs\.google\.com)$/.test(url.hostname)){
    const inputs=active('form input:not([type="hidden"]),form textarea,form select').length
    const submit=hasButton('form button,form [role=button],form input[type=submit]',/^(submit|next|continue|send)(?: form| proposal| application)?$/i)
    if(inputs&&submit)return flag('form','Visible form fields and enabled Next or Submit control')
    if($('form input:not([type=hidden]),form textarea,form select').length&&hasButton('form button,form [role=button]',/^next$/i))
      return flag('form','Multi-step form opens with Next enabled. Later steps not tested.')
    return flag('unknown','No usable form step confirmed')
  }
  if(url.hostname.endsWith('.devfolio.co')){
    let event
    try{event=JSON.parse(nextData).props.pageProps.hackathon}catch{}
    const start=Date.parse(event?.settings?.reg_starts_at)
    const end=Date.parse(event?.settings?.reg_ends_at)
    if(event?.slug!==url.hostname.split('.')[0])return flag('unknown','Could not match the event to this address')
    if(end<=Date.now())return flag('closed','Devfolio registration ended')
    if(start>Date.now())return flag('upcoming','Devfolio registration has not started')
    if(Number.isFinite(end))Object.assign(details,{deadline:new Date(end).toISOString(),dateOnly:false})
    if(safeLink(event.cover_img))details.poster=safeLink(event.cover_img)
    if(event.team_min&&event.team_max)details.team=event.team_min===event.team_max?String(event.team_min):event.team_min+'–'+event.team_max
    if(start<=Date.now()&&end>Date.now()&&hasButton('button[id$="-apply-button"]',/^apply now$/i))
      return flag('action','Devfolio registration window active and Apply now enabled')
    return flag('unknown','Devfolio application window or button not confirmed')
  }
  if(url.hostname==='polyground.app'){
    const end=Date.parse(text.match(/Registration Deadline(\w{3}, \w{3} \d{1,2}, \d{4}, \d{1,2}:\d\d [AP]M UTC)/i)?.[1])
    if(Number.isFinite(end))Object.assign(details,{deadline:new Date(end).toISOString(),dateOnly:false})
    if(end<=Date.now())return flag('closed','Polyground registration ended')
    if(/Registration Open/i.test(text) && $('a[href^="/auth/signup?callbackUrl="]').toArray().some(a=>/^sign up to register$/i.test(short($(a).text()))))
      return flag('signin','Polyground links registration to account creation')
  }
  if(url.hostname==='hackindia.org'){
    if(/Registration open/i.test(text) && hasButton('button',/^register now\s*→?$/i))
      return flag('action','HackIndia shows registration open and an enabled Register now button')
    if(/Registration open/i.test(text) && $('[hidden][id^="S:"] button:not([disabled])').toArray().some(el=>/^Register now\s*→?$/i.test(short($(el).text()))))
      return flag('listed','HackIndia lists registration as open. The interactive button needs browser confirmation.')
    return flag('unknown','No open HackIndia application control confirmed')
  }
  if(url.hostname==='techgig.com'){
    if(/round 1\s*·\s*screening(?: round)? open/i.test(text)&&hasButton('button.cp-btn--primary',/^register now$/i))
      return flag('action','Round 1 screening open and Register Now enabled. Check the cutoff on TechGig.')
    return flag('unknown','No open first round confirmed')
  }
  if(url.hostname==='internshala.com'){
    if(hasButton('#participate-register-btn',/^participate now$/i)&&$('#logged_out_user_registration_container').length)
      return flag('signin','Participate now leads to student sign-up')
    return flag('unknown','No event-specific participation step confirmed')
  }
  if(url.hostname==='www.t-hub.co')return flag('listed','Organizer advertises registration. External Zoho form requires a separate check.')
  const call=hasButton('button,a[href]:not([href="#"]),[role=button]',/^(apply now|register now|register here|participate now|join hackathon|submit (?:your )?(proposal|application))$/i)
  return call ? flag('action','Enabled application control found') : flag('unknown','No event-specific application control found')
}

export function inspectUnstop(html,url,now=Date.now()){
  const details=unstopDetails(html)
  const $=load(html)
  const id=new URL(url).pathname.match(/-(\d+)\/?$/)?.[1]
  const control=$('a.register_btns').first()
  const deadline=Date.parse(details.deadline)
  if(details.closed || deadline<=now)return {details,state:'closed',reason:'Registration closed'}
  const matched=id && control.attr('href')==='https://unstop.com/competitions/'+id+'/register'
  if(matched&&deadline>now&&/^register(?: now)?$/i.test(short(control.text()))&&!control.closest('[hidden],.disabled,[disabled],[aria-disabled="true"]').length)
    return {details,state:'listed',reason:'Unstop shows Register for this event ID and a future deadline. Form access unverified.'}
  return {details,state:'unknown',reason:'No active registration link matched the event and deadline'}
}

export async function checkLink(url,requestPage=visit,display=rendered){
  const target=new URL(url)
  const unstop=target.hostname==='unstop.com' && /^\/(hackathons|competitions)\/[\w-]+\/?$/.test(target.pathname)
  try {
    if(target.hostname==='forms.zohopublic.com')return {checked:Date.now(),state:'blocked',reason:'Zoho does not permit automatic form checks. Open the form manually.'}
    const first=await requestPage(url,unstop?'HEAD':'GET')
    let result=inspect(first,url)
    if(unstop&&result.state==='reached'){
      try{
        const amp=await requestPage(target.origin+target.pathname.replace(/\/$/,'')+'/amp')
        if(amp.code===200){
          result={...result,...inspectUnstop(amp.body,url)}
        }
      }catch{ /* Keep the canonical HTTP response even when the optional detail page fails. */ }
    }
    if(first.code===200 && renderable(url)&&!['closed','broken','blocked','signin'].includes(result.state)){
      try{
        const snapshot=await display(url)
        if(/hackathon not found|hackathon .{0,35}doesn.t exist/i.test(snapshot.text)){
          result=[404,410].includes(snapshot.eventResponse)?
            {...result,state:'broken',reason:'Organizer reports missing hackathon (event data HTTP '+snapshot.eventResponse+')'}:
            {...result,state:'unknown',reason:'Event display unavailable. No missing record confirmed.'}
        }
        else result={...result,...inspectDisplay(snapshot)}
      }catch{result={...result,state:'unknown',reason:'Interactive application step could not be confirmed'}}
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
  return [...new Set(rows.flatMap(e=>[e.url,e.alternate?.url,e.applicationStep?.url].filter(Boolean)))]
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
