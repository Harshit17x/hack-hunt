import {audit,readLinks,destinations} from './links.js'
import {readCache,results} from './scraper.js'
const {events}=results(await readCache())
const previous=await readLinks()
for(const host of process.argv.slice(2)){
  for(const url of Object.keys(previous))if(new URL(url).hostname===host)previous[url].checked=0
}
const checks=await audit(events,previous,{force:process.argv.includes('--force'),onProgress:(n,t)=>{if(n%10===0||n===t)console.log(n+'/'+t)}})
const all=destinations(events).map(u=>checks[u])
console.log(Object.fromEntries(Object.entries(Object.groupBy(all,a=>a.state)).map(([k,items])=>[k,items.length])))
