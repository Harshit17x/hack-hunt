import {enrich,history} from './programmes.js'
import {coverage} from './directory.js'
import {results} from './scraper.js'
import {sixHours} from './links.js'

export function formatTeam(value){
  if(!value)return ''
  const label=String(value).trim().replace(/\s+members?$/i,'').replace(/(\d)\s*(?:to|-|–)\s*(\d)/gi,'$1–$2')
  return /^(1|individual( participation)?|solo)$/i.test(label)?'Solo':label
}
export function nextRun(state,now=Date.now()){
  const times=Object.values(state).map(s=>s.checked).filter(Number.isFinite)
  return times.length?Math.min(...times)+sixHours:now
}
function checkFor(row,checks,now){
  const {state='pending',checked,code,reason='Awaiting check'}=checks[row.url]||{}
  if(checked && now-checked>=sixHours && !['broken','closed'].includes(state))return {state:'stale',checked,code,reason:'Recheck due · '+reason}
  if(state==='unknown' && code===200 && row.browserChecked && checked<=Date.parse(row.browserChecked) && now-Date.parse(row.browserChecked)<sixHours){
    return {state:'browser',checked:Date.parse(row.browserChecked),code,reason:'Registration button seen in browser'}
  }
  return {state,checked,code,reason}
}
const inactive=check=>check.state==='closed'||check.state==='broken'
export function availability(row,now=Date.now()){
  if(row.opens&&Date.parse(row.opens)>now)return 'Opens later'
  const step=row.applicationStep?.check
  if(step&&inactive(step))return 'Broken application step'
  if(row.conflict)return 'Conflicting dates'
  const evidence=step||row.check
  switch(evidence.state){
    case 'form':return 'Form visible'
    case 'action':return 'Apply button visible'
    case 'listed':return 'Registration listed'
    case 'signin':return 'Sign-in required'
    case 'upcoming':return 'Opens later'
    case 'pending':return 'Checking'
    default:return 'Check manually'
  }
}
export function panel(state,checks,now=Date.now()){
  const data=results(state,now)
  const events=[],links=[]
  for(const item of data.events){
    const primary=checkFor(item,checks,now)
    const alt=item.alternate
    const row=enrich({...item,...checks[item.url]?.details,check:primary})
    if(new URL(row.url).hostname==='form.jotform.com')row.platform='Jotform'
    row.team=formatTeam(row.team)
    if(alt)row.alternate={...alt,check:checkFor(alt,checks,now)}
    if(item.applicationStep)row.applicationStep={...item.applicationStep,check:checkFor(item.applicationStep,checks,now)}
    row.availability=availability(row,now)
    for(const entry of [row,row.alternate,row.applicationStep].filter(Boolean)){
      links.push({title:item.title,platform:entry.platform,team:row.team,url:entry.url,availability:row.availability,...entry.check})
    }
    if(inactive(primary)||row.closed){
      if(!row.alternate||inactive(row.alternate.check))continue
      Object.assign(row,row.alternate,{alternate:undefined,closed:false})
      row.availability=availability(row,now)
    }
    if(row.alternate && inactive(row.alternate.check))delete row.alternate
    if(row.deadline&&Date.parse(row.deadline)<=now)continue
    if(row.applicationStep&&inactive(row.applicationStep.check)){
      row.note='An additional application step failed. Confirm a working route with the organizer. '+(row.note||'')
    }
    events.push(row)
  }
  const audit={total:links.length,checked:links.filter(l=>l.checked).length,counts:{}}
  for(const link of links)audit.counts[link.state]=(audit.counts[link.state]||0)+1
  const status=coverage(state,events,now)
  const archived=history.filter(h=>Date.parse(h.deadline+'T23:59:59+05:30')<now && !events.some(e=>e.title===h.title))
  for(const source of status){
    if(!['Central government','State and UT','Government portals'].includes(source.category))continue
    for(const item of source.excluded){
      if(!item.url||archived.some(h=>h.url===item.url)||events.some(e=>e.url===item.url))continue
      archived.push({title:item.name,url:item.url,org:source.name,note:item.reason})
    }
  }
  return {events,links,audit,status,archived}
}

export function csv(lines){
  // Quoted fields still need protection against spreadsheet formula evaluation.
  function cell(value){
    const text=String(value??'').replaceAll('"','""')
    return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text+'"'
  }
  return '\ufeff'+lines.map(row=>row.map(cell).join(',')).join('\r\n')
}
export function report(links){
  return csv([['Event','Platform','Team size','Application page','HTTP','Result','Event status','Check detail','Checked at (UTC)'],
    ...links.map(e=>[e.title,e.platform,e.team||'Unlisted',e.url,e.code,e.state,e.availability,e.reason,e.checked?new Date(e.checked).toISOString():''])])
}
