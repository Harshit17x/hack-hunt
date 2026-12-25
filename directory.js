import {readFileSync} from 'node:fs'
import {monitor,fallbackNames,socialSources} from './monitors.js'
import {load} from 'cheerio'
import {cards,safeLink,hostName} from './collectors.js'
import {discovery} from './discovery.js'
import {targets} from './endpoints.js'

const ids='brabble unstop devpost devfolio hackerearth hack2skill mlh dorahacks ethglobal techgig hc linkedin mygov sih ogd bhashini isro pib union startupindia indiaai states gujarat rajasthan ksum tamil banks rbi infosys jpmorgan walmart flipkart hcl iitgn iitk iitd'.split(' ')
const rows=readFileSync(new URL('./sources.csv', import.meta.url),'utf8').trim().split(/\r?\n/).slice(1)
if (ids.length!==rows.length)throw Error('Update the source mapping for the register')
export const register=rows.map((row,i)=>{
  const [category,name,reference]=row.split(',')
  return {id:ids[i],name,category,reference,planned:true}
})
const names=Object.fromEntries(register.map(s=>[s.id,s.name]))
const extras={...fallbackNames,mp:'Madhya Pradesh Urban Growth Conclave',hartford:'The Hartford India · T-Hub',ownly:'A&T Ownlython',prp:'PRPCEM',nirman:'UPDESCO · Bhasha Nirman',mybharat:'MY Bharat',nsm:'National Supercomputing Mission'}
const feedPlatforms=['devpost','devfolio','hackerearth','mlh','dorahacks','ethglobal']
const sourceName=id=>names[id]||extras[id]
const clean=value=>String(value||'').replace(/\s+/g,' ').trim()
const dayEnd=s=>new Date(Date.parse(s+' 23:59:59 GMT+0530')).toISOString()
const launch=/hackathon|hackfest|buildathon|hackwithinfy|sparkathon|code for good|harbinger/i
const old=/\b(winners?|shortlisted|selected teams|finalists?|results?|concludes?|past events|grand finale|202[0-5])\b/i
const agency=/government of|ministry of|department of|sarkar|municipal corporation|district administration|smart city mission|government hackathon|\b(?:isro|uidai|bhashini|mygov|meity|smart india hackathon|national supercomputing mission|rbi|startuptn|indiaai|aikosh|c-dac|nielit|indiaai mission|public sector banks?)\b/i
const brand=/\b(odoo|infosys|hackwithinfy|jpmorgan|walmart|flipkart|hcltech|the hartford|fedex|moss inference|interloop consulting|times internet)\b/i
export function assignCategory(row){
  if(agency.test(hostName(row.org)+' '+row.title))return 'Government'
  if(brand.test(row.org+' '+row.title))return 'Company'
  return row.category
}

// Editorial leads are clearly marked and automatically age out. The public page for these
// events is a JS shell, so a successful HTTP response cannot certify the application state.
const reviewed={
  ownly:{title:'A&T Ownlython 2027',org:'A&T Ownly',team:'1–3',platform:'Hack2skill',mode:'Online',city:'',category:'Company',
    fee:'Paid entry',prize:'₹25,000+',date:'25 Dec 2026',eligibility:'Students, graduates and working professionals across India.',
    alternate:{platform:'Google Forms',url:'https://docs.google.com/forms/d/e/1FAIpQLSd6SqA3KxOn5mFyW_pukOpv4aDP8RP8rmjuZo8uGjaQOEar0w/viewform?usp=header'},
    conflict:true,note:'Dates differ. Hack2skill lists 25 December. The organizer’s round 1 form lists 28 December and a January 2027 final. Confirm the deadline before paying any fee.'},
  prp:{title:"PRPCEM Hackathon ’27",org:'PRPCEM',team:'3–5',platform:'Hack2skill',mode:'Hybrid',city:'Amravati',category:'College',
    fee:'Paid entry',date:'18 Dec 2026',eligibility:'Students in teams of 3–5 with at least one female student and a mentor.',
    alternate:{platform:'Google Forms',url:'https://forms.gle/KMoxpYEQMjpJ2hZX9'},
    note:'Register on Hack2skill first, then complete the linked Google Form. Both steps require sign-in. Shortlisted teams attend the Amravati final.'},
  nirman:{title:'Bhasha Nirman Hackathon',org:'UPDESCO & Digital India BHASHINI Division',platform:'BHASHINI',mode:'Check rules',city:'',category:'Government',
    date:'21 Dec 2026',note:'UPDESCO and BHASHINI invite proposals for Bhojpuri, Braj, Bundelkhandi and Awadhi language technology. Confirm the cutoff time on the notice.'}
}
function linkedURL($,source,pattern){
  const href=$('a[href]').filter((_,a)=>pattern.test(clean($(a).text()))).first().attr('href')
  if(!href || href.startsWith('#'))return ''
  try{return safeLink(new URL(href,source).href)}catch{return ''}
}

export function techGig(html,url){
  const $=load(html)
  if(!$('.hx-card').length)throw Error('Missing TechGig listings')
  if(!/developers across india/i.test($('body').text()))return []
  const data=html.replaceAll('\\"','"')
  const dates=new Map([...data.matchAll(/"slug":"([^"]+)".{0,800}?"ends_at":"([^"]+)"/g)].map(m=>[m[1],m[2]]))
  return $('.hx-card--live').toArray().flatMap(el=>{
    const card=$(el), title=clean(card.find('h3').text()), href=card.find('h3 a').attr('href')
    if(!href?.startsWith('/hackathons/')||!launch.test(title)||!/participate now/i.test(card.text()))return []
    const end=dates.get(href.split('/').pop())
    if(!Date.parse(end))return []
    return [{id:'tg-'+href.split('/').pop(),url:new URL(href,url).href,source:url,platform:'TechGig',
      title,org:clean(card.find('.hx-card__org-name').text()),category:'Company',mode:'Check rules',city:'',
      until:new Date(end).toISOString(),note:'TechGig lists this India programme as live. Check the screening round for its entry cutoff.'}]
  })
}

export function directoryPage(id,html,url,now=Date.now()){
  if(fallbackNames[id])return monitor(id,html,url)
  const $=load(html)
  if(feedPlatforms.includes(id)){
    if(/nothing open here today/i.test($('body').text()))return {rows:[],kind:'Feed'}
    return {rows:cards(html),kind:'Feed'}
  }
  if(id==='techgig')return {rows:techGig(html,url),kind:'Directory'}
  $('style,script,noscript').remove()
  const text=clean($('body').text())
  if(reviewed[id]){
    const {date,...lead}=reviewed[id]
    const until=dayEnd(date)
    const entry={...lead,id,url,source:url,reviewed:true,deadline:until,dateOnly:id==='nirman',browserChecked:'2026-12-18T12:23:00+05:30'}
    return {kind:'Reviewed',rows:Date.parse(until)>now?[entry]:[]}
  }
  if(/just a moment|captcha|request rejected|access denied/i.test($('title').text()) || text.length<90)
    return {kind:'Manual',reason:'Interactive page · check in browser',rows:[]}
  if(id==='hartford'){
    const close=text.match(/applications open\s*\d+ \w+ \d{4} to (\d+ \w+ \d{4})/i)?.[1]
    if(!close||!/register your team/i.test(text))throw Error('Check current programme')
    const form=html.match(/const\s+zohoForm\s*=\s*["'](https:\/\/forms\.zohopublic\.com\/THub\/form\/[\w/-]+)["']/)?.[1]
    if(!form)throw Error('Programme application destination changed')
    return {kind:'Programme',rows:[{id,url,source:url,applicationStep:{platform:'Zoho Forms',url:form},platform:'T-Hub',org:'The Hartford India and T-Hub',title:'The Hartford India Talent Challenge',
      category:'Company',mode:'Hybrid',city:'Hyderabad',team:text.match(/teams must consist of (\d+ to \d+)/i)?.[1],prize:text.match(/₹\d+ lakh/i)?.[0],
      eligibility:'2026 engineering graduates in CSE, ECE or EE, or professionals with up to 12 years of relevant experience. Separate tracks.',
      deadline:dayEnd(close),dateOnly:true,note:'Virtual build with an in-person final at T-Hub. Select Register Your Team on the organizer page.'}]}
  }
  if(id==='mp'){
    const destination=linkedURL($,url,/^apply now$/i)
    if(!destination || !/government of madhya pradesh/i.test(text))return {kind:'Programme',rows:[]}
    // Date from the official Process and Timeline PDF, linked alongside the application.
    const pdf=linkedURL($,url,/process and timeline/i)
    if(!pdf || !/simhasth/i.test(text))throw Error('Check revised programme')
    return {kind:'Programme',rows:[{id,url:destination,source:url,official:pdf,platform:'Google Forms',org:'Government of Madhya Pradesh',
      title:'Simhasth 2028 · Grand Innovation Challenge',category:'Government',mode:'Check rules',city:'Ujjain',
      eligibility:'Enterprises and academic institutions. Confirm requirements for the chosen track.',
      deadline:dayEnd('28 Dec 2026'),dateOnly:true,reviewed:true,application:'View proposal form',
      note:'Google sign-in is required. Proposal challenge for Ujjain, covering mobility, safety, sanitation and logistics. Deadline from the official timeline.'}]}
  }
  const isIndex=id==='states'||id==='union'
  const leads=new Map(), items=[]
  for(const a of $('a[href]').toArray()){
    const name=clean($(a).text())
    if(!name || name.length>210 || (!isIndex&&(!launch.test(name)||old.test(name))))continue
    const raw=$(a).attr('href')
    if(!raw||raw.startsWith('#'))continue
    let dest
    try{dest=safeLink(new URL(raw,url).href)}catch{continue}
    if(!dest||dest===url||leads.has(dest))continue
    if(isIndex&&!/\.(?:gov|nic)\.in$/.test(new URL(dest).hostname))continue
    if(id==='states'&&!/^\/sg\/[A-Z]{2}\/categories/i.test(new URL(dest).pathname))continue
    if(id==='union'&&!/^(?:ministry|department|commission|office of)/i.test(name))continue
    leads.set(dest,name)
    if(isIndex || !/register|apply|application|participate/i.test(name))continue
    const date=name.match(/(?:deadline|apply by|register by|closes? on)\s*[:–-]?\s*(\d{1,2} [a-z]{3,9} 20\d\d)/i)?.[1]
    if(!date || !Number.isFinite(Date.parse(date)))continue
    const category=names[id] && register.find(s=>s.id===id).category
    if(category==='Company'&&!/\bindia\b/i.test(name))continue
    if(/global|worldwide|international|\.pdf$/i.test(name+' '+dest))continue
    items.push({id:dest,org:sourceName(id),title:name,category:category==='Company'?'Company':category==='Campus'?'College':'Government',
      city:'',mode:'Check rules',source:url,platform:new URL(dest).hostname,url:dest,deadline:dayEnd(date),dateOnly:true})
  }
  return {kind:isIndex?'Directory':'Monitor',rows:items,leads:[...leads].slice(0,isIndex?150:8).map(([url,name])=>({url,name}))}
}

export const newSources=Object.entries(targets).map(([id,url])=>[id,sourceName(id),url,(html,source)=>directoryPage(id,html,source)])
const aliases={infosys:['infosys','infyUnstop','infyTalent'],gujarat:['gujarat','savliNews','savliReport'],brabble:['latest','online','offline','calendar'],unstop:['unstopstates','latest','online','offline','calendar'],hack2skill:['hack2skill','ownly','prp'],bhashini:['bhashini','nirman']}
// Historical evidence only. Never use a previous edition as a live registration.
const reviewedHistory={
  gujarat:'Reviewed 18 Dec 2026 · Hack The Hurdle had an extended cutoff of 13 Dec 2026.',
  infosys:'Reviewed 18 Dec 2026 · The HackWithInfy 2026 schedule ended in November.'
}
const brands={infosys:/infosys|hackwithinfy/i,jpmorgan:/jp\s?morgan|code for good/i,flipkart:/flipkart/i,hcl:/hcltech|hcl tech/i,walmart:/walmart|sparkathon/i,
  isro:/\bisro\b|bharatiya antariksh/i,banks:/bank of baroda|public sector bank/i,sih:/smart india hackathon/i,indiaai:/indiaai mission/i,
  iitk:/iit kanpur|iit\),? kanpur/i,iitd:/iit delhi|iit\),? delhi/i,iitgn:/iit gandhinagar|iit\),? gandhinagar/i}
export function coverage(state,events,now=Date.now()){
  return [...register,...['nsm','mp','hartford','mybharat'].map(id=>({id,name:extras[id],category:'Additional'})),...discovery,...socialSources.filter(s=>s.id!=='linkedin')].map(item=>{
    const {id}=item
    const keys=aliases[id]||[id]
    const records=keys.map(key=>state[key]).filter(Boolean)
    const primary=state[keys[0]]||{}
    const alternates=keys.slice(1).filter(key=>fallbackNames[key]&&state[key]?.success&&!state[key].error).map(key=>state[key])
    const fallback=primary.error&&alternates.length>0
    const main=fallback?alternates[0]:primary
    const candidates=new Set(records.flatMap(rec=>rec.rows.map(e=>e.url)))
    const total=events.filter(e=>{
      const hosts=[e.platform,e.alternate?.platform].map(s=>s?.toLowerCase())
      if(id==='unstop')return hosts.includes('unstop')
      return candidates.has(e.url)||candidates.has(e.alternate?.url)||hosts.includes(id)||brands[id]?.test(e.title+' '+e.org)
    }).length
    const manual=id==='linkedin'&&!main.success
    const kind=fallback?'Fallback':manual?'Manual':main.error?'Unavailable':main.kind||(!records.length?'Pending':id==='unstop'?'Feed + pages':'Feed')
    const reason=fallback?'Official source unavailable ('+primary.reason+'). '+alternates.length+' fallback pages checked.':manual?'Search public announcements manually':main.reason||''
    const url=item.category==='Social'?socialSources.find(s=>s.id===id).url:
      (feedPlatforms.includes(id)||id==='unstop'||id==='ksum'||id==='hc')?item.reference:targets[id]||item.home||item.url||main.url||item.reference
    return {...item,url,kind,reason,count:total,fallbacks:alternates.map(a=>a.url),checked:main.checked,success:main.success,excluded:main.excluded||[],history:primary.error?reviewedHistory[id]:undefined,leads:[...new Map([...(primary.leads||[]),...alternates.flatMap(a=>a.leads||[])].filter(l=>!l.expires || l.expires>now).map(l=>[l.url,l])).values()]}
  })
}
