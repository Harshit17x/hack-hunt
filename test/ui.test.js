import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {build} from 'esbuild'
import {readFile} from 'node:fs/promises'
import {coverage} from '../directory.js'
import {refreshEvery} from '../links.js'

const bundle=await build({entryPoints:['web/app.js'],write:false,bundle:true,format:'iife',loader:{'.css':'empty'}})
const html=await readFile('web/index.html','utf8')
const now=Date.now()
const event={title:'Build India',org:'India Builders',city:'Pune',mode:'Hybrid',url:'https://apply.example.org/',platform:'Portal',
  team:'2–4',availability:'Apply button visible',category:'Company',deadline:new Date(now+86400000).toISOString(),id:'one',check:{state:'action',checked:now,reason:'Application action found'}}
const events=[event,{...event,title:'State challenge',category:'Government',id:'two',team:'',availability:'Broken application step',applicationStep:{platform:'Extra',url:'https://bad.example.org/',check:{state:'broken',reason:'Page not found'}},alternate:{platform:'Forms',url:'https://forms.example.org/',check:{state:'signin',reason:'Sign-in required'}}}]
async function mount(t,snapshots={},overrides={},hash=''){
  const {window}=new JSDOM(html,{url:'http://localhost:4173/'+hash,runScripts:'outside-only'})
  t.after(()=>window.close())
  window.matchMedia=()=>({matches:false})
  window.scrollTo=()=>{}
  window.HTMLElement.prototype.scrollIntoView=()=>{}
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'))}
  window.fetch=async()=>({ok:true,json:async()=>({events,status:coverage(snapshots,[]),last:now,next:now+refreshEvery,refreshing:false,audit:{total:3,checked:3,counts:{signin:1,action:2}},...overrides})})
  window.eval(bundle.outputFiles[0].text)
  await new Promise(resolve=>setImmediate(resolve))
  const get=selector=>window.document.querySelector(selector)
  return {get,click:selector=>get(selector).click(),window}
}
test('card essentials, details as facts, company and government filters, alternate sign-in and team ranges',async t=>{
  const {get,click}=await mount(t)
  assert.equal(get('#count').textContent,'1')
  assert.match(get('.pending').textContent,/Check before applying/)
  assert.match(get('.card .due').textContent,/Last date (Today|Tomorrow)/)
  assert.equal(get('.card .place').textContent,'Pune · Hybrid')
  click('[data-quick="Company"]')
  assert.equal(get('#count').textContent,'1')
  assert.match(get('.card').textContent,/Build India/)
  click('[data-quick="Government"]')
  assert.equal(get('.card .caution').getAttribute('aria-label'),'Broken application step')
  click('[data-details]')
  assert.doesNotMatch(get('#body dl').textContent,/Team size/)
  assert.match(get('#body dl').textContent,/Hosted onPortal/)
  assert.ok(get('.link-check a svg'))
  assert.match(get('#body').textContent,/Sign-in required/)
  assert.equal(get('.link-check.limited a').hostname,'forms.example.org')
  click('.close')
  click('#filters')
  get('[name=size]').value='3'
  click('#preferences [type=submit]')
  assert.match(get('.card').textContent,/Build India/)
  assert.equal(get('#count').textContent,'1')
  click('[data-details]')
  assert.match(get('#body dl').textContent,/Team of 2–4/)
})
test('the source panel reports its refresh interval and all planned sources with a CSV link',async t=>{
  const {get,click}=await mount(t)
  click('#sources')
  assert.match(get('#body').textContent,/Every 30 minutes/)
  assert.match(get('#body').textContent,new RegExp('36 planned sources · '+(coverage({},[]).length-36)+' extra'))
  assert.match(get('#body').textContent,/3 of 3 registration links/)
  assert.equal(get('.download').pathname,'/api/registration-links.csv')
  assert.equal(get('#body').querySelectorAll('.source-row').length,coverage({},[]).length)
})

test('the hosted snapshot reports an hourly refresh',async t=>{
  const at=Date.now()
  const {get,click}=await mount(t,{},{last:at,next:at+3600_000})
  click('#sources')
  assert.match(get('#body').textContent,/Every hour/)
})

test('dark theme and motion preferences persist and saving animates the bookmark',async t=>{
  const {get,click,window}=await mount(t)
  click('#theme')
  assert.ok(window.document.documentElement.classList.contains('night'))
  assert.equal(window.localStorage.getItem('hackhunt-night'),'true')
  assert.equal(get('#theme').getAttribute('aria-label'),'Use light theme')
  assert.equal(get('[data-motion]').getAttribute('aria-label'),'Pause movement')
  click('.mark')
  assert.equal(get('#savedTotal').textContent,'1')
  assert.ok(get('.mark.spark'))
  click('[data-motion]')
  assert.equal(window.localStorage.getItem('hackhunt-paused'),'true')
  assert.ok(window.document.body.classList.contains('paused'))
  assert.equal(get('[data-motion]').getAttribute('aria-label'),'Play movement')
  click('#saved')
  assert.equal(get('#count').textContent,'1')
  click('#theme')
  assert.equal(window.localStorage.getItem('hackhunt-night'),'false')
})

test('registration status filter isolates broken routes and keeps them non-clickable',async t=>{
  const {get,click}=await mount(t)
  click('#filters')
  get('[name=availability]').value='Broken application step'
  click('#preferences [type=submit]')
  assert.equal(get('#count').textContent,'1')
  assert.equal(get('#heading').textContent,'Check before applying')
  click('[data-details]')
  assert.match(get('#body').textContent,/Page not found/)
  assert.equal(get('a[href="https://bad.example.org/"]'),null)
  assert.match(get('#body .primary').textContent,/View listing/)
})

test('community search, matching event, source-specific empty state and return to listings',async t=>{
  const url='https://www.reddit.com/r/pune/comments/1234/build/'
  const {get,click,window}=await mount(t,{reddit:{rows:[],kind:'Indirect',leads:[{name:'Build India <b>meetup</b>',url,via:'Partner site',match:'Build India'}]}})
  click('[data-channel=social]')
  assert.ok(get('#results').hidden)
  assert.equal(get('#postTotal').textContent,'1')
  assert.equal(get('.dispatch h3').textContent,'Build India <b>meetup</b>')
  assert.equal(get('.outbound').href,url)
  click('[data-open]')
  assert.match(get('#body').textContent,/Build India/)
  click('.close')
  click('[data-board=X]')
  assert.equal(get('.dispatch'),null)
  assert.equal(get('.public-search').querySelectorAll('a').length,3)
  click('[data-board=Reddit]')
  get('#term').value='absent'
  get('#term').dispatchEvent(new window.Event('input'))
  assert.equal(get('.dispatch'),null)
  click('.clear-query')
  assert.ok(get('.dispatch'))
  click('[data-quick=Company]')
  assert.ok(get('#board').hidden)
  assert.ok(!get('#results').hidden)
})
test('noticeboard excludes directory indexes and links government events to their evidence',async t=>{
  const {get,click,window}=await mount(t,{
    states:{rows:[],kind:'Directory',leads:[{name:'State index',url:'https://example.org/state'}]},
    iitmadras:{rows:[],kind:'Monitor',leads:[{name:'IIT hackathon',url:'https://example.org/call'}]}
  })
  click('[data-channel=notices]')
  assert.equal(get('#noticeTotal').textContent,'2')
  const agency=get('[data-agency=states]')
  assert.equal(get('.agency a').hasAttribute('href'),false)
  agency.selectedIndex=1
  agency.dispatchEvent(new window.Event('change',{bubbles:true}))
  assert.equal(get('.agency a').href,'https://example.org/state')
  click('[data-board=Campus]')
  assert.equal(get('.dispatch a').href,'https://example.org/call')
  click('[data-board=Government]')
  click('#board [data-event=two] [data-details]')
  assert.match(get('#body').textContent,/State challenge/)
  click('.close')
  click('#saved')
  assert.ok(get('#board').hidden)
})

test('search and listings are usable immediately on the home page',async t=>{
  const {get,window}=await mount(t)
  assert.equal(get('#enter'),null)
  const search=get('#term')
  assert.equal(search.closest('[inert],[hidden]'),null)
  search.focus()
  assert.equal(window.document.activeElement,search)
  search.value='State challenge'
  search.dispatchEvent(new window.Event('input'))
  assert.match(get('.card').textContent,/State challenge/)
  assert.equal(get('#grid').querySelectorAll('.card').length,1)
})

test('Gujarat deep link includes sponsored future and campus listings and separates closed state calls',async t=>{
  const incoming={...event,category:'College',id:'gujarat',region:'Gujarat',city:'Ahmedabad',governmentRole:'Government-sponsored',
    opens:new Date(now+200000).toISOString(),availability:'Opens later',title:'TechFest',agency:'GUJCOST',venue:'Satellite, Ahmedabad',topics:['Robotics'],stages:['Pitch','Final'],steps:'First register a team.'}
  const archived=[{title:'HackTheHurdle 2026',org:'STBI',region:'Gujarat',deadline:'2026-12-13',url:'https://example.org/closed'}]
  const {get,click,window}=await mount(t,{},{
    events:[incoming,{...event,category:'College',title:'Surat College',region:'Gujarat',city:'Surat'},event],archived
  },'#gujarat')
  assert.equal(get('#heading').textContent,'Gujarat hackathons')
  assert.equal(get('#count').textContent,'2')
  assert.equal(get('#govTotal').textContent,'1')
  assert.ok(get('#past').open)
  assert.match(get('#history').textContent,/HackTheHurdle.*Closed 13 Dec 2026/)
  assert.ok(!get('#history [data-details]'))
  assert.match(get('.card[data-event=gujarat]').textContent,/Opens /)
  click('[data-details="gujarat"]')
  assert.match(get('#body').textContent,/GUJCOST/)
  assert.match(get('#body').textContent,/VenueSatellite, Ahmedabad/)
  assert.match(get('#body').textContent,/Pitch/)
  assert.match(get('#body .primary').textContent,/View listing/)
  click('.close')
  click('[data-quick=Government]')
  assert.equal(window.location.hash,'#government')
  assert.equal(get('#count').textContent,'1')
  click('[data-quick=""]')
  get('#term').value='Satellite'
  get('#term').dispatchEvent(new window.Event('input'))
  assert.equal(get('#grid').querySelectorAll('.card').length,1)
  get('#term').value='Gujarat'
  get('#term').dispatchEvent(new window.Event('input'))
  assert.equal(get('#grid').querySelectorAll('.card').length,2)
  get('#term').value='hack the hurdle'
  get('#term').dispatchEvent(new window.Event('input'))
  assert.ok(get('#past').open)
})

test('events at public institutes have a distinct collection and do not inflate government counts',async t=>{
  const {get,click}=await mount(t,{},{
    events:[{...event,org:'IIT Kharagpur',category:'College'},{...event,id:'two',category:'Government',org:'MyGov'}]
  })
  click('[data-quick=Government]')
  assert.equal(get('#govTotal').textContent,'1')
  assert.equal(get('.card').dataset.event,'two')
  click('[data-sector=campus]')
  assert.equal(get('.card').dataset.event,'one')
  click('[data-sector=lead]')
  assert.equal(get('.card').dataset.event,'two')
})

test('cards show the organizer’s poster, open it full size and plain cards without one',async t=>{
  const poster={src:'/posters/aaaaaaaaaaaaaaaaaaaa.webp',full:'/posters/aaaaaaaaaaaaaaaaaaaa-full.webp',w:1400,h:800,tone:'#112233'}
  const {get,click,window}=await mount(t,{},{events:[{...event,region:'Maharashtra',poster},{...event,id:'two',title:'<b>Plain</b> Hack',region:'Kerala',city:'Kochi'},
    {...event,id:'tall',title:'Tall Hack',poster:{...poster,w:700,h:1000}}]})
  const image=get('.card[data-event=one] img')
  assert.equal(new URL(image.src).pathname,poster.src)
  assert.equal(image.getAttribute('width'),'1400')
  assert.ok(get('.card[data-event=one] .poster.fill'))
  assert.ok(get('.card[data-event=tall] .back'))
  assert.equal(get('.card[data-event=two] img'),null)
  assert.equal(get('.card[data-event=two] .poster'),null)
  assert.equal(get('.card[data-event=two] h3').textContent,'<b>Plain</b> Hack')
  assert.match(get('.card.plain[data-event=two]').textContent,/India Builders.*Team of 2–4.*Portal/)
  image.dispatchEvent(new window.Event('error'))
  assert.equal(get('.card[data-event=one] img'),null)
  assert.ok(get('.card.plain[data-event=one]'))
  click('.card [data-details=one]')
  click('[data-zoom]')
  assert.ok(get('#viewer').open)
  assert.equal(new URL(get('#viewed').src).pathname,poster.full)
  get('#viewer').click()
  assert.ok(!get('#viewer').open)
  click('.close')
  click('.card [data-details=two]')
  assert.equal(get('#body img'),null)
})

test('spotlight ranks real posters by prize, skips unbacked crore claims and advances',async t=>{
  const poster={src:'/posters/a.webp',full:'/posters/a-full.webp',w:1600,h:900,tone:'#112233'}
  const list=[['small','₹1L'],['big','₹6 lakh'],['claim','₹10.0Cr'],['none','₹9L']].map(([id,prize])=>({...event,id,title:id,prize,category:'Other',poster:id==='none'?undefined:poster}))
  const {get,click,window}=await mount(t,{},{events:list})
  assert.ok(!get('#spotlight').hidden)
  assert.equal(window.document.querySelectorAll('[data-slide]').length,2)
  assert.equal(get('.slide').dataset.event,'big')
  click('[data-slide="1"]')
  assert.equal(get('.slide:last-child').dataset.event,'small')
  assert.equal(get('[data-slide="1"]').getAttribute('aria-current'),'true')
  const done=Object.assign(new window.Event('animationend',{bubbles:true}),{animationName:'fill'})
  get('[data-slide="1"] i').dispatchEvent(done)
  assert.equal(get('.slide:last-child').dataset.event,'big')
  get('#term').value='small'
  get('#term').dispatchEvent(new window.Event('input'))
  assert.ok(get('#spotlight').hidden)
})

test('side panel and closing dates filter the cards',async t=>{
  const later=new Date(now+3*86400000).toISOString()
  const {get,click,window}=await mount(t,{},{events:[{...event,region:'Maharashtra'},{...event,id:'two',title:'Kochi Build',region:'Kerala',city:'Kochi',deadline:later},
    {...event,id:'three',title:'Web Build',mode:'Online',city:'',deadline:later},{...event,id:'far',title:'Far Build',deadline:new Date(now+30*86400000).toISOString()}]})
  const titles=()=>[...window.document.querySelectorAll('#grid h3')].map(h=>h.textContent)
  assert.equal(get('[data-total=""]').textContent,'4')
  assert.equal(get('[data-total=Week]').textContent,'3')
  click('.side [data-quick=Week]')
  assert.equal(titles().length,3)
  assert.equal(get('#heading').textContent,'Closing this week')
  click('.side [data-quick=""]')
  assert.deepEqual([...window.document.querySelectorAll('[data-region]')].map(b=>b.textContent),['Kerala 1','Maharashtra 1'])
  click('[data-region=Kerala]')
  assert.deepEqual(titles(),['Kochi Build'])
  assert.equal(get('#heading').textContent,'Hackathons in Kerala')
  click('[data-region=Kerala]')
  assert.equal(titles().length,4)
  const key=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(new Date(later))
  assert.match(get('[data-day="'+key+'"]').getAttribute('aria-label'),/2 closing/)
  click('[data-day="'+key+'"]')
  assert.equal(titles().length,2)
  assert.match(get('#active').textContent,/Last date/)
  click('[data-remove=on]')
  assert.equal(titles().length,4)
})

test('the side panel opens as a drawer and closes with Escape or a choice',async t=>{
  const {get,click,window}=await mount(t)
  const open=()=>window.document.body.classList.contains('menu-open')
  click('#menu')
  assert.ok(open())
  assert.equal(get('#menu').getAttribute('aria-expanded'),'true')
  window.document.dispatchEvent(Object.assign(new window.Event('keydown'),{key:'Escape'}))
  assert.ok(!open())
  click('#menu')
  click('.side [data-quick=Online]')
  assert.ok(!open())
  assert.equal(get('#menu').getAttribute('aria-expanded'),'false')
})

test('solo and team lists read published sizes and leave unknown sizes out',async t=>{
  const list=['Solo','1–4','2–5','2+','Up to 3','4–1','See listing',''].map((team,i)=>({...event,id:'e'+i,title:'Size '+(team||'none'),team}))
  const {get,click,window}=await mount(t,{},{events:list})
  const titles=()=>[...window.document.querySelectorAll('#grid h3')].map(h=>h.textContent.slice(5)).sort()
  assert.equal(get('[data-total=Solo]').textContent,'4')
  assert.equal(get('[data-total=Team]').textContent,'5')
  click('.side [data-quick=Solo]')
  assert.equal(get('#heading').textContent,'Solo hackathons')
  assert.deepEqual(titles(),['Solo','1–4','Up to 3','4–1'].sort())
  click('.side [data-quick=Team]')
  assert.deepEqual(titles(),['1–4','2–5','2+','Up to 3','4–1'].sort())
  click('#filters')
  get('[name=size]').value='6'
  click('#preferences [type=submit]')
  assert.deepEqual(titles(),['2+'])
})
