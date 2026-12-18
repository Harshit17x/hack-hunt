import {renderable,rendered} from './render.js'
import {safeLink} from './collectors.js'

const clean=s=>s.replace(/\s+/g,' ').trim()
const close=/registrations? (?:is |are |have |has |now )*(?:closed|ended|inactive|full)|registration link is inactive|applications? (?:are )?closed|no longer accepting/i
const register=/^(?:register(?: now)?|apply now|join now|submit proposal)$/i
const datePattern=/\b(\d{1,2} [A-Za-z]{3,9} 20\d{2})\b/
const slug=url=>new URL(url).pathname.split('/').filter(Boolean).pop()
const readable=url=>slug(url).replace(/[-_]/g,' ').replace(/\b[a-z]/g,x=>x.toUpperCase())

export function inspectDisplay({text,controls,loginRequired},now=Date.now()){
  if(loginRequired)return {state:'signin',reason:'Application redirects to sign-in'}
  const body=clean(text)
  const response={state:'unknown',reason:'No active application control found'}
  if(close.test(body.slice(0,1200)))return {state:'closed',reason:'Registration closed on organizer page'}
  const opens=body.match(/Registration Opens (\d{1,2} \w+ 20\d\d)/i)?.[1]
  if(opens && Date.parse(opens+' 00:00 GMT+0530')>now)return {state:'upcoming',reason:'Registration has not started'}
  const phrase=body.match(/(?:last date (?:to register|for registration(?: and proposal submission)?)|registration closes in|registration deadline)[:\s(]{1,8}(?:[a-z]{3} )?\d{1,2} [a-z]+ 20\d{2}/i)?.[0]
  const date=phrase?.match(datePattern)?.[1]
  const stamp=date&&Date.parse(date+' 23:59:59 GMT+0530')
  if(Number.isFinite(stamp)){
    response.details={deadline:new Date(stamp).toISOString(),dateOnly:true}
    if(stamp<=now)return {...response,state:'closed',reason:'Registration deadline passed'}
  }
  const action=controls.find(c=>register.test(clean(c.label))&&!c.disabled)
  if(!action)return response
  const destination=safeLink(action.href)
  if(destination)response.destination=destination
  if(!response.details)return {...response,reason:'Registration control found without a confirmed closing date'}
  if(destination&&/\/(?:login|signin)(?:[/?]|$)/i.test(destination))return {...response,state:'signin',reason:'Registration takes applicants to sign-in'}
  return {...response,state:'action',reason:/registrations? (?:are |is )?(?:now )?open/i.test(body)?
    'Organizer announces open registration and shows a registration control':'Active registration control and future cutoff'}
}

export function candidates(id,{controls}){
  const filter=id==='hack2skill'?/^register now$/i:/^view more$/i
  const domain=id==='hack2skill'?'hack2skill.com':'bhashini.gov.in'
  const urls=controls.filter(c=>filter.test(c.label)&&!c.disabled&&safeLink(c.href)&&
    new URL(c.href).hostname===domain&&renderable(c.href)&&/\/(event|sahyogi)\//.test(c.href)).map(c=>c.href)
  return [...new Set(urls)].slice(0,12)
}

export function dynamicListing(id,url,page,now=Date.now()){
  const check=inspectDisplay(page,now)
  if(!['action','signin'].includes(check.state))return
  const text=clean(page.text)
  const gov=id==='bhashini'
  const code=slug(url)
  const team=text.match(/(?:team size:?|teams of) (\d+(?:\s*(?:-|–|to)\s*\d+)?)/i)?.[1]
  const title=gov?readable(url):page.text.split(/\n+/).map(clean).filter(Boolean).find(line=>line.length<95&&
    /^(?!#)(?:.*hackathon|.*buildathon|.*hack city|.*prove & build|nest \d)/i.test(line))||readable(url)
  if(!gov){
    if(!/hackathon|buildathon|hackfest|prove & build|grand finale in hyderabad/i.test(text))return
    if(!/across India\b|pan[- ]India\b|(?:based|resid\w+|students|participants|college\w*|organisations?) (?:in|from) India\b|grand finale in (?:Hyderabad|Mumbai|Delhi|Bengaluru)|#HackathonIndia\b/i.test(text))return
    if(/open (?:to|for) (?:everyone |participants )?(?:worldwide|globally)|international participants/i.test(text))return
  }
  const novartis=/Novartis Hyderabad/i.test(text)
  const row={id:id+'-'+code,title,org:gov?'Digital India BHASHINI Division':novartis?'Novartis India':'Listed on Hack2skill',
    category:gov?'Government':novartis?'Company':'Other',city:novartis?'Hyderabad':'',
    mode:novartis?'Hybrid':/\nVirtual\n/.test(page.text)?'Online':'Check rules',team,source:url,url,
    platform:gov?'BHASHINI':'Hack2skill',...check.details,
    note:novartis?'Final in Hyderabad. A faculty mentor is required from the build stage.':'Check the organizer’s participation and selection criteria.'}
  if(check.destination===url.replace(/\/$/,'')+'/registration')row.applicationStep={url:check.destination,platform:'Hack2skill registration'}
  return row
}
export async function collectDynamic(id,url,read=rendered,now=Date.now()){
  const snapshot=await read(url)
  if(id==='rajasthan'){
    const links=snapshot.controls.filter(c=>/^https:\/\/istart\.rajasthan\.gov\.in\/events\/\d+\/?$/.test(c.href))
    const listings=[...snapshot.text.matchAll(/([A-Za-z]{3} \d{1,2}, 20\d{2})\s*\n([^\n]+)/g)]
    if(links.length!==listings.length||(!links.length&&!/No Events Available/i.test(snapshot.text)))throw Error('Check iStart listing format')
    const leads=[],rows=[]
    for(const [i,[,day,name]] of listings.entries()){
      if(!/hackathon|buildathon|hackfest/i.test(name)||Date.parse(day+' 23:59:59 GMT+0530')<now)continue
      const href=links[i].href
      try{
        const result=inspectDisplay(await read(href),now)
        if(result.state==='action'){
          rows.push({id:'istart-'+slug(href),url:href,title:name.trim(),org:'iStart Rajasthan',source:url,category:'Government',platform:'iStart',mode:'Check rules',city:'',...result.details})
          continue
        }
        if(result.state==='closed')continue
      }catch{ /* Leave a direct link to inspect an inaccessible notice. */ }
      leads.push({name:name.trim(),url:href})
    }
    return {kind:'Monitor',leads,rows,reason:links.length+' recent event notices checked'}
  }
  const urls=candidates(id,snapshot)
  if(!urls.length)throw Error('No event links on directory page')
  const rows=[],leads=[],excluded=[]
  let failed=0
  for(const href of urls){
    // The curated records retain the organizer's extra steps and deadline conflicts.
    if(/\/(?:prpcemhackathon27|atownlython2027|bhasha-nirman-hackathon)\/?$/i.test(href))continue
    try{
      const page=await read(href)
      const row=dynamicListing(id,href,page,now)
      const result=inspectDisplay(page,now)
      if(row)rows.push({...row,source:url})
      else if(result.state==='closed')excluded.push({url:href,name:readable(href),reason:result.reason})
      else if(/hackathon|buildathon/i.test(page.text))leads.push({url:href,name:readable(href)})
    }catch{failed++;leads.push({url:href,name:readable(href)+' · needs review'})}
  }
  if(failed===urls.length)throw Error('No directory details accessible')
  return {rows,leads,excluded,kind:'Directory',reason:urls.length+' public event links · '+excluded.length+' closed · '+failed+' unreadable'}
}
