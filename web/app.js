import '@fontsource/anton/latin.css'
import './style.css'
import {startScreen} from './start.js'
import {createIcons, Bookmark,Megaphone,MessagesSquare,Building2,Download,Monitor,Sun,Moon, ChevronDown, Globe, Search, ArrowRight, ArrowUpRight, ArrowUp, LayoutGrid,
  MapPin, Layers, Landmark, Pause, Play, ArrowDownUp, SlidersHorizontal, Trophy, Users, CalendarDays, X, RefreshCw, Check} from 'lucide'

const icons = {Bookmark,Megaphone,MessagesSquare,Building2,Download,Monitor,Sun,Moon,ChevronDown,Globe,Search,ArrowRight,ArrowUpRight,ArrowUp,LayoutGrid,MapPin,Layers,
  Landmark,Pause,Play,ArrowDownUp,SlidersHorizontal,Trophy,Users,CalendarDays,X,RefreshCw,Check}
const draw = (root=document) => createIcons({icons,root})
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
let channel='events', boardFilter='', sector=''
let summary={}, events=[], status=[], savedOnly=false, limit=12, filters={}, quick='', loading=true, offline=false, view='', toastTimer
const clock = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'})
const day = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'})
const calendarDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})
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
const government=e=>!!e.governmentRole||e.category==='Government'
const campus=e=>e.category==='College'&&/\b(?:Indian Institute of Technology|National Institute of Technology|IIT|NIT)\b/i.test(e.org)
const sectorMatch=(e,key)=>key==='campus'?campus(e):key==='lead'?e.category==='Government':key==='partner'?!!e.governmentRole&&e.category!=='Government':government(e)
const groupKey=()=>({'#government':'Government','#gujarat':'Gujarat'})[location.hash.toLowerCase()]||''
const regionName=e=>[...new Set([e.city,e.region].filter(Boolean))].join(', ')
const opening=e=>e.opens && Date.parse(e.opens)>Date.now()
function matching(){
  const tokens=$('term').value.trim().toLowerCase().split(/\s+/)
  const candidates=savedOnly ? [...bookmarks.values()].map(e=>events.find(x=>x.id===e.id)||{...e,unlisted:true}) : events.filter(active)
  const found=candidates.filter(e=>{
    const searchable=[e.title,e.org,e.mode,e.category,e.platform,e.city,e.region,e.venue,e.governmentRole,e.agency,e.eligibility,e.note,e.brief,e.steps,...(e.topics||[]),government(e)?'government govt':''].join(' ').toLowerCase()
    if (!tokens.every(t=>searchable.includes(t))) return false
    if(quick==='Government' && !sectorMatch(e,sector))return false
    if(quick==='Gujarat' && e.region!=='Gujarat')return false
    if(quick && !['Government','Gujarat'].includes(quick) && e.mode!==quick && e.category!==quick)return false
    return selected().every(([key,value])=>{
      if(key==='category'&&value==='Government')return government(e)
      if(key==='fee')return /^free(?: to register)?(?:$| ·)/i.test(e.fee||'')
      if (key==='deadlineOnly') return !!e.deadline
      if (key==='days') return e.deadline && Date.parse(e.deadline)-Date.now() <= Number(value)*86400000
      if (key==='size'){
        const [min,max=min]=(e.team==='Solo'?'1':e.team||'').split('–').map(Number)
        return Number(value)>=min && Number(value)<=max
      }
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
const advertised=e=>!opening(e)&&(e.availability?['Form visible','Apply button visible','Registration listed'].includes(e.availability):!!e.deadline)
function card(e) {
  const caution=e.availability==='Registration listed'?'':e.availability||''
  const status=!active(e)?'Closed':e.unlisted?'Check availability':opening(e)?'Opens '+day.format(new Date(e.opens)):e.deadline?'Closes '+day.format(new Date(e.deadline)):'Check dates'
  const urgent=active(e) && Date.parse(e.deadline)-Date.now()<=86400000
  const field=(name,label,style='')=>'<span class="'+style+'">'+icon(name)+esc(label)+'</span>'
  const size=e.team==='Solo'?'Solo':e.team?'Team of '+e.team:'Team size unlisted'
  const modeIcon={'Online':'globe','In-person':'map-pin','Hybrid':'layers'}[e.mode]||'calendar-days'
  return '<article class="card" data-event="'+esc(e.id)+'">'+
    '<div class="card-top">'+tile(e)+'<div><h3><button data-details="'+esc(e.id)+'">'+esc(e.title)+'</button></h3><p title="'+esc(e.org)+'">'+esc(e.org)+'</p></div>'+saveButton(e)+'</div>'+
    (government(e)?'<div class="call-type">'+icon('landmark')+esc(e.governmentRole||'Government-led')+'</div>':'')+
    (e.brief?'<p class="card-brief">'+esc(e.brief)+'</p>':'')+
    '<div class="hosting">'+field('monitor',e.platform)+field('users',size)+(caution?'<small class="'+(advertised(e)?'positive':'')+'">'+esc(caution)+'</small>':'')+'</div>'+
    '<div class="meta">'+field(modeIcon,e.mode,{'Online':'online','Hybrid':'hybrid','In-person':'onsite'}[e.mode])+(regionName(e)?field('map-pin',regionName(e)):'')+
    (e.prize?field('trophy',e.prize):'')+'</div>'+
    '<div class="card-bottom">'+field('calendar-days',status,urgent?'urgent':'')+'<span class="details">Details '+icon('arrow-up-right')+'</span></div></article>'
}
function boards(){
  const social=[], notices=[]
  for(const e of events){
    if(!government(e)||!active(e))continue
    notices.push({name:e.title,group:'Government',by:e.org,via:e.availability,event:e})
  }
  for(const source of status){
    if(['states','union','gujarat','infosys'].includes(source.id)||source.kind==='Unavailable')continue
    for(const item of source.leads||[]){
      if(item.expires && item.expires<=Date.now())continue
      if(source.category==='Social'){
        const event=item.match && events.find(e=>active(e)&&e.title.toLowerCase().includes(item.match.toLowerCase()))
        social.push({...item,group:source.name,by:source.name,event})
        continue
      }
      const government=['Government portals','Central government','State and UT','Public institution','Public sector'].includes(source.category)
      const group=government?'Government':source.category==='Campus'?'Campus':source.category==='Listing sites'?'Directories':''
      if(!group||/apply by \d+\/\d+\/2[0-5]\b|historical|expired|closed|winners|\b202[0-5]\b/i.test(item.name))continue
      if(notices.some(n=>n.url===item.url||n.event?.source===item.url||n.event?.url===item.url))continue
      notices.push({...item,group,by:source.name,via:'Notice to review'})
    }
  }
  return {social,notices}
}
function governmentDirectory(){
  const sources=status.filter(s=>['states','union'].includes(s.id)&&s.leads?.length)
  if(!sources.length)return ''
  return '<section class="gov-directory"><div><h3>'+icon('landmark')+' Government directory</h3>'+
    '<p>Explore more official sites by region or ministry. These links open government directories and agency pages.</p></div>'+
    sources.map(source=>{
      const title=source.id==='states'?'States and union territories':'Union ministries and departments'
      return '<div class="agency"><label>'+title+'<select data-agency="'+source.id+'">'+
        '<option value="">Choose from '+source.leads.length+'</option>'+
        source.leads.map(item=>'<option value="'+esc(item.url)+'">'+esc(item.name)+'</option>').join('')+
        '</select></label><a aria-label="Open selected government website" target="_blank" rel="noopener noreferrer">'+icon('arrow-up-right')+'</a></div>'
    }).join('')+'</section>'
}
$('board').addEventListener('change',event=>{
  if(!event.target.matches('[data-agency]'))return
  const select=event.target
  const anchor=select.closest('.agency').querySelector('a')
  if(!select.value){anchor.removeAttribute('href');return}
  anchor.href=select.value
  anchor.setAttribute('aria-label','Open '+select.selectedOptions[0].text)
})
function renderBoard(items){
  const posts=channel==='social'
  const networks=status.filter(s=>s.category==='Social')
  const groups=posts?networks.map(s=>s.name):['Government','Campus','Directories']
  const query=$('term').value.trim().toLowerCase().split(/\s+/)
  const matches=items.filter(item=>query.every(t=>[item.name,item.by,item.group,item.event?.city,item.event?.region,item.event?.agency].join(' ').toLowerCase().includes(t)))
  const results=matches.filter(item=>!boardFilter||item.group===boardFilter)
  const heading=posts?'Community posts':'Noticeboard'
  const help=posts?'Posts can help you find a team or hear about a launch. Check entry details on the organizer’s site.':
    'Browse government calls, campus notices and directory announcements. Check the organizer’s dates before applying.'
  const filter=group=>'<button data-board="'+esc(group)+'" aria-pressed="'+(group===boardFilter)+'">'+esc(group||'All')+
    '<span>'+matches.filter(item=>!group||item.group===group).length+'</span></button>'
  const itemCard=item=>{
    const event=item.event
    const button=event?'<button class="related" data-open="'+esc(event.id)+'">Event details '+icon('arrow-right')+'</button>':''
    const open=item.url?link(item.url,posts?'Read post':'View notice','outbound'):''
    const date=event?.deadline?' · Apply by '+day.format(new Date(event.deadline)):''
    return '<article class="dispatch" data-group="'+esc(item.group)+'"><div class="dispatch-source">'+
      icon(posts?'messages-square':item.group==='Government'?'landmark':'megaphone')+esc(item.by)+'</div>'+
      '<h3>'+esc(item.name)+'</h3><p>'+esc((item.via||'Public link')+date)+'</p><div class="dispatch-links">'+open+button+'</div></article>'
  }
  const queryTag=$('term').value.trim()?'<button class="clear-query" data-remove="search">Clear “'+esc($('term').value.trim())+'” '+icon('x')+'</button>':''
  const limited=networks.filter(s=>s.kind!=='Post search').map(s=>s.name)
  const scope=posts && limited.length?' Using partner links and reviewed posts for '+limited.join(', ')+'.':''
  const search=posts?'<div class="public-search"><b>Search public posts</b>'+networks.map(s=>link(s.url,s.name)).join('')+'</div>':''
  $('board').innerHTML='<div class="board-intro"><h2>'+heading+'</h2><p>'+esc(help+scope)+'</p></div>'+
    '<div class="board-options" role="group" aria-label="Select a source">'+['',...groups].map(filter).join('')+queryTag+'</div>'+
    '<div class="grid reveal" aria-live="polite">'+(results.length?results.map(itemCard).join(''):'<p class="empty">'+
      (loading?'Checking sources…':posts?'No matching posts. Try a public search below.':'No matching notices. Try a different source or keyword.')+'</p>')+'</div>'+search+(posts?'':governmentDirectory())
  draw($('board'))
}
function regionalInfo(list,feeds){
  const query=$('term').value.trim().toLowerCase()
  const local=quick==='Gujarat'||filters.region==='Gujarat'||query.includes('gujarat')
  const focus=quick==='Government'||filters.category==='Government'
  const activeGroup=local||focus
  const reviewed=summary.archived||[]
  const historical=reviewed.filter(e=>{
    if(quick==='Government'&&sector==='campus')return false
    if(savedOnly||(!activeGroup&&!query)||(!local&&!focus&&quick))return false
    if(local&&e.region!=='Gujarat')return false
    if(filters.region&&filters.region!==e.region)return false
    const text=[e.region,e.org,e.title,'government govt',e.note].join(' ').toLowerCase()
    return query.split(/\s+/).every(t=>text.includes(t)||text.replaceAll(' ','').includes(t))
  })
  const board=$('collection')
  board.innerHTML=''
  if(activeGroup&&!savedOnly){
    const segments=[
      [list.filter(advertised).length,'registration advertised'],
      [list.filter(opening).length,'opening later'],
      [list.filter(e=>!opening(e)&&!advertised(e)).length,'requiring a check or sign-in']
    ].filter(([n])=>n).map(([n,label])=>n+' '+label).join(' · ')
    const archive=historical.length?'<button id="showHistory">'+historical.length+' closed '+(historical.length===1?'call':'calls')+' '+icon('chevron-down')+'</button>':''
    board.innerHTML='<div class="collection-note"><span>'+esc(segments||'No current matches')+'</span>'+archive+'</div>'
    if(quick==='Government'){
      const current=events.filter(active)
      const options=[['','All calls'],['lead','Government-led'],['partner','Partners & sponsors'],['campus','IIT & NIT events']]
      board.innerHTML+='<div class="board-options" role="group" aria-label="Public sector collections">'+options.map(([key,name])=>
        '<button data-sector="'+key+'" aria-pressed="'+(sector===key)+'">'+name+'<span>'+current.filter(e=>sectorMatch(e,key)).length+'</span></button>'
      ).join('')+'</div>'+(sector==='campus'?'<p class="fine">Separate campus listings from IITs and NITs. Student clubs may organize these events.</p>':'')
    }
    draw(board)
  }
  const history=$('history')
  history.innerHTML=''
  if(local&&!focus&&!savedOnly && !query.replace('gujarat','').trim()){
    const other=feeds.notices.filter(n=>!n.event&&/gujarat/i.test(n.name))
    if(other.length)history.innerHTML='<h3>Gujarat notices to review</h3>'+other.map(n=>link(n.url,n.name,'regional-notice')).join('')
  }
  if(historical.length){
    const show=local||!!query
    history.innerHTML+='<details id="past" '+(show?'open':'')+'><summary>Closed calls · '+historical.length+'</summary>'+
      historical.map(item=>'<article><div><strong>'+esc(item.title)+'</strong><span>'+esc(item.org)+'</span></div>'+
        '<div><b>Closed'+(item.deadline?' '+new Date(item.deadline).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric'}):'')+'</b>'+
        '<p>'+esc(item.note)+'</p></div><div>'+link(item.url,'Notice')+(item.alternate?link(item.alternate,'Another source'):'')+'</div></article>').join('')+'</details>'
  }
  draw(history)
}
function render(reset=true,reveal=reset){
  const feeds=boards(), listing=channel==='events'
  $('govTotal').textContent=events.filter(e=>active(e)&&government(e)).length
  $('gujTotal').textContent=events.filter(e=>active(e)&&e.region==='Gujarat').length
  $('postTotal').textContent=feeds.social.length
  $('noticeTotal').textContent=feeds.notices.length
  $('board').hidden=listing
  $('results').hidden=!listing
  $('term').setAttribute('aria-label',listing?'Search hackathons':channel==='social'?'Search community posts':'Search notices')
  placeholder()
  all('[data-channel]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.channel===channel))
  if(!listing){
    $('saved').setAttribute('aria-pressed',false)
    all('[data-quick]').forEach(b=>b.setAttribute('aria-pressed',false))
    renderBoard(feeds[channel])
    return
  }
  if(reset)limit=12
  const list=matching()
  regionalInfo(list,feeds)
  $('saved').setAttribute('aria-pressed',savedOnly)
  const regional=!savedOnly&&['Gujarat','Government'].includes(quick)
  const open=regional&&$('sort').value==='soon'?[...list].sort((a,b)=>Number(advertised(b))-Number(advertised(a))):savedOnly||regional?list:list.filter(advertised)
  const undated=savedOnly||regional?[]:list.filter(event=>!advertised(event))
  const onlyUndated=undated.length&&!open.length
  $('heading').textContent=savedOnly?'Saved hackathons':regional?(quick==='Government'&&sector==='campus'?'IIT & NIT events':quick+' hackathons'):onlyUndated?'Check before applying':'Registration listed'
  $('count').textContent=loading&&!list.length?'…':onlyUndated?undated.length:open.length
  $('more').hidden=limit>=list.length
  $('sortValue').textContent=$('sort').selectedOptions[0].text
  all('[data-quick]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.quick===quick && (!!quick||!selected().length)))
  const tags=selected().map(([k,v])=>[k,k==='deadlineOnly'?'Has registration date':k==='days'?'Within '+v+' days':k==='size'?(v==='1'?'Solo allowed':'Team of '+v):v])
  $('filterCount').hidden=!tags.length
  $('filterCount').textContent=tags.length
  if($('term').value.trim())tags.push(['search','“'+$('term').value.trim()+'”'])
  $('active').innerHTML=tags.map(([k,v])=>'<button data-remove="'+k+'">'+esc(v)+icon('x')+'</button>').join('')
  $('grid').classList.toggle('reveal',reveal)
  $('grid').setAttribute('aria-busy',loading)
  $('grid').innerHTML=open.slice(0,limit).map(card).join('')
  if (undated.length && limit>open.length) {
    $('grid').innerHTML+=(onlyUndated?'':'<h2 class="pending">Check before applying</h2>')+undated.slice(0,limit-open.length).map(card).join('')
  }
  if (!list.length) {
    const empty=savedOnly&&!bookmarks.size
    const issue=offline||status.some(s=>['Unavailable','Fallback'].includes(s.kind))
    const title=loading?'Checking the latest listings…':empty?'No saved hackathons yet':!events.length&&issue?'Couldn’t load listings':'No matches found'
    const hint=$('past')?'See closed calls below for previous editions.':empty?'Tap the bookmark on an event to keep it on this device.':'Try a different keyword or clear your filters.'
    $('grid').innerHTML='<div class="empty"><h3>'+title+'</h3>'+(loading?'':!events.length&&issue?
      '<button class="ink-btn" id="retry">Retry</button>':'<p>'+hint+'</p><button class="ink-btn" id="reset">Explore all hackathons</button>')+'</div>'
  }
  updateTotal()
  draw($('active'))
  draw($('grid'))
}
function resetAll(){
  filters={};quick='';sector='';$('term').value='';$('sort').value='soon'
}
function openPanel(type,title,html){
  view=type
  $('panel').dataset.view=type
  $('dialogTitle').textContent=title
  $('body').innerHTML=html
  if (!$('panel').open) $('panel').showModal()
  $('panel').scrollTop=0
  draw($('body'))
}
function filterPanel(){
  const options=key=>[...new Set(events.flatMap(x=>[x[key],x.alternate?.[key]]).filter(Boolean))].sort()
  const field=(key,title,values)=>'<label>'+title+'<select name="'+key+'"><option value="">Any</option>'+
    values.map(v=>'<option value="'+esc(v)+'" '+(filters[key]===v?'selected':'')+'>'+esc(v)+(key==='days'?' days':key==='size'&&v==='1'?' (solo)':'')+'</option>').join('')+'</select></label>'
  const checkbox=(key,text,value)=>'<label class="check"><input type="checkbox" name="'+key+'" value="'+value+'" '+(filters[key]?'checked':'')+'>'+text+'</label>'
  openPanel('filters','Filter hackathons','<form id="preferences"><div class="fields">'+
    field('mode','Mode',options('mode'))+field('category','Organizer',options('category'))+
    field('region','State or UT',options('region'))+field('city','City',options('city'))+field('days','Closing within',['3','7','14','30'])+
    field('platform','Platform',options('platform'))+field('size','My team size',['1','2','3','4','5','6','7','8','9','10'])+
    field('availability','Registration status',options('availability'))+'</div><div class="checks">'+
    checkbox('fee','Free entry','Free')+checkbox('deadlineOnly','Has registration date','Yes')+
    '</div><div class="actions"><button type="button" id="clearFilters">Reset</button><button type="submit" class="primary">Apply filters '+icon('check')+'</button></div></form>')
  $('preferences').onsubmit=ev=>{
    ev.preventDefault()
    filters=Object.fromEntries(new FormData(ev.currentTarget))
    if(groupKey())history.replaceState(null,'','#events')
    quick=''
    $('panel').close()
    render()
  }
  $('clearFilters').onclick=()=>{filters={};quick='';$('panel').close();render()}
}
function linkCheck(entry){
  const check=entry.check||{}
  const name=new URL(entry.url).hostname.replace(/^www\./,'')
  const label=check.reason||'No recent check'
  const stamp=check.checked?' · '+full(check.checked):''
  const uncertain=!['action','form'].includes(check.state)
  const action=['broken','closed'].includes(check.state)?'<b>'+esc(entry.platform+' · '+name)+'</b>':link(entry.url,entry.platform+' · '+name)
  return '<div class="link-check'+(uncertain?' limited':'')+'">'+action+
    '<small>'+esc(label+stamp)+'</small></div>'
}
function details(e){
  const field=(label,value)=>'<div><dt>'+label+'</dt><dd>'+esc(value||'Not listed')+'</dd></div>'
  const ready=active(e)&&!e.unlisted&&advertised(e)
  const cutoff=!active(e)?'Closed':!e.deadline?'Confirm on site':e.dateOnly?calendarDate.format(new Date(e.deadline))+' · Time not listed':full(e.deadline)
  const links=[e.source&&e.source!==e.url&&link(e.source,'Source'),
    e.official&&link(e.official,/\.pdf$/i.test(e.official)?'Timeline':e.official.includes('drive.google.com')?'Problem statements':'Organizer')].filter(Boolean).join(' ')
  openPanel('event-'+e.id,'Hackathon details','<div class="intro">'+tile(e)+'<div><h3>'+esc(e.title)+'</h3><p>'+esc(e.org)+'</p></div>'+saveButton(e)+'</div>'+
    (e.brief?'<p class="brief">'+esc(e.brief)+'</p>':'')+
    (e.topics?.length?'<div class="topics">'+e.topics.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'')+
    '<dl>'+field('Mode',[e.mode,regionName(e)].filter(Boolean).join(' · '))+field('Hosted on',e.platform)+
    field('Organizer type',e.governmentRole||e.category)+(e.agency?field('Public agency',e.agency):'')+
    (e.opens?field('Registration starts',calendarDate.format(new Date(e.opens))):'')+(e.eventDates?field('Event dates',e.eventDates):'')+
    (e.venue?field('Venue',e.venue):'')+
    field('Prizes',e.prize)+field('Team size',e.team)+field('Entry fee',e.fee)+field('Apply by',cutoff)+
    field('Eligibility',e.eligibility)+'</dl>'+(e.note?'<p class="note">'+esc(e.note)+'</p>':'')+
    (e.steps?'<h4>How to enter</h4><p class="brief">'+esc(e.steps)+'</p>':'')+
    (e.stages?.length?'<h4>Rounds</h4><ol class="rounds">'+e.stages.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>':'')+
    (e.dates?.length?'<h4>Key dates</h4>'+e.dates.map(d=>'<p class="round-date">'+esc(d.name)+'<b>'+esc(d.date)+'</b></p>').join(''):'')+
    '<h4>'+esc(e.availability||'Registration links')+'</h4>'+linkCheck(e)+(e.alternate?linkCheck(e.alternate):'')+(e.applicationStep?linkCheck(e.applicationStep):'')+
    '<p class="fine">'+(e.unlisted?'No longer in the live feed. Check availability before applying.':e.reviewed?'Manually reviewed notice. Check the organizer’s page for changes.':'Confirm eligibility and dates on the organizer’s site.')+'</p>'+
    '<div class="actions"><div class="links">'+links+'</div>'+link(e.url,ready?e.application||'Apply on '+e.platform:'View listing','primary')+'</div>')
}
function find(id){return events.find(e=>e.id===id)||bookmarks.get(id)}
function showEvent(id){
  const e=find(id)
  if(e)details(events.includes(e)?e:{...e,unlisted:true})
}
function sourceRow(s){
  const posts=s.category==='Social'
  const count=posts?s.leads.length:s.count
  const extra=(s.leads||[]).length?'<details class="leads"><summary>'+s.leads.length+
    (posts?' posts':s.kind==='Directory'?' directory links':' notices to review')+'</summary>'+s.leads.map(l=>link(l.url,l.name)).join('')+'</details>':''
  const time=s.checked?'Checked '+full(s.checked):''
  const excluded=s.excluded?.length?'<details class="leads"><summary>'+s.excluded.length+' closed calls</summary>'+s.excluded.map(l=>link(l.url,l.name+' · '+l.reason)).join('')+'</details>':''
  const backups=(s.fallbacks||[]).map(url=>link(url,new URL(url).hostname.replace(/^www\./,'')+(url.endsWith('xml')?' index':''))).join(' ')
  const description=[s.reason,s.history,time].filter(Boolean).join(' · ')
  return '<div class="source-row"><div>'+link(s.url,s.name)+'<small>'+esc(description)+'</small>'+backups+extra+excluded+'</div>'+
    '<div class="source-kind"><b class="'+(['Unavailable','Manual','Fallback','Indirect'].includes(s.kind)?'attention':'')+'">'+esc(s.kind)+'</b>'+
    '<small>'+count+(posts?(count===1?' post':' posts'):count===1?' match':' matches')+'</small></div></div>'
}
function sourcesPanel(){
  const {audit,last,next}=summary
  const groups=Object.groupBy(status,s=>s.category)
  const planned=status.filter(s=>s.planned)
  const indirect=status.filter(s=>['Fallback','Indirect','Manual'].includes(s.kind)).length
  const failed=status.filter(s=>s.kind==='Unavailable')
  const rows=Object.entries(groups).map(([category,group])=>
    '<details class="source-group"><summary>'+esc(category)+' <span>'+group.length+'</span>'+icon('chevron-down')+'</summary>'+group.map(sourceRow).join('')+'</details>').join('')
  const checks=audit?Object.entries(audit.counts).map(([k,n])=>n+' '+({
    listed:'registration listings',form:'forms opened',action:'application controls',browser:'browser checks',reached:'headers only',stale:'due for recheck',upcoming:'not open yet',
    signin:'sign-in required',blocked:'restricted',broken:'broken',closed:'closed',unknown:'inconclusive',pending:'pending'
  }[k]||k)).join(' · '):''
  const unavailable=failed.length?'<p class="fine">Unavailable · '+esc(failed.map(s=>s.name+' ('+s.reason+')').join(', '))+'</p>':''
  const schedule=offline?'Local server unavailable':!last?'Waiting for the first update':(loading?'Updating…':'Last cycle · '+full(last))+'<br>Next refresh · '+full(next)
  openPanel('sources','Sources & updates','<div class="schedule"><div>'+icon('refresh-cw')+'Every 6 hours</div><p>'+schedule+'</p></div>'+
    (audit?'<h4>'+audit.checked+' of '+audit.total+' registration links checked</h4><p class="fine">'+esc(checks)+'</p>'+
      '<p class="fine">Includes alternate links and additional steps. Registration listed means the site advertises entry. Only the first step of a form is checked. No applications are submitted.</p>'+
      '<a class="download" download href="/api/registration-links.csv">'+icon('download')+'Download link report (CSV)</a>':'')+
    '<h4>'+planned.length+' planned sources · '+(status.length-planned.length)+' extra</h4>'+
    '<p class="fine">Feeds import listings. Monitors scan notices. Directories surface links. '+indirect+' sources use alternate coverage or need manual review. Matches can overlap across sources.</p>'+unavailable+rows+
    '<div class="actions"><a href="https://brabble.ai" target="_blank" rel="noopener">Brabble.ai</a><button class="primary" id="refresh" '+(loading?'disabled':'')+'>'+icon('refresh-cw')+(loading?'Checking…':'Check for updates')+'</button></div>')
  $('refresh').onclick=()=>load(true)
}
let timer,requesting=false
async function load(force=false){
  if(requesting)return
  requesting=true
  clearTimeout(timer)
  const wasLoading=loading, previousStatus=status, previous=events, wasOffline=offline
  try{
    const response=await fetch(force?'/api/refresh':'/api/events',{method:force?'POST':'GET'})
    if(!response.ok)throw Error()
    summary=await response.json()
    events=summary.events;status=summary.status;offline=false;loading=summary.refreshing
  }catch{offline=true;loading=false}
  requesting=false
  const errors=offline||status.some(s=>s.kind==='Unavailable')
  $('sources').classList.toggle('warning',errors)
  $('sources').classList.toggle('syncing',loading)
  $('feedLabel').textContent=offline?'Offline':loading?'Updating':'Sources'
  $('notice').textContent=offline?'Local server unavailable. Showing previously loaded results.':summary.refreshError||''
  const changed=JSON.stringify(previousStatus)!==JSON.stringify(status)||wasLoading!==loading||wasOffline!==offline||JSON.stringify(previous)!==JSON.stringify(events)
  if(changed||!events.length)render(false,!previous.length&&!!events.length)
  if(force&&!offline&&!loading)notify('No further updates due')
  if(view==='sources'&&(force||changed)){
    const top=$('panel').scrollTop
    const expanded=all('#body details').map(item=>item.open)
    sourcesPanel()
    all('#body details').forEach((item,i)=>item.open=!!expanded[i])
    $('panel').scrollTop=top
  }
  timer=setTimeout(load,loading?6500:60000)
}
document.addEventListener('click',ev=>{
  const button=ev.target.closest('button')
  if(button?.hasAttribute('data-sector')){
    sector=button.dataset.sector
    render()
    all('[data-sector]').find(b=>b.dataset.sector===sector)?.focus({preventScroll:true})
    return
  }
  if(button?.id==='showHistory'){
    $('past').open=true
    $('past').scrollIntoView({block:'start'})
    $('past').querySelector('summary').focus({preventScroll:true})
    return
  }
  if(button?.dataset.channel){
    if(['Government','Gujarat'].includes(quick))quick=''
    if(groupKey())history.replaceState(null,'',location.pathname+location.search+'#events')
    channel=button.dataset.channel
    savedOnly=false
    boardFilter=''
    render()
    return
  }
  if(button?.hasAttribute('data-board')){
    boardFilter=button.dataset.board
    render()
    all('[data-board]').find(b=>b.dataset.board===boardFilter)?.focus({preventScroll:true})
    return
  }
  if(button?.dataset.open){showEvent(button.dataset.open);return}
  if(button?.dataset.save){
    const id=button.dataset.save, e=find(id)
    if(!e)return
    if(bookmarks.has(id))bookmarks.delete(id)
    else bookmarks.set(id,e)
    store('hackhunt-saved',[...bookmarks])
    if(view==='event-'+id)showEvent(id)
    render(false)
    if(bookmarks.has(id)){
      for(const mark of all('[data-save]'))if(mark.dataset.save===id)mark.classList.add('spark')
    }
    notify(bookmarks.has(id)?'Saved on this device':'Removed from saved')
    return
  }
  const card=ev.target.closest('[data-event]')
  if(card)showEvent(card.dataset.event)
  if(button?.hasAttribute('data-quick')){
    if(channel!=='events'){channel='events';resetAll()}
    const next=button.dataset.quick
    if(['Government','Gujarat'].includes(next)){
      resetAll()
      savedOnly=false
      quick=next
      history.replaceState(null,'','#'+quick.toLowerCase())
      render()
      $('discover').scrollIntoView()
      return
    }
    if(groupKey())history.replaceState(null,'','#events')
    quick=next
    if(!quick)filters={}
    if(quick==='Government'||quick==='Company')delete filters.category
    else delete filters.mode
    render()
  }
  if(button?.dataset.remove){
    if(button.dataset.remove==='search')$('term').value=''
    else delete filters[button.dataset.remove]
    render()
  }
  if(button?.id==='retry')load(true)
  if(button?.id==='reset'){savedOnly=false;resetAll();if(groupKey())history.replaceState(null,'','#events');render()}
})
$('search').onsubmit=ev=>{ev.preventDefault();render();$('discover').scrollIntoView()}
$('term').oninput=()=>render()
$('sort').onchange=()=>render()
$('filters').onclick=filterPanel
$('sources').onclick=sourcesPanel
$('more').onclick=()=>{limit+=12;render(false)}
$('saved').onclick=()=>{channel='events';savedOnly=!savedOnly;resetAll();render();$('discover').scrollIntoView()}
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
  if(channel!=='events'){
    $('term').placeholder=channel==='social'?'Search community posts…':'Search notices…'
    return
  }
  const width=$('term').clientWidth
  $('term').placeholder=width<210?'Search events or cities…':width<320?'Search events, skills, cities…':'Search hackathons, organizers, cities…'
}
new ResizeObserver(placeholder).observe($('term'))
let night=stored('hackhunt-night',false)
function theme(){
  document.documentElement.classList.toggle('night',night)
  document.querySelector('meta[name="theme-color"]').content=night?'#091127':'#101937'
  $('theme').innerHTML=icon(night?'sun':'moon')
  $('theme').title=night?'Switch to day theme':'Switch to night theme'
  $('theme').setAttribute('aria-label',$('theme').title)
  draw($('theme'))
}
$('theme').onclick=()=>{night=!night;store('hackhunt-night',night);theme()}
draw()
theme()
let paused=stored('hackhunt-paused',matchMedia('(prefers-reduced-motion: reduce)').matches)
function motion(){
  document.body.classList.toggle('paused',paused)
  document.documentElement.style.scrollBehavior=paused?'auto':''
  $('motion').innerHTML=icon(paused?'play':'pause')
  $('motion').title=paused?'Play animation':'Pause animation'
  $('motion').setAttribute('aria-label',$('motion').title)
  draw($('motion'))
}
for(let i=0;i<24;i++){
  const mote=document.createElement('span')
  if(i%5===0)mote.className='leaf'
  mote.style.cssText='top:'+Math.random()*98+'%;left:'+(35+Math.random()*65)+'%;--speed:'+(5+Math.random()*6)+'s;--delay:-'+(i*2.4)+'s'
  $('wind').append(mote)
}
for(const [offset,scale] of [[0,1],[1.1,.68],[1.9,.44]]){
  const bird=document.createElement('div')
  bird.className='bird'
  bird.style.cssText='--delay:'+offset+'s;--scale:'+scale
  $('wind').append(bird)
}
for(const [x,y] of [[58,19],[79,9],[52,67],[90,39],[64,31],[84,69],[96,18]]){
  const star=document.createElement('div')
  star.className='glint'
  star.style.cssText='left:'+x+'%;top:'+y+'%;--delay:-'+(x/9)+'s'
  $('wind').append(star)
}
$('motion').onclick=()=>{paused=!paused;store('hackhunt-paused',paused);motion()}
function regionalRoute(){
  channel='events';savedOnly=false;resetAll();quick=groupKey()
  if(quick&&!$('enter').hidden)$('enter').click()
  render()
  if(quick)$('discover').scrollIntoView()
}
window.addEventListener('hashchange',regionalRoute)
motion()
quick=groupKey()
startScreen(paused)
render()
if(quick)$('discover').scrollIntoView()
load()
