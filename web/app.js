import '@fontsource/anton/latin.css'
import './style.css'
import {createIcons, Bookmark, ChevronDown, Globe, Search, ArrowRight, ArrowUpRight, ArrowUp, LayoutGrid,
  MapPin, Layers, Landmark, Pause, Play, ArrowDownUp, SlidersHorizontal, Trophy, Users, CalendarDays, X, RefreshCw, Check} from 'lucide'

const icons = {Bookmark,ChevronDown,Globe,Search,ArrowRight,ArrowUpRight,ArrowUp,LayoutGrid,MapPin,Layers,
  Landmark,Pause,Play,ArrowDownUp,SlidersHorizontal,Trophy,Users,CalendarDays,X,RefreshCw,Check}
const draw = () => createIcons({icons})
const $ = id => document.getElementById(id)
const all = selector => [...document.querySelectorAll(selector)]
const esc = str => String(str ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const icon = id => '<i aria-hidden="true" data-lucide="'+id+'"></i>'
const link = (url,text,cls='') => '<a class="'+cls+'" href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+esc(text)+icon('arrow-up-right')+'</a>'
function stored(key,initial){
  try {return JSON.parse(localStorage.getItem(key)) ?? initial} catch {return initial}
}
function store(key,value) {
  try {localStorage.setItem(key,JSON.stringify(value))} catch {notify('Browser storage unavailable. Changes last until reload.')}
}
const bookmarks = new Map(stored('hackhunt-saved',[]))
const updateTotal = () => $('savedTotal').textContent=bookmarks.size
let events=[], status=[], savedOnly=false, limit=12, filters={}, quick='', loading=true, offline=false, view='', toastTimer
const clock = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'})
const day = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'})
const full = n => clock.format(new Date(n))+' IST'
const active = event => !event.closed && Date.parse(event.deadline||event.until)>Date.now()
const selected = () => Object.entries(filters).filter(([,value])=>value)
function notify(text){
  $('toast').textContent=text
  $('toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2700)
}
function prizeValue(prize=''){
  const [,value,unit] = prize.replaceAll(',','').match(/₹\s*([\d.]+)\s*([klc]?)/i)||[]
  return (Number(value)||0)*({k:1e3,l:1e5,c:1e7}[unit?.toLowerCase()]||1)
}
function matching(){
  const tokens=$('term').value.trim().toLowerCase().split(/\s+/)
  const candidates=savedOnly ? [...bookmarks.values()].map(e=>events.find(x=>x.id===e.id)||{...e,unlisted:true}) : events.filter(active)
  const found=candidates.filter(e=>{
    const searchable=[e.title,e.org,e.mode,e.category,e.platform,e.city,e.eligibility,e.note].join(' ').toLowerCase()
    if (!tokens.every(t=>searchable.includes(t))) return false
    if (quick && e.mode!==quick && e.category!==quick) return false
    return selected().every(([key,value])=>{
      if (key==='days') return e.deadline && Date.parse(e.deadline)-Date.now() <= Number(value)*86400000
      if (key==='solo') return /^1(\D|$)|individual/i.test(e.team||'')
      return e[key]===value || (key==='platform' && e.alternate?.platform===value)
    })
  })
  const sort=$('sort').value
  return found.sort((a,b)=>{
    if (sort==='name') return a.title.localeCompare(b.title)
    if (sort==='prize') return prizeValue(b.prize)-prizeValue(a.prize)
    if (!a.deadline||!b.deadline) return Number(!!b.deadline)-Number(!!a.deadline)
    return a.deadline.localeCompare(b.deadline)*(sort==='soon'?1:-1)
  })
}
function tile(event){
  const title=event.title.toLowerCase()
  const index = /webathon/.test(title)?0:/hackwise/.test(title)?1:/smart center|robot|hardware/.test(title)?2:
    /science|quantum/.test(title)?6:/\bai\b|neural|prompt/.test(title)?3:/game|play/.test(title)?5:
    [...event.id].reduce((n,c)=>n+c.charCodeAt(0),0)%9
  return '<span class="tile t'+index+'" aria-hidden="true"></span>'
}
function saveButton(e){
  const on=bookmarks.has(e.id)
  return '<button class="mark" aria-label="'+(on?'Unsave ':'Save ')+esc(e.title)+'" aria-pressed="'+on+'" data-save="'+esc(e.id)+'" title="'+(on?'Remove bookmark':'Save hackathon')+'">'+icon('bookmark')+'</button>'
}
function card(e) {
  const status=!active(e)?'Closed':e.unlisted?'Check availability':e.deadline?'Closes '+day.format(new Date(e.deadline)):'Check dates'
  const urgent=active(e) && Date.parse(e.deadline)-Date.now()<=86400000
  const field=(name,label,style='')=>'<span class="'+style+'">'+icon(name)+esc(label)+'</span>'
  const modeIcon={'Online':'globe','In-person':'map-pin','Hybrid':'layers'}[e.mode]||'calendar-days'
  return '<article class="card" data-event="'+esc(e.id)+'">'+
    '<div class="card-top">'+tile(e)+'<div><h3><button data-details="'+esc(e.id)+'">'+esc(e.title)+'</button></h3><p title="'+esc(e.org)+'">'+esc(e.org)+'</p></div>'+saveButton(e)+'</div>'+
    '<div class="meta">'+field(modeIcon,e.mode)+(e.city?field(e.mode==='In-person'?'landmark':'map-pin',e.city):'')+
    (e.prize?field('trophy',e.prize):'')+(e.team && !e.city?field('users',e.team):'')+'</div>'+
    '<div class="card-bottom">'+field('calendar-days',status,urgent?'urgent':'')+'<span class="details">Details '+icon('arrow-up-right')+'</span></div></article>'
}
function render(reset=true){
  if(reset)limit=12
  const list=matching()
  $('saved').setAttribute('aria-pressed',savedOnly)
  $('heading').textContent=savedOnly?'Saved hackathons':'Open hackathons'
  const open=savedOnly?list:list.filter(event=>event.deadline)
  const undated=savedOnly?[]:list.filter(event=>!event.deadline)
  $('count').textContent=loading&&!list.length?'…':open.length
  $('more').hidden=limit>=list.length
  $('sortValue').textContent=$('sort').selectedOptions[0].text
  all('[data-quick]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.quick===quick && (!!quick||!selected().length)))
  const tags=selected().map(([k,v])=>[k,k==='days'?'Within '+v+' days':k==='solo'?'Solo allowed':v])
  $('filterCount').hidden=!tags.length
  $('filterCount').textContent=tags.length
  if($('term').value.trim())tags.push(['search','“'+$('term').value.trim()+'”'])
  $('active').innerHTML=tags.map(([k,v])=>'<button data-remove="'+k+'">'+esc(v)+icon('x')+'</button>').join('')
  $('grid').setAttribute('aria-busy',loading)
  $('grid').innerHTML=open.slice(0,limit).map(card).join('')
  if (undated.length && limit>open.length) {
    $('grid').innerHTML+='<h2 class="pending">Check registration dates</h2>'+undated.slice(0,limit-open.length).map(card).join('')
  }
  if (!list.length) {
    const empty=savedOnly&&!bookmarks.size
    const issue=offline||status.some(s=>s.error)
    const title=loading?'Checking the latest listings…':empty?'No saved hackathons yet':!events.length&&issue?'Couldn’t load listings':'No matches found'
    const hint=empty?'Tap the bookmark on an event to keep it on this device.':'Try a different keyword or clear your filters.'
    $('grid').innerHTML='<div class="empty"><h3>'+title+'</h3>'+(loading?'':!events.length&&issue?
      '<button class="ink-btn" id="retry">Retry</button>':'<p>'+hint+'</p><button class="ink-btn" id="reset">Explore all hackathons</button>')+'</div>'
  }
  updateTotal()
  draw()
}
function resetAll(){
  filters={};quick='';$('term').value='';$('sort').value='soon'
}
function openPanel(type,title,html){
  view=type
  $('dialogTitle').textContent=title
  $('body').innerHTML=html
  if (!$('panel').open) $('panel').showModal()
  $('panel').scrollTop=0
  draw()
}
function filterPanel(){
  const options=key=>[...new Set(events.flatMap(x=>[x[key],x.alternate?.[key]]).filter(Boolean))].sort()
  const field=(key,title,values)=>'<label>'+title+'<select name="'+key+'"><option value="">Any</option>'+
    values.map(v=>'<option value="'+esc(v)+'" '+(filters[key]===v?'selected':'')+'>'+esc(v)+(key==='days'?' days':'')+'</option>').join('')+'</select></label>'
  const checkbox=(key,text,value)=>'<label class="check"><input type="checkbox" name="'+key+'" value="'+value+'" '+(filters[key]?'checked':'')+'>'+text+'</label>'
  openPanel('filters','Filter hackathons','<form id="preferences"><div class="fields">'+
    field('mode','Mode',options('mode'))+field('category','Organizer',options('category'))+
    field('city','City',options('city'))+field('days','Closing within',['3','7','14','30'])+
    field('platform','Platform',options('platform'))+'</div><div class="checks">'+
    checkbox('fee','Free entry','Free')+checkbox('solo','Solo allowed','Yes')+
    '</div><div class="actions"><button type="button" id="clearFilters">Reset</button><button type="submit" class="primary">Apply filters '+icon('check')+'</button></div></form>')
  $('preferences').onsubmit=ev=>{
    ev.preventDefault()
    filters=Object.fromEntries(new FormData(ev.currentTarget))
    quick=''
    $('panel').close()
    render()
  }
  $('clearFilters').onclick=()=>{filters={};quick='';$('panel').close();render()}
}
function details(e, extra=''){
  const field=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value||'Check organizer page')+'</dd></div>'
  const ready=active(e)&&!e.unlisted&&e.deadline
  const links = [e.source!==e.url&&link(e.source,e.platform==='NSM'?'Official notice':'Source'),e.official&&link(e.official,'Organizer'),
    e.alternate&&link(e.alternate.url,e.alternate.platform)].filter(Boolean).join(' ')
  openPanel('event-'+e.id,'Hackathon details','<div class="intro">'+tile(e)+'<div><h3>'+esc(e.title)+'</h3><p>'+esc(e.org)+'</p></div>'+saveButton(e)+'</div>'+
    '<dl>'+field('Mode',[e.mode,e.city].filter(Boolean).join(' · '))+field('Platform',e.platform)+
    field('Prize pool',e.prize)+field('Team size',e.team)+field('Entry fee',e.fee)+field('Apply by',!active(e)?'Closed':e.deadline?full(e.deadline):'Check dates')+
    field('Eligibility',e.eligibility)+'</dl>'+(e.note?'<p class="note">'+esc(e.note)+'</p>':'')+
    '<p class="fine">'+esc(extra||'Confirm eligibility and dates on the organizer’s site.')+'</p><div class="actions"><div class="links">'+links+'</div>'+
    link(e.url,ready?e.application||'Apply on '+e.platform:'View listing','primary')+'</div>')
}
function find(id){return events.find(e=>e.id===id)||bookmarks.get(id)}
async function showEvent(id){
  const e=find(id)
  if(!e)return
  if(!events.includes(e))return details({...e,unlisted:true})
  if(!e.url.startsWith('https://unstop.com/hackathons/'))return details(e)
  details(e,'Checking the organizer’s page…')
  try {
    const response=await fetch('/api/details?id='+encodeURIComponent(id))
    if(!response.ok)throw Error()
    const data=await response.json()
    Object.assign(e,data)
    if(view==='event-'+id)details(e,Object.keys(data).length?'':'Additional details unavailable. Confirm the rules on Unstop.')
    if(bookmarks.has(id)){bookmarks.set(id,e);store('hackhunt-saved',[...bookmarks])}
    render(false)
  }catch{if(view==='event-'+id)details(e,'Couldn’t update the details. Showing the latest listing.')}
}
function sourcesPanel(){
  const rows=status.map(s=>'<div class="source-row"><div>'+link(s.url,s.name)+'<small>'+(s.success?'Checked '+full(s.success):'No successful check yet')+'</small></div><strong>'+ (s.error?'Unavailable':s.success?s.count:'…')+'</strong></div>').join('')
  const linkedIn='https://www.google.com/search?q='+encodeURIComponent('site:linkedin.com/posts "hackathon" "India" "register"')+'&tbs=qdr:m'
  openPanel('sources','Data sources','<p class="fine">India matches per source before merging duplicates. Includes listings from Brabble and official government notices.</p>'+rows+
    '<div class="source-row"><div>'+link(linkedIn,'Search LinkedIn announcements')+'<small>Manual web search. LinkedIn posts aren’t imported.</small></div></div>'+
    '<p class="fine">The panel checks for updates hourly while running. Government sources refresh every 6 hours and the calendar every 12 hours.</p>'+
    '<div class="actions"><a href="https://brabble.ai" target="_blank" rel="noopener">Brabble.ai</a><button class="primary" id="refresh" '+(loading?'disabled':'')+'>'+icon('refresh-cw')+(loading?'Checking…':'Check for updates')+'</button></div>')
  $('refresh').onclick=()=>load(true)
}
let timer
async function load(force=false){
  clearTimeout(timer)
  loading=true
  if(view==='sources')sourcesPanel()
  try{
    const response=await fetch(force?'/api/refresh':'/api/events',{method:force?'POST':'GET'})
    if(!response.ok)throw Error()
    const data=await response.json()
    events=data.events;status=data.status;offline=false;loading=data.refreshing
  }catch{offline=true;loading=false}
  const errors=offline||status.some(s=>s.error)
  $('sources').classList.toggle('warning',errors)
  $('feedLabel').textContent=offline?'Offline':loading?'Checking':errors?'Partial feed':'Live feed'
  $('notice').textContent=offline?'Local server unreachable. Showing results already loaded.':errors?'Some sources are unavailable. Check Live feed for details.':''
  render(false)
  if(view==='sources')sourcesPanel()
  if(force&&!errors)notify('Up to date · '+events.length+' listings')
  timer=setTimeout(load,loading?1600:60000)
}

document.addEventListener('click',ev=>{
  const button=ev.target.closest('button')
  if(button?.dataset.save){
    const id=button.dataset.save, e=find(id)
    if(!e)return
    if(bookmarks.has(id))bookmarks.delete(id)
    else bookmarks.set(id,e)
    store('hackhunt-saved',[...bookmarks])
    if(view==='event-'+id)details(e)
    render(false)
    notify(bookmarks.has(id)?'Saved on this device':'Removed from saved')
    return
  }
  const card=ev.target.closest('[data-event]')
  if(card)showEvent(card.dataset.event)
  if(button?.hasAttribute('data-quick')){
    quick=button.dataset.quick
    if(!quick)filters={}
    if(quick==='Government')delete filters.category
    else delete filters.mode
    render()
  }
  if(button?.dataset.remove){
    if(button.dataset.remove==='search')$('term').value=''
    else delete filters[button.dataset.remove]
    render()
  }
  if(button?.id==='retry')load(true)
  if(button?.id==='reset'){savedOnly=false;resetAll();render()}
})
$('search').onsubmit=ev=>{ev.preventDefault();render();$('discover').scrollIntoView()}
$('term').oninput=()=>render()
$('sort').onchange=()=>render()
$('filters').onclick=filterPanel
$('sources').onclick=sourcesPanel
$('more').onclick=()=>{limit+=12;render(false)}
$('saved').onclick=()=>{savedOnly=!savedOnly;resetAll();render();$('discover').scrollIntoView()}
$('backTop').onclick=()=>window.scrollTo(0,0)
document.querySelector('.close').onclick=()=>$('panel').close()
$('panel').onclose=()=>{view=''}
$('panel').onclick=e=>{
  if(e.target===$('panel')){
    const b=e.target.getBoundingClientRect()
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()
  }
}
function placeholder(){
  const width=$('term').clientWidth
  $('term').placeholder=width<210?'Search events or cities…':width<320?'Search events, skills, cities…':'Search hackathons, organizers, cities…'
}
new ResizeObserver(placeholder).observe($('term'))
let paused=stored('hackhunt-paused',matchMedia('(prefers-reduced-motion: reduce)').matches)
function motion(){
  document.body.classList.toggle('paused',paused)
  $('motion').innerHTML=icon(paused?'play':'pause')
  $('motion').title=paused?'Play animation':'Pause animation'
  $('motion').setAttribute('aria-label',$('motion').title)
  draw()
}
for(let i=0;i<24;i++){
  const mote=document.createElement('span')
  mote.style.cssText='top:'+Math.random()*98+'%;left:'+(35+Math.random()*65)+'%;--speed:'+(5+Math.random()*6)+'s;--delay:-'+(i*2.4)+'s'
  $('wind').append(mote)
}
for(const [offset,scale] of [[0,1],[1.1,.68],[1.9,.44]]){
  const bird=document.createElement('div')
  bird.className='bird'
  bird.style.cssText='--delay:'+offset+'s;--scale:'+scale
  $('wind').append(bird)
}
$('motion').onclick=()=>{paused=!paused;store('hackhunt-paused',paused);motion()}
motion()
render()
load()
