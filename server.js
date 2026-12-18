import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {readCache, results, scrape, download} from './scraper.js'
import {unstopDetails} from './collectors.js'

const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.webp':'image/webp','.svg':'image/svg+xml'}
const hour = 3600000

export async function app() {
  let state = await readCache()
  let running
  const details = new Map()
  let nextDetail = 0

  function refresh() {
    running ??= scrape().then(newState => {state=newState}).finally(()=>{running=undefined})
    return running
  }
  function listings() {
    const data = results(state)
    for (const row of data.events) {
      const detail = details.get(row.id)
      if (detail && detail.checked >= Math.max(row.checked,Date.now()-hour)) Object.assign(row,detail.data)
    }
    data.events = data.events.filter(row => !row.closed && (!row.deadline || Date.parse(row.deadline)>Date.now()))
    return {...data,refreshing:!!running}
  }
  async function detail(row) {
    const record = details.get(row.id)
    if (record && record.checked > Math.max(Date.now()-hour,row.checked-1)) return record.data
    if (Date.now() < nextDetail) return {}
    const target = new URL(row.url)
    if (target.origin !== 'https://unstop.com' || !/^\/hackathons\/[\w-]+\/?$/.test(target.pathname)) return {}
    nextDetail = Date.now()+1200
    const data = unstopDetails(await download(target.origin+target.pathname.replace(/\/$/,'')+'/amp'))
    details.set(row.id,{data,checked:Date.now()})
    return data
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
          await refresh()
          return json(listings())
        }
        if (req.method!=='GET') return json({},405)
        if (url.pathname==='/api/events') return json(listings())
        if (url.pathname==='/api/details') {
          const row=listings().events.find(row=>row.id===url.searchParams.get('id'))
          if (!row) return json({},404)
          return json(await detail(row))
        }
        return json({},404)
      }
      if (req.method!=='GET' && req.method!=='HEAD') return json({},405)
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
  return {server,refresh}
}

if (import.meta.main) {
  const {server,refresh}=await app()
  const port = Number(process.env.PORT||4173)
  server.listen(port,'127.0.0.1',()=>{
    console.log('HackHunt running at http://127.0.0.1:'+port)
    const update = () => refresh().catch(error=>console.error(error.message))
    update()
    setInterval(update,hour).unref()
  })
}
