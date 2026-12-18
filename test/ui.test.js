import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {build} from 'esbuild'
import {readFile} from 'node:fs/promises'
import {coverage} from '../directory.js'
import {sixHours} from '../links.js'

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
  window.ResizeObserver=class{observe(){}}
  window.HTMLElement.prototype.scrollIntoView=()=>{}
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
  window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new window.Event('close'))}
  window.fetch=async()=>({ok:true,json:async()=>({events,status:coverage(snapshots,[]),last:now,next:now+sixHours,refreshing:false,audit:{total:3,checked:3,counts:{signin:1,action:2}},...overrides})})
  window.eval(bundle.outputFiles[0].text)
  await new Promise(resolve=>setImmediate(resolve))
  const get=selector=>window.document.querySelector(selector)
  return {get,click:selector=>get(selector).click(),window}
}
test('card host and size, company and government filters, alternate sign-in and team ranges',async t=>{
  const {get,click}=await mount(t)
  assert.equal(get('#count').textContent,'1')
  assert.match(get('.pending').textContent,/Check before applying/)
  assert.match(get('.hosting').textContent,/Portal.*Team of 2–4/)
  click('[data-quick="Company"]')
  assert.equal(get('#count').textContent,'1')
  assert.match(get('.card').textContent,/Build India/)
  click('[data-quick="Government"]')
  assert.match(get('.card').textContent,/Team size unlisted/)
  const hostIcon=get('.hosting svg')
  click('[data-details]')
  assert.equal(get('.hosting svg'),hostIcon)
  assert.ok(get('.link-check a svg'))
  assert.match(get('#body').textContent,/Sign-in required/)
  assert.equal(get('.link-check.limited a').hostname,'forms.example.org')
  click('.close')
  click('#filters')
  get('[name=size]').value='3'
  click('#preferences [type=submit]')
  assert.match(get('.card').textContent,/Build India/)
  assert.equal(get('#count').textContent,'1')
})
test('the source panel reports six-hour refresh and all planned sources with a CSV link',async t=>{
  const {get,click}=await mount(t)
  click('#sources')
  assert.match(get('#body').textContent,/Every 6 hours/)
  assert.match(get('#body').textContent,new RegExp('36 planned sources · '+(coverage({},[]).length-36)+' extra'))
  assert.match(get('#body').textContent,/3 of 3 registration links/)
  assert.equal(get('.download').pathname,'/api/registration-links.csv')
  assert.equal(get('#body').querySelectorAll('.source-row').length,coverage({},[]).length)
})

test('theme and motion preferences persist and saving animates the bookmark',async t=>{
  const {get,click,window}=await mount(t)
  click('#theme')
  assert.ok(window.document.documentElement.classList.contains('night'))
  assert.equal(window.localStorage.getItem('hackhunt-night'),'true')
  assert.equal(get('#theme').getAttribute('aria-label'),'Switch to day theme')
  assert.ok(get('#theme svg'))
  assert.ok(get('.gust path'))
  click('.mark')
  assert.equal(get('#savedTotal').textContent,'1')
  assert.ok(get('.mark.spark'))
  click('#motion')
  assert.equal(window.localStorage.getItem('hackhunt-paused'),'true')
  assert.ok(window.document.body.classList.contains('paused'))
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
  click('.related')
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
  assert.match(get('[data-event=gujarat]').textContent,/Opens /)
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
  assert.match(get('.card').textContent,/MyGov/)
  click('[data-sector=campus]')
  assert.match(get('.card').textContent,/IIT Kharagpur/)
  click('[data-sector=lead]')
  assert.match(get('.card').textContent,/MyGov/)
})
