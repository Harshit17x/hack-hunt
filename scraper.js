import {readFile, mkdir, rename, writeFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {calendar, cards, govIndia, myGov, mission, hackClub, kerala, brabble, platformListing} from './collectors.js'
import {assignCategory, newSources} from './directory.js'
import {discovery,discoveryIds,discover} from './discovery.js'
import {targets} from './endpoints.js'
import {publicPage} from './access.js'
import {publicMentions,socialMonitor} from './monitors.js'
import {collectDynamic} from './dynamic.js'
import {sixHours} from './links.js'

// The source registry is fixed. Registration destinations have their own restricted link checker.
export const sources = [
  ['calendar', 'Brabble calendar', 'https://brabble.ai/feed/hackathons.ics', calendar],
  ['latest', 'Brabble listings', brabble, cards],
  ['offline', 'Brabble venues', brabble+'/offline', cards],
  ['online', 'Brabble online', brabble+'/online', cards],
  ['nsm', 'National Supercomputing Mission', 'https://nsmindia.in/human-resource-development/nsm-ai-for-science-hackathon-2027/', mission],
  ['mygov', 'MyGov Innovate India', 'https://innovateindia.mygov.in/', myGov],
  ['ogd', 'Open Government Data India', 'https://event.data.gov.in/', govIndia],
  ['ksum', 'Kerala Startup Mission', 'https://startupmission.kerala.gov.in/api/public/events/latest', kerala],
  ['hc', 'Hack Club Hackathons', 'https://hackathons.hackclub.com/api/events/upcoming/', hackClub],
  ...newSources,
  ...discovery.map(({id,name,url})=>[id,name,url])
]
const cache = '.cache/events.json'
export async function readCache() {
  try { return JSON.parse(await readFile(cache,'utf8')) }
  catch (error) {
    if (error.code !== 'ENOENT') throw error
    return {}
  }
}

export async function download(url) {
  const response = await fetch(url, {signal:AbortSignal.timeout(20000),
    headers:{'user-agent':'HackHuntIndia/1.0 (local hackathon calendar reader)'}})
  if (!response.ok) throw Error('HTTP '+response.status)
  const body = await response.text()
  if (!body.trim()) throw Error('Empty response')
  return body
}

export async function collect(previous, fetchText=download, now=Date.now(),force=false) {
  const updated = {}
  const pending=sources.entries()
  async function worker(){
   for(const [index,[id,name,url,parser]] of pending){
    if(discoveryIds.has(id))continue
    const before = previous[id]
    if (!force && before && (fetchText!==download||before.mentions||before.kind==='Directory'||before.error) && (now - before.checked < 10*60_000 || (!before.error && now-before.success < sixHours)) && (!before.url || before.url===url)) {
      updated[id] = before
      continue
    }
    // Space out requests to the same host.
    if (fetchText===download && index<4) await wait(index*1100)
    try {
      const interactive=fetchText===download && ['hack2skill','bhashini','rajasthan'].includes(id)
      const html=interactive?'':fetchText===download && targets[id] ? (await publicPage(url)).body : await fetchText(url)
      const parsed=interactive ? await collectDynamic(id,url) : parser(html,url)
      const data=Array.isArray(parsed)?{rows:parsed}:parsed
      updated[id] = {success:now,checked:now,url,mentions:publicMentions(html),...data}
      console.log(name, data.rows.length, 'matches before deduplication')
    } catch (error) {
      console.warn(name, error.message, error.cause?.code ?? '')
      const reason=error.message.includes('certificate')?'Certificate verification failed':
        error.message.includes('ENOTFOUND')?'Domain not resolved':error.message.includes('aborted')?'Request timed out':error.message.slice(0,90)
      updated[id] = {...before, url,checked:now, error:true,reason, rows:before?.rows ?? []}
    }
   }
  }
  const spider=fetchText===download?discover(previous,now,force):Object.fromEntries(Object.entries(previous).filter(([id])=>discoveryIds.has(id)))
  const [extra]=await Promise.all([spider,...Array.from({length:6},worker)])
  Object.assign(updated,extra)
  if(fetchText===download){
    const previousCheck=previous.linkedin
    if(!force&&previousCheck&&now-previousCheck.checked<sixHours&&!Object.values(updated).some(s=>s.checked===now&&!s.error))updated.linkedin=previousCheck
    else updated.linkedin={checked:now,success:now,...await socialMonitor(Object.values(updated),process.env.BRAVE_SEARCH_API_KEY)}
  }
  return updated
}

const normalized = value => value.toLowerCase().replace(/[^\p{L}\d]/gu, '')
export function results(state, now=Date.now()) {
  const events = new Map()
  const identities = new Map()
  const status = sources.map(([id,name,url])=>{
    const snapshot = state[id]
    const active = (snapshot?.rows || []).map(row => row.source===brabble ? platformListing(row) : row)
      .filter(row => row && Date.parse(row.deadline || row.until) > now)
    for (const row of active) {
      const link = new URL(row.url)
      const route = link.origin + link.pathname.replace(/\/+$/,'') + (link.searchParams.has('id') ? '?id='+link.searchParams.get('id') : '')
      const identity = [normalized(row.title),normalized(row.org),normalized(row.city),row.deadline || row.until].join('/')
      const edition = row.title.split(':')[0].trim()
      const editionKey = /\bedition\b/i.test(edition) && edition.length>20 ? normalized(edition)+row.deadline?.slice(0,10) : ''
      const titleKey=normalized(row.title)
      const sameTitle=titleKey.length>=12 && discoveryIds.has(id) ? events.get(identities.get(titleKey)) : null
      const sameEdition=sameTitle && (!row.deadline || !sameTitle.deadline || row.deadline.slice(0,10)===sameTitle.deadline.slice(0,10))
      const key = identities.get(route) || identities.get(identity) || identities.get(editionKey) || (sameEdition && sameTitle.id) || row.id
      const existing = events.get(key)
      if(existing && discoveryIds.has(id)){
        if(!existing.team && row.team)existing.team=row.team
        if(!existing.alternate && existing.platform!==row.platform && !identities.has(route)){
          existing.alternate={url:row.url,platform:row.platform}
        }
        if(!existing.deadline && row.deadline && identities.has(route)){
          Object.assign(existing,{deadline:row.deadline,dateOnly:row.dateOnly})
        }
      } else if (existing && existing.platform !== row.platform && existing.url !== row.url) {
        existing.alternate = {url:row.url,platform:row.platform}
        existing.note = 'Listed on multiple platforms. Check the venue and deadline on both before applying.'
        if (row.city && !existing.city) Object.assign(existing,{mode:'Check rules',city:row.city})
      } else if (!existing || existing.checked <= snapshot.success) {
        events.set(key,{...row,category:assignCategory(row),id:key,checked:snapshot.success})
      }
      if (editionKey) identities.set(editionKey,key)
      identities.set(titleKey,key)
      identities.set(route,key)
      identities.set(identity,key)
    }
    const website = id==='ksum' ? 'https://startupmission.kerala.gov.in/events' : url
    return {name,url:website,count:active.length,success:snapshot?.success,error:!!snapshot?.error,checked:snapshot?.checked}
  })
  // Additional application steps published by the organizers of these editions.
  for(const e of events.values()){
    if(e.alternate?.url==='https://moss-inference-hackathon-blb.devpost.com/'||e.url==='https://moss-inference-hackathon-blb.devpost.com/')
      e.applicationStep={platform:'HiDevs',url:'https://app.hidevs.xyz/hackathons/moss-inference-hackathon-2027'}
  }
  return {events:[...events.values()].sort((a,b)=>(a.deadline || 'z').localeCompare(b.deadline || 'z')),status}
}

export async function scrape(force=false,retry=false,ids=[]) {
  const previous=await readCache()
  for(const id of ids)if(previous[id])previous[id]={...previous[id],error:true,checked:0}
  if(retry)for(const snapshot of Object.values(previous))if(snapshot.error)snapshot.checked=0
  const state = await collect(previous,download,Date.now(),force)
  await mkdir('.cache',{recursive:true})
  const tmp = cache+'.'+process.pid
  await writeFile(tmp,JSON.stringify(state))
  await rename(tmp,cache)
  const {events,status}=results(state)
  console.log(events.length,'unique current listings,',status.filter(s=>s.error).length,'sources with errors')
  return state
}

if (import.meta.main) {
  const state = await scrape(false,process.argv.includes('--retry'),process.argv.slice(2).filter(id=>Object.hasOwn(targets,id)||discoveryIds.has(id)))
  if (Object.values(state).every(s=>s.error)) process.exitCode=1
}
