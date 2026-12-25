import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {readCache, results, scrape, sources} from './scraper.js'
import {audit,readLinks,refreshEvery} from './links.js'
import {socialSources} from './monitors.js'
import {panel,report,nextRun} from './panel.js'
import {prune,readPosters,warm} from './posters.js'

const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml'}
export async function app({loadState=readCache,loadChecks=readLinks,update=scrape,check=audit,loadPosters=readPosters,copyPosters=warm}={}) {
  let state = await loadState()
  const checks = await loadChecks()
  const posters = await loadPosters()
  let running, timer, refreshError
  let next = nextRun(state)
  let last = Object.keys(state).length ? next-refreshEvery : 0
  const schedule = () => {
    clearTimeout(timer)
    timer=setTimeout(()=>refresh(true), Math.max(1,next-Date.now()))
    timer.unref()
  }

  function refresh(scheduled=false){
    if(running)return running
    const started=Date.now()
    const due=scheduled||started>=next
    if(due){
      last=started
      next=started+refreshEvery
    }
    running=(async()=>{
      refreshError=''
      if(due||socialSources.some(s=>!state[s.id]?.url)||sources.some(([key,,url])=>!state[key]||state[key].url!==url||state[key].error&&started-state[key].checked>=600000)){
        state=await update(due)
      }
      const {events}=results(state)
      // Posters arrive while links are being checked, because some are only named on the event page.
      let copying=Promise.resolve(),done=0
      const copy=()=>copying=copying.then(()=>copyPosters(panel(state,checks,Date.now(),posters).artwork,posters))
        .catch(e=>console.error('Posters:',e.message))
      copy()
      // New links are checked at once, and the rest when their last check is six hours old.
      await check(events,checks,{onProgress:()=>{if(++done%25===0)copy()}})
      await copy()
      await prune(panel(state,checks,Date.now(),posters).artwork,posters)
    })().catch(e=>{
      console.error('Update failed:',e.message)
      refreshError='Update failed. Showing the last available listings.'
    }).finally(()=>{running=undefined;schedule()})
    return running
  }
  function listings(){
    const {links,artwork,...listing}=panel(state,checks,Date.now(),posters)
    return {...listing,last,next,refreshError,refreshing:!!running}
  }

  const server = createServer(async (req,res)=>{
    const json = (value,code=200) => {
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'})
      res.end(JSON.stringify(value))
    }
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
    try {
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return json({},403)
      const url = new URL(req.url,'http://localhost')
      if (url.pathname.startsWith('/api/')) {
        if (req.headers['sec-fetch-site']==='cross-site') return json({},403)
        if (url.pathname==='/api/refresh') {
          if (req.method!=='POST') return json({},405)
          refresh()
          return json(listings())
        }
        if (req.method!=='GET') return json({},405)
        if (url.pathname==='/api/registration-links.csv'){
          res.writeHead(200,{'Content-Type':'text/csv;charset=utf-8','Content-Disposition':'attachment; filename="hackhunt-registration-links.csv"','Cache-Control':'no-store'})
          return res.end(report(panel(state,checks).links))
        }
        if (url.pathname==='/api/events') {
          if (timer && Date.now()>=next) refresh()
          return json(listings())
        }
        if (url.pathname==='/api/details') {
          const row=listings().events.find(row=>row.id===url.searchParams.get('id'))
          if (!row) return json({},404)
          return json(checks[row.url]?.details || {})
        }
        return json({},404)
      }
      if (req.method!=='GET' && req.method!=='HEAD') return json({},405)
      const art = url.pathname.match(/^\/posters\/([a-f0-9]{20}(?:-full)?\.webp)$/)?.[1]
      if (art) {
        const image = await readFile('.cache/posters/'+art)
        res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'private, max-age=604800, immutable'})
        return res.end(image)
      }
      const file = url.pathname==='/' ? 'index.html' : url.pathname.slice(1)
      const mime = types[extname(file)]
      if (!mime || !/^[\w.-]+$/.test(file)) return json({},404)
      const content = await readFile('dist/'+file)
      res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-cache'})
      res.end(content)
    } catch(error) {
      if (error.code==='ENOENT') return json({},404)
      console.error(error.message)
      json({error:'Could not complete the request.'},502)
    }
  })
  server.on('close',()=>clearTimeout(timer))
  return {server,refresh}
}

if (import.meta.main) {
  const {server,refresh}=await app()
  const port = Number(process.env.PORT||4173)
  server.listen(port,'127.0.0.1',()=>{
    console.log('HackHunt running at http://127.0.0.1:'+port)
    refresh()
  })
}
