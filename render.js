import {chromium} from 'playwright-core'
import {existsSync} from 'node:fs'
import {publicPage} from './access.js'

// Read only the public displays for these JS-only sites. Use a temporary, empty
// context per page. No personal browser profile, clicks, sign-ins or submissions.
const routes={
  'hack2skill.com':/^\/(?:hackathons-listing|event\/[\w-]+(?:\/registration)?)\/?$/,
  'app.hidevs.xyz':/^\/hackathons\/moss-inference-hackathon-2027\/?$/,
  'bhashini.gov.in':/^\/(?:hackathon|sahyogi\/(?:hackathon|startup)\/[\w-]+)\/?$/,
  'istart.rajasthan.gov.in':/^\/events(?:\/\d+)?\/?$/
}
export function renderable(url){
  const u=new URL(url)
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.search&&
    !!routes[u.hostname]?.test(u.pathname)
}
async function launch(){
  const bundled=existsSync(chromium.executablePath())
  return chromium.launch({headless:true,chromiumSandbox:true,channel:bundled?'chromium':'chrome'})
}
const cache=new Map()
export async function rendered(url){
  const current=cache.get(url)
  if(current && Date.now()-current.time<600000)return current.value
  const value=readDisplay(url)
  cache.set(url,{time:Date.now(),value})
  try{return await value}catch(e){cache.delete(url);throw e}
}

async function readDisplay(url){
  if(!renderable(url))throw Error('Unsupported dynamic source')
  const {body}=await publicPage(url)
  const browser=await launch()
  try{
    const context=await browser.newContext({serviceWorkers:'block',acceptDownloads:false})
    const page=await context.newPage()
    const site=new URL(url).hostname
    let loginRedirect=false
    let eventResponse
    page.on('response',res=>{
      const dest=new URL(res.url())
      if(dest.hostname==='dev.api.hidevs.xyz'&&dest.pathname.startsWith('/api/hackathons'))eventResponse=res.status()
    })
    await context.route('**/*',async route=>{
      const req=route.request(),target=new URL(req.url())

      if(req.isNavigationRequest()){
        if(req.frame()===page.mainFrame()&&target.hostname===site&&/^\/(?:login|signin)\b/.test(target.pathname))loginRedirect=true
        if(req.url()===url && req.frame()===page.mainFrame())return route.fulfill({status:200,contentType:'text/html; charset=utf-8',body})
        return route.abort()
      }
      // iStart fetches the public list using a POST when the directory opens.
      const eventList=req.method()==='POST' && site==='istart.rajasthan.gov.in' &&
        target.href==='https://istart.rajasthan.gov.in/api/v1/events'
      if(target.protocol!=='https:'||target.port||target.username||target.password||
        !(target.hostname===site||target.hostname.endsWith('.'+site)||site==='app.hidevs.xyz'&&target.hostname==='dev.api.hidevs.xyz'&&target.pathname.startsWith('/api/hackathons'))||
        (!eventList&&!['GET','HEAD'].includes(req.method()))||!['script','xhr','fetch','stylesheet'].includes(req.resourceType()))return route.abort()
      return route.continue()
    })
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:27000})
    await page.waitForFunction(()=>document.body.innerText.trim().length>160,{},{timeout:15000}).catch(()=>{})
    await page.waitForLoadState('networkidle',{timeout:4500}).catch(()=>{})
    const snapshot=await page.evaluate(()=>{
      const text=document.body.innerText
      const controls=[...document.querySelectorAll('a,button,[role=button]')]
        .filter(node=>node.getClientRects().length)
        .map(node=>({label:node.innerText.trim(),href:node.href||'',disabled:node.matches(':disabled,[aria-disabled="true"]')}))
      return {text,controls}
    })

    if(loginRedirect||/^\/(login|signin)\b/.test(new URL(page.url()).pathname))return {text:'Sign-in required',controls:[],loginRequired:true}
    if(snapshot.text.trim().length<100||/just a moment|access denied|request rejected|verify you are human|network error|can’t be reached|might be temporarily down|err_blocked/i.test(snapshot.text.slice(0,800)))throw Error('Interactive page could not be read')
    return {...snapshot,eventResponse}
  }finally{await browser.close()}
}
