import {readFile, mkdir, rename, writeFile} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {calendar, cards, govIndia, myGov, mission, hackClub, kerala, brabble, platformListing} from './collectors.js'

const hour = 3_600_000
// Only configured sources are requested. URLs in listings are outbound links, never fetch targets.
export const sources = [
  ['calendar', 'Brabble calendar', 'https://brabble.ai/feed/hackathons.ics', calendar, 12],
  ['latest', 'Brabble listings', brabble, cards, 1],
  ['offline', 'Brabble venues', brabble+'/offline', cards, 1],
  ['online', 'Brabble online', brabble+'/online', cards, 1],
  ['nsm', 'National Supercomputing Mission', 'https://nsmindia.in/human-resource-development/nsm-ai-for-science-hackathon-2027/', mission, 6],
  ['mygov', 'MyGov Innovate India', 'https://innovateindia.mygov.in/', myGov, 6],
  ['ogd', 'Open Government Data India', 'https://event.data.gov.in/', govIndia, 6],
  ['ksum', 'Kerala Startup Mission', 'https://startupmission.kerala.gov.in/api/public/events/latest', kerala, 6],
  ['hc', 'Hack Club Hackathons', 'https://hackathons.hackclub.com/api/events/upcoming/', hackClub, 6]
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

export async function collect(previous, fetchText=download, now=Date.now()) {
  const updated = {}
  await Promise.all(sources.map(async ([id,name,url,parser,interval],index) => {
    const before = previous[id]
    if (before && (now - before.checked < 10*60_000 || (!before.error && now-before.success < interval*hour))) {
      updated[id] = before
      return
    }
    // Space out requests to the same host.
    if (fetchText===download && url.startsWith('https://brabble.ai/')) await wait(index*1100)
    try {
      const rows = parser(await fetchText(url),url)
      updated[id] = {success:now,checked:now,rows}
      console.log(name, rows.length, 'matches before deduplication')
    } catch (error) {
      console.warn(name, error.message, error.cause?.code ?? '')
      updated[id] = {...before, checked:now, error:true, rows:before?.rows ?? []}
    }
  }))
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
      const key = identities.get(route) || identities.get(identity) || identities.get(editionKey) || row.id
      const existing = events.get(key)
      if (existing && existing.platform !== row.platform && existing.url !== row.url) {
        existing.alternate = {url:row.url,platform:row.platform}
        existing.note = 'Listed on multiple platforms. Check the venue and deadline on both before applying.'
        if (row.city && !existing.city) Object.assign(existing,{mode:'Check rules',city:row.city})
      } else if (!existing || existing.checked <= snapshot.success) {
        events.set(key,{...row,id:key,checked:snapshot.success})
      }
      if (editionKey) identities.set(editionKey,key)
      identities.set(route,key)
      identities.set(identity,key)
    }
    const website = id==='ksum' ? 'https://startupmission.kerala.gov.in/events' : url
    return {name,url:website,count:active.length,success:snapshot?.success,error:!!snapshot?.error,checked:snapshot?.checked}
  })
  return {events:[...events.values()].sort((a,b)=>(a.deadline || 'z').localeCompare(b.deadline || 'z')),status}
}

export async function scrape() {
  const state = await collect(await readCache())
  await mkdir('.cache',{recursive:true})
  const tmp = cache+'.'+process.pid
  await writeFile(tmp,JSON.stringify(state))
  await rename(tmp,cache)
  const {events,status}=results(state)
  console.log(events.length,'unique current listings,',status.filter(s=>s.error).length,'sources with errors')
  return state
}

if (import.meta.main) {
  const state = await scrape()
  if (Object.values(state).every(s=>s.error)) process.exitCode=1
}
