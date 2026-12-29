import '@fontsource-variable/anek-latin/standard.css'
import './style.css'
import {createIcons,ArrowDownUp,ArrowRight,ArrowUp,ArrowUpRight,Bookmark,Building2,CalendarClock,CalendarDays,Check,ChevronDown,CircleQuestionMark,Clock,Download,Flag,Globe,
  GraduationCap,Landmark,Layers,LayoutGrid,MapPin,Megaphone,Menu,MessagesSquare,Monitor,Moon,Pause,Play,RefreshCw,Search,SlidersHorizontal,Sun,Ticket,Trophy,User,Users,X} from 'lucide'

const icons = {ArrowDownUp,ArrowRight,ArrowUp,ArrowUpRight,Bookmark,Building2,CalendarClock,CalendarDays,Check,ChevronDown,CircleQuestionMark,Clock,Download,Flag,Globe,
  GraduationCap,Landmark,Layers,LayoutGrid,MapPin,Megaphone,Menu,MessagesSquare,Monitor,Moon,Pause,Play,RefreshCw,Search,SlidersHorizontal,Sun,Ticket,Trophy,User,Users,X}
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
let summary={}, events=[], status=[], savedOnly=false, limit=24, allStates=false, filters={}, quick='', loading=true, offline=false, view='', toastTimer
const clock = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'})
const day = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',timeZone:'Asia/Kolkata'})
const calendarDate = new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'})
const dateKey = new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'})
const keyOf = n => dateKey.format(new Date(n))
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
// The smallest and largest entry a listing allows. Unpublished sizes stay unknown.
function crew({team=''}){
  if(team==='Solo')return [1,1]
  const sizes=team.match(/\d+/g)?.map(Number)
  if(!sizes)return
  if(/up to/i.test(team))return [1,sizes[0]]
  return [Math.min(...sizes),/\+/.test(team)?Infinity:Math.max(...sizes)]
}
// A listing for 1–4 people takes both a single person and a team, so it is in both lists.
const entry={Solo:e=>crew(e)?.[0]===1,Team:e=>crew(e)?.[1]>1}
const closing=(e,days)=>!!e.deadline&&!opening(e)&&Date.parse(e.deadline)-Date.now()<=days*86400000
function matching(skip){
  const tokens=$('term').value.trim().toLowerCase().split(/\s+/)
  const candidates=savedOnly ? [...bookmarks.values()].map(e=>events.find(x=>x.id===e.id)||{...e,unlisted:true}) : events.filter(active)
  const found=candidates.filter(e=>{
    const searchable=[e.title,e.org,e.mode,e.category,e.platform,e.city,e.region,e.venue,e.governmentRole,e.agency,e.eligibility,e.note,e.brief,e.steps,...(e.topics||[]),government(e)?'government govt':''].join(' ').toLowerCase()
    if (!tokens.every(t=>searchable.includes(t))) return false
    if(quick==='Government' && !sectorMatch(e,sector))return false
    if(quick==='Gujarat' && e.region!=='Gujarat')return false
    if(quick==='Week' && !closing(e,7))return false
    if(entry[quick]&&!entry[quick](e))return false
    if(quick && !['Government','Gujarat','Week','Solo','Team'].includes(quick) && e.mode!==quick && e.category!==quick)return false
    return selected().every(([key,value])=>{
      if(key==='category'&&value==='Government')return government(e)
      if(key==='fee')return /^free(?: to register)?(?:$| ·)/i.test(e.fee||'')
      if (key==='deadlineOnly') return !!e.deadline
      if(key===skip)return true
      if(key==='on')return !!e.deadline&&keyOf(e.deadline)===value
      if (key==='days') return e.deadline && Date.parse(e.deadline)-Date.now() <= Number(value)*86400000
      if (key==='size'){
        const range=crew(e)
        return !!range && Number(value)>=range[0] && Number(value)<=range[1]
      }
      return e[key]===value || (key==='platform' && e.alternate?.platform===value)
    })
  })
  const sort=$('sort').value
  return found.sort((a,b)=>{
    if (sort==='name') return a.title.localeCompare(b.title)
    if (sort==='prize') return prizeValue(b.prize)-prizeValue(a.prize)
    if (!a.deadline||!b.deadline) return Number(!!b.deadline)-Number(!!a.deadline)
    // Among events closing on the same day, show the ones with a real poster first.
    const [x,y]=[keyOf(a.deadline),keyOf(b.deadline)]
    if(x===y)return Number(!!b.poster)-Number(!!a.poster)||a.deadline.localeCompare(b.deadline)
    return x.localeCompare(y)*(sort==='soon'?1:-1)
  })
}
// The organizer's own poster. Wide artwork fills the frame. Other shapes are shown whole, over a blurred copy.
function poster({poster:{src,w,h,tone},title}){
  const fill=w/h>1.68&&w/h<1.9
  return '<div class="poster'+(fill?' fill':'')+'" style="--tone:'+esc(tone)+'">'+(fill?'':'<img class="back" src="'+esc(src)+'" alt="" loading="lazy">')+
    '<img src="'+esc(src)+'" width="'+w+'" height="'+h+'" alt="Poster for '+esc(title)+'" loading="lazy" decoding="async"></div>'
}
function saveButton(e){
  const on=bookmarks.has(e.id)
  return '<button class="mark" aria-label="'+(on?'Unsave ':'Save ')+esc(e.title)+'" aria-pressed="'+on+'" data-save="'+esc(e.id)+'" title="'+(on?'Remove bookmark':'Save hackathon')+'">'+icon('bookmark')+'</button>'
}
const advertised=e=>!opening(e)&&(e.availability?['Form visible','Apply button visible','Registration listed'].includes(e.availability):!!e.deadline)
function due(e){
  const near=['Today','Tomorrow'].find((_,i)=>e.deadline&&keyOf(e.deadline)===keyOf(Date.now()+i*86400000))
  const [label,value,tone]=!active(e)?['','Closed','']:e.unlisted?['','Check site','']:opening(e)?['Opens',day.format(new Date(e.opens)),'later']:!e.deadline?['','Check dates','']:
    ['Last date',near||day.format(new Date(e.deadline)),near?'now':closing(e,7)?'soon':'']
  return '<span class="due '+tone+'"'+(label?' title="'+label+'"':'')+'>'+icon(label==='Opens'?'flag':'clock')+(label?'<span class="'+(label==='Opens'?'':'sr')+'">'+label+' </span>':'')+esc(value)+'</span>'
}
const modeIcon=e=>({'Online':'globe','In-person':'map-pin','Hybrid':'layers'})[e.mode]||'calendar-days'
const place=e=>e.mode==='Online'?'Online':[e.city||e.region||e.mode,e.mode==='Hybrid'&&(e.city||e.region)?'Hybrid':''].filter(Boolean).join(' · ')
const sign=(name,label,style='')=>'<span class="sign '+style+'" role="img" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon(name)+'</span>'
function card(e) {
  const caution=active(e)&&!advertised(e)&&!opening(e)?e.availability||'Check before applying':''
  const fact=(name,value)=>value?'<span>'+icon(name)+esc(value)+'</span>':''
  // Without a poster, the space goes to the facts a poster would have carried.
  const plain=e.poster?'':'<p class="org">'+esc(e.org)+'</p><div class="facts">'+fact('users',e.team&&(e.team==='Solo'?'Solo':'Team of '+e.team))+fact('ticket',e.fee)+fact('monitor',e.platform)+'</div>'
  return '<article class="card'+(e.poster?'':' plain')+'" data-event="'+esc(e.id)+'">'+(e.poster?poster(e):'')+
    '<div class="info"><div class="when">'+due(e)+'<span class="place">'+icon(modeIcon(e))+'<span>'+esc(place(e))+'</span></span>'+saveButton(e)+'</div>'+
    '<h3><button data-details="'+esc(e.id)+'">'+esc(e.title)+'</button></h3>'+plain+
    '<div class="meta">'+(e.prize?'<span class="prize" title="'+esc(e.prize)+'">'+icon('trophy')+'<span>'+esc(e.prize)+'</span></span>':'')+
    '<span class="signs">'+(government(e)?sign('landmark',e.governmentRole||'Government-led'):'')+(caution?sign('circle-question-mark',caution,'caution'):'')+'</span></div></div></article>'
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
  return '<section class="gov-directory"><h3>'+icon('landmark')+' Official sites</h3>'+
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
  const heading=posts?'Community':'Notices'
  const filter=group=>'<button data-board="'+esc(group)+'" aria-pressed="'+(group===boardFilter)+'">'+esc(group||'All')+
    '<span>'+matches.filter(item=>!group||item.group===group).length+'</span></button>'
  const itemCard=item=>{
    const event=item.event
    return '<article class="card plain dispatch" data-group="'+esc(item.group)+'">'+
      '<div class="info"><h3>'+esc(item.name)+'</h3><p class="org">'+esc(item.by)+'</p><div class="dispatch-links">'+(item.url?link(item.url,'Open','outbound'):'')+
      (event?'<button class="related" data-open="'+esc(event.id)+'">Details '+icon('arrow-right')+'</button>':'')+'</div></div></article>'
  }
  const queryTag=$('term').value.trim()?'<button class="clear-query" data-remove="search">Clear “'+esc($('term').value.trim())+'” '+icon('x')+'</button>':''
  const limited=networks.filter(s=>s.kind!=='Post search').map(s=>s.name)
  const scope=posts && limited.length?'<p class="fine">'+esc(limited.join(', '))+': partner links and reviewed posts only.</p>':''
  const search=posts?'<div class="public-search"><b>Search public posts</b>'+networks.map(s=>link(s.url,s.name)).join('')+'</div>'+scope:''
  $('board').innerHTML='<div class="toolbar"><h1>'+heading+'</h1></div>'+
    '<div class="board-options" role="group" aria-label="Select a source">'+['',...groups].map(filter).join('')+queryTag+'</div>'+
    '<div class="grid" aria-live="polite">'+(results.length?results.map(item=>item.event&&!posts?card(item.event):itemCard(item)).join(''):'<p class="empty">'+
      (loading?'Checking sources…':posts?'No matching posts':'No matching notices')+'</p>')+'</div>'+search+(posts?'':governmentDirectory())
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
    const archive=historical.length?'<button id="showHistory" class="control">'+historical.length+' closed '+icon('chevron-down')+'</button>':''
    if(quick==='Government'){
      const current=events.filter(active)
      const options=[['','All calls'],['lead','Government-led'],['partner','Partners & sponsors'],['campus','IIT & NIT events']]
      board.innerHTML='<div class="board-options" role="group" aria-label="Public sector collections">'+options.map(([key,name])=>
        '<button data-sector="'+key+'" aria-pressed="'+(sector===key)+'">'+name+'<span>'+current.filter(e=>sectorMatch(e,key)).length+'</span></button>'
      ).join('')+archive+'</div>'
    }else if(archive)board.innerHTML='<div class="board-options">'+archive+'</div>'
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
function renderSide(){
  const live=events.filter(active)
  const totals={'':live,Week:live.filter(e=>closing(e,7)),Company:live.filter(e=>e.category==='Company'),Solo:live.filter(entry.Solo),Team:live.filter(entry.Team)}
  for(const b of all('[data-total]'))b.textContent=(totals[b.dataset.total]||live.filter(e=>e.mode===b.dataset.total)).length
  const counts=new Map()
  for(const e of live)if(e.region&&e.region!=='Gujarat')counts.set(e.region,(counts.get(e.region)||0)+1)
  const list=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
  $('states').innerHTML=list.filter(([name],i)=>allStates||i<5||name===filters.region).map(([name,n])=>
    '<button data-region="'+esc(name)+'" aria-pressed="'+(filters.region===name&&channel==='events'&&!savedOnly)+'">'+esc(name)+' <b>'+n+'</b></button>').join('')
  $('allStates').hidden=list.length<=5
  $('allStates').textContent=allStates?'Fewer states':'All '+(list.length+1)+' states'
  $('allStates').setAttribute('aria-expanded',allStates)
}
const weekday=new Intl.DateTimeFormat('en-IN',{weekday:'short',timeZone:'Asia/Kolkata'})
function renderDates(){
  const counts={}
  for(const e of matching('on'))if(active(e)&&e.deadline&&!opening(e)){const key=keyOf(e.deadline);counts[key]=(counts[key]||0)+1}
  const days=Array.from({length:14},(_,i)=>new Date(Date.now()+i*86400000))
  const top=Math.max(1,...days.map(d=>counts[keyOf(d)]||0))
  $('dates').innerHTML=days.map((d,i)=>{
    const key=keyOf(d),n=counts[key]||0,label=day.format(d)+', '+n+' closing'
    return '<button data-day="'+key+'" aria-pressed="'+(filters.on===key)+'" aria-label="'+label+'" title="'+label+'"'+(n?'':' disabled')+'><i style="height:'+(n?Math.round(8+36*n/top):3)+'px;--n:'+i+'"></i><strong>'+
      day.format(d).split(' ')[0]+'</strong><small>'+(i?weekday.format(d):'Today')+'</small></button>'
  }).join('')
}
// Large posters of the biggest prizes, changing every few seconds until paused, hovered or focused.
// Anyone can type a prize on a listing site, so a claim of a crore needs a public body or company behind it.
const credible=e=>prizeValue(e.prize)<1e7||government(e)||e.category==='Company'
let slides=[],slide=0
function renderSpotlight(home){
  const pick=home?events.filter(e=>active(e)&&advertised(e)&&e.poster&&e.poster.w/e.poster.h>1.2&&prizeValue(e.prize)&&credible(e)).sort((a,b)=>prizeValue(b.prize)-prizeValue(a.prize)).slice(0,6):[]
  $('spotlight').hidden=!pick.length
  if(!pick.length||pick.map(e=>e.id).join()===slides.map(e=>e.id).join())return
  slides=pick
  $('reel').innerHTML=slides.map((e,i)=>'<button data-slide="'+i+'" aria-label="Show '+esc(e.title)+'"><img src="'+esc(e.poster.src)+'" alt=""><i></i></button>').join('')
  showSlide(0)
}
function showSlide(i){
  slide=(i+slides.length)%slides.length
  const e=slides[slide], stage=$('stage'), old=[...stage.children]
  const next=document.createElement('article')
  next.className='slide'
  next.dataset.event=e.id
  next.innerHTML='<img class="back" src="'+esc(e.poster.src)+'" alt=""><div class="say">'+due(e)+'<h2><button data-details="'+esc(e.id)+'">'+esc(e.title)+'</button></h2>'+
    '<p class="prize">'+icon('trophy')+esc(e.prize)+'</p><p class="place">'+icon(modeIcon(e))+esc(place(e))+'</p></div>'+
    '<div class="frame"><img src="'+esc(e.poster.full)+'" width="'+e.poster.w+'" height="'+e.poster.h+'" alt="Poster for '+esc(e.title)+'"></div>'
  stage.append(next)
  draw(next)
  for(const item of old)item.inert=true
  setTimeout(()=>old.forEach(item=>item.remove()),old.length?650:0)
  all('[data-slide]').forEach((b,n)=>b.setAttribute('aria-current',n===slide))
}
function render(reset=true,reveal=reset){
  const typed=$('term').value.trim()
  const feeds=boards(), listing=channel==='events'
  $('govTotal').textContent=events.filter(e=>active(e)&&government(e)).length
  $('gujTotal').textContent=events.filter(e=>active(e)&&e.region==='Gujarat').length
  $('postTotal').textContent=feeds.social.length
  renderSide()
  document.body.classList.remove('menu-open')
  $('menu').setAttribute('aria-expanded',false)
  $('noticeTotal').textContent=feeds.notices.length
  $('board').hidden=listing
  $('results').hidden=!listing
  $('term').setAttribute('aria-label',listing?'Search hackathons':channel==='social'?'Search community posts':'Search notices')
  placeholder()
  all('[data-channel]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.channel===channel))
  renderSpotlight(listing&&!savedOnly&&!quick&&!typed&&!selected().some(([key])=>key!=='on'))
  if(!listing){
    $('saved').setAttribute('aria-pressed',false)
    all('[data-quick]').forEach(b=>b.setAttribute('aria-pressed',false))
    renderBoard(feeds[channel])
    return
  }
  if(reset)limit=24
  const list=matching()
  renderDates()
  regionalInfo(list,feeds)
  $('saved').setAttribute('aria-pressed',savedOnly)
  const regional=!savedOnly&&['Gujarat','Government'].includes(quick)
  const open=regional&&$('sort').value==='soon'?[...list].sort((a,b)=>Number(advertised(b))-Number(advertised(a))):savedOnly||regional?list:list.filter(advertised)
  const undated=savedOnly||regional?[]:list.filter(event=>!advertised(event))
  const onlyUndated=undated.length&&!open.length
  $('heading').textContent=(savedOnly?'Saved':quick==='Government'&&sector==='campus'?'IIT & NIT events':onlyUndated?'Check before applying':quick==='Week'?'Closing this week':quick?quick+' hackathons':'Hackathons')+(filters.region?' in '+filters.region:'')
  $('count').textContent=loading&&!list.length?'…':onlyUndated?undated.length:open.length
  $('more').hidden=limit>=list.length
  $('sortValue').textContent=$('sort').selectedOptions[0].text
  all('[data-quick]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.quick===quick && (!!quick||!selected().length)))
  const tags=selected().map(([k,v])=>[k,k==='deadlineOnly'?'Has registration date':k==='on'?'Last date '+day.format(new Date(v+'T12:00:00+05:30')):k==='days'?'Within '+v+' days':k==='size'?(v==='1'?'Solo allowed':'Team of '+v):v])
  $('filterCount').hidden=!tags.length
  $('filterCount').textContent=tags.length
  if($('term').value.trim())tags.push(['search','“'+$('term').value.trim()+'”'])
  $('active').innerHTML=tags.map(([k,v])=>'<button data-remove="'+k+'">'+esc(v)+icon('x')+'</button>').join('')
  $('grid').classList.toggle('reveal',reveal)
  $('grid').setAttribute('aria-busy',loading)
  $('grid').innerHTML=open.slice(0,limit).map(card).join('')
  if (undated.length && limit>open.length) {
    $('grid').innerHTML+='<section class="later">'+(onlyUndated?'':'<h2 class="pending">Check before applying</h2>')+'<div class="grid">'+undated.slice(0,limit-open.length).map(card).join('')+'</div></section>'
  }
  if (!list.length) {
    const empty=savedOnly&&!bookmarks.size
    const issue=!events.length&&(offline||status.some(s=>['Unavailable','Fallback'].includes(s.kind)))
    $('grid').innerHTML=loading?'<p class="sr">Loading hackathons</p>'+'<div class="card ghost" aria-hidden="true"><div class="poster"></div><div class="info"><i></i><i></i></div></div>'.repeat(8):
      '<div class="empty"><h3>'+(empty?'Nothing saved yet':issue?'Couldn’t load listings':'No matches')+'</h3>'+
      (issue?'<button class="control" id="retry">Retry</button>':'<button class="control" id="reset">See all hackathons</button>')+'</div>'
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
  openPanel('filters','Filters','<form id="preferences"><div class="fields">'+(filters.on?'<input type="hidden" name="on" value="'+esc(filters.on)+'">':'')+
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
const fold=(title,html,open)=>html?'<details class="fold"'+(open?' open':'')+'><summary>'+title+icon('chevron-down')+'</summary><div>'+html+'</div></details>':''
function details(e){
  const fact=(name,label,value)=>value?'<div title="'+label+'"'+(value.length>42?' class="wide"':'')+'><dt>'+icon(name)+'<span class="sr">'+label+'</span></dt><dd>'+esc(value)+'</dd></div>':''
  const ready=active(e)&&!e.unlisted&&advertised(e)
  const cutoff=!active(e)?'Closed':!e.deadline?'Check dates on site':e.dateOnly?calendarDate.format(new Date(e.deadline)):full(e.deadline)
  const links=[e.source&&e.source!==e.url&&link(e.source,'Source'),
    e.official&&link(e.official,/\.pdf$/i.test(e.official)?'Timeline':e.official.includes('drive.google.com')?'Problem statements':'Organizer')].filter(Boolean).join(' ')
  openPanel('event-'+e.id,'Hackathon',
    (e.poster?'<button class="zoom" style="--tone:'+esc(e.poster.tone)+'" data-zoom="'+esc(e.poster.full)+'" aria-label="View the full poster"><img src="'+esc(e.poster.full)+'" width="'+e.poster.w+'" height="'+e.poster.h+'" alt="Poster for '+esc(e.title)+'"></button>':'')+
    '<div class="intro"><div><h3>'+esc(e.title)+'</h3><p>'+esc(e.org)+'</p></div>'+saveButton(e)+'</div>'+
    '<dl>'+fact('clock','Apply by',cutoff)+(e.opens?fact('flag','Registration starts','Opens '+calendarDate.format(new Date(e.opens))):'')+
    fact('trophy','Prizes',e.prize)+fact(modeIcon(e),'Mode',[e.mode,regionName(e)].filter(Boolean).join(' · '))+fact('building-2','Venue',e.venue)+
    fact('users','Team size',e.team&&(e.team==='Solo'?'Solo':'Team of '+e.team))+fact('ticket','Entry fee',e.fee&&(/^₹/.test(e.fee)?e.fee+' entry':e.fee))+
    fact('calendar-days','Event dates',e.eventDates)+fact('graduation-cap','Eligibility',e.eligibility)+
    fact('landmark','Public agency',[e.governmentRole,e.agency].filter(Boolean).join(' · '))+fact('monitor','Hosted on',e.platform)+'</dl>'+
    fold('About',(e.topics?.length?'<div class="topics">'+e.topics.map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>':'')+(e.brief?'<p>'+esc(e.brief)+'</p>':'')+(e.note?'<p class="note">'+esc(e.note)+'</p>':''))+
    fold('How to enter',e.steps&&'<p>'+esc(e.steps)+'</p>')+
    fold('Rounds',e.stages?.length&&'<ol class="rounds">'+e.stages.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>')+
    fold('Key dates',e.dates?.length&&e.dates.map(d=>'<p class="round-date">'+esc(d.name)+'<b>'+esc(d.date)+'</b></p>').join(''))+
    fold(esc(e.availability||'Registration links'),linkCheck(e)+(e.alternate?linkCheck(e.alternate):'')+(e.applicationStep?linkCheck(e.applicationStep):''),active(e)&&!ready)+
    '<p class="fine">'+(e.unlisted?'No longer in the live feed. Check availability before applying.':'Confirm dates and rules on the organizer’s site.')+'</p>'+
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
  const unavailable=failed.length?fold('Unavailable now <span>'+failed.length+'</span>',failed.map(s=>'<p>'+esc(s.name)+' <small>'+esc(s.reason)+'</small></p>').join('')):''
  const schedule=offline?'Local server unavailable':!last?'Waiting for the first update':(loading?'Updating…':'Last cycle · '+full(last))+'<br>Next refresh · '+full(next)
  openPanel('sources','Sources','<div class="schedule"><span>'+icon('refresh-cw')+'</span><div><b>'+(next-last>45*60_000?'Every hour':'Every 30 minutes')+'</b><p>'+schedule+'</p></div></div>'+
    '<div class="tally"><p><b>'+events.filter(active).length+'</b>hackathons</p><p><b>'+status.length+'</b>sources</p>'+(audit?'<p><b>'+audit.checked+'</b>links checked</p>':'')+'</div>'+
    (audit?fold('Link checks','<p>'+audit.checked+' of '+audit.total+' registration links checked. '+esc(checks)+'</p><p class="fine">Only the first step of a form is checked. No applications are submitted.</p>'+
      '<a class="download" download href="/api/registration-links.csv">'+icon('download')+'Download CSV</a>'):'')+
    fold('How sources work','<p>'+planned.length+' planned sources · '+(status.length-planned.length)+' extra. Feeds import listings, monitors scan notices and directories surface links. '+indirect+' use alternate coverage or need manual review.</p>')+unavailable+rows+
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
// If a copied poster has since been removed, its card becomes a plain one instead of a broken image.
document.addEventListener('error',ev=>{
  const old=ev.target.closest?.('.poster')?.closest('.card'), e=old&&find(old.dataset.event)
  if(!e)return
  const holder=document.createElement('div')
  holder.innerHTML=card({...e,poster:undefined})
  draw(holder)
  old.replaceWith(holder.firstChild)
},true)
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
    if(channel==='events'){filters={};quick=''}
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
  if(button?.dataset.zoom){
    $('viewed').src=button.dataset.zoom
    $('viewed').alt=button.querySelector('img').alt
    $('viewer').showModal()
    return
  }
  if(button?.dataset.slide){showSlide(Number(button.dataset.slide));return}
  if(button?.hasAttribute('data-motion')){paused=!paused;store('hackhunt-paused',paused);motion();return}
  if(button?.id==='allStates'){allStates=!allStates;renderSide();return}
  if(button?.dataset.day){
    if(filters.on===button.dataset.day)delete filters.on
    else filters.on=button.dataset.day
    render()
    all('[data-day]').find(b=>b.dataset.day===button.dataset.day)?.focus({preventScroll:true})
    return
  }
  const region=button?.dataset.region
  if(region){
    const same=filters.region===region&&channel==='events'&&!savedOnly
    channel='events';savedOnly=false
    resetAll()
    history.replaceState(null,'','#events')
    if(!same)filters.region=region
    render()
    window.scrollTo(0,0)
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
  const card=!ev.target.closest('a')&&ev.target.closest('[data-event]')
  if(card){showEvent(card.dataset.event);return}
  if(button?.hasAttribute('data-quick')){
    if(channel!=='events'){channel='events';resetAll()}
    const next=button.dataset.quick
    if(['Government','Gujarat'].includes(next)){
      resetAll()
      savedOnly=false
      quick=next
      history.replaceState(null,'','#'+quick.toLowerCase())
      render()
      window.scrollTo(0,0)
      return
    }
    if(groupKey())history.replaceState(null,'','#events')
    quick=next
    if(!quick)filters={}
    if(quick==='Government'||quick==='Company')delete filters.category
    else if(entry[quick])delete filters.size
    else delete filters.mode
    if(quick)delete filters.region
    savedOnly=false
    render()
    window.scrollTo(0,0)
  }
  if(button?.dataset.remove){
    if(button.dataset.remove==='search')$('term').value=''
    else delete filters[button.dataset.remove]
    render()
  }
  if(button?.id==='retry')load(true)
  if(button?.id==='reset'){savedOnly=false;resetAll();if(groupKey())history.replaceState(null,'','#events');render()}
})
$('search').onsubmit=ev=>{ev.preventDefault();render(true,false);window.scrollTo(0,0)}
$('term').oninput=()=>render(true,false)
$('sort').onchange=()=>render()
$('filters').onclick=filterPanel
$('sources').onclick=sourcesPanel
$('more').onclick=()=>{limit+=24;render(false)}
$('saved').onclick=()=>{channel='events';savedOnly=!savedOnly;resetAll();render();window.scrollTo(0,0)}
$('backTop').onclick=()=>window.scrollTo(0,0)
document.querySelector('.close').onclick=()=>$('panel').close()
$('viewer').onclick=()=>$('viewer').close()
$('reel').addEventListener('animationend',ev=>{if(ev.animationName==='fill')showSlide(slide+1)})
function menu(open){
  document.body.classList.toggle('menu-open',open)
  $('menu').setAttribute('aria-expanded',open)
  if(open)document.querySelector('.side nav button').focus()
  else $('menu').focus()
}
$('menu').onclick=()=>menu(true)
$('scrim').onclick=()=>menu(false)
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&document.body.classList.contains('menu-open'))menu(false)})
$('panel').onclose=()=>{view=''}
$('panel').onclick=e=>{
  if(e.target===$('panel')){
    const b=e.target.getBoundingClientRect()
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()
  }
}
function placeholder(){$('term').placeholder=channel==='events'?'Search hackathons':channel==='social'?'Search posts':'Search notices'}
let night=stored('hackhunt-night',false)
function theme(){
  document.documentElement.classList.toggle('night',night)
  document.querySelector('meta[name="theme-color"]').content=night?'#0b2e23':'#0b4a37'
  $('theme').innerHTML=icon(night?'sun':'moon')
  $('theme').setAttribute('aria-label',night?'Use light theme':'Use dark theme')
  $('theme').title=$('theme').getAttribute('aria-label')
  draw($('theme'))
}
$('theme').onclick=()=>{night=!night;store('hackhunt-night',night);theme()}
let paused=stored('hackhunt-paused',matchMedia('(prefers-reduced-motion: reduce)').matches)
function motion(){
  document.body.classList.toggle('paused',paused)
  for(const b of all('[data-motion]')){
    b.innerHTML=icon(paused?'play':'pause')
    b.title=paused?'Play movement':'Pause movement'
    b.setAttribute('aria-label',b.title)
    draw(b)
  }
}
draw()
theme()
function regionalRoute(){
  channel='events';savedOnly=false;resetAll();quick=groupKey()
  render()
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',regionalRoute)
motion()
quick=groupKey()
render()
load()
