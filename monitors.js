import {load} from 'cheerio'

export const fallbackNames={
  infyUnstop:'HackWithInfy · Unstop', infyTalent:'HackWithInfy · Talentd',
  savliNews:'Gujarat STBI · Just Ahmedabad index',savliReport:'Gujarat STBI · local reporting'
}
const clean=value=>String(value||'').replace(/\s+/g,' ').trim()
export function monitor(id,html,url){
  const leads=[]
  const index=id==='savliNews'
  const $=load(html,{xml:index})
  if(index){
    if(!$('loc').length)throw Error('Missing article index')
    for(const el of $('loc').toArray()){
      const href=clean($(el).text())
      if(!/^https:\/\/www\.justahmedabad\.com\/section\/[a-z-]+\/[\w-]+$/.test(href))continue
      const slug=href.split('/').pop()
      if(!/\b(?:stbi|savli|hack-the-hurdle|hackthehurdle|gujarat-incubator)\b/.test(slug))continue
      leads.push({name:slug.replaceAll('-',' '),url:href})
    }
  }else{
    $('script,style,noscript').remove()
    const text=clean($('body').text())
    if(id==='savliReport'?!/hack the hurdle|savli technology/i.test(text):!/hackwithinfy/i.test(text))throw Error('Missing programme reference')
    // News coverage and predictions must never open an application window.
    const pending=/dates.{0,70}not (?:been )?announced|yet to (?:be )?announce/i.test(text)
    const closed=/closed its extended application|application window (?:has )?closed/i.test(text)
    leads.push({name:fallbackNames[id]+(closed?' · historical closure':pending?' · awaiting dates':' · check notice'),url})
  }
  return {kind:'Monitor',leads:leads.slice(0,12),rows:[]}
}
const announcement=/^https:\/\/(?:[\w-]+\.)?linkedin\.com\/(?:posts|events|feed\/update)\/[^\s"'<>\\?#]+/i
const themed=/hackathon|buildathon|hackfest|hackwithinfy|hackthehurdle/i
export function publicMentions(html){
  if(!html.includes('linkedin.com/'))return []
  const matches=[]
  for(const [url] of html.matchAll(/https:\/\/(?:[\w-]+\.)?linkedin\.com\/(?:posts|events|feed\/update)\/[^\s"'<>\\?#]+/gi)){
    if(!themed.test(url))continue
    matches.push({url,name:url.split('/').filter(Boolean).pop().replace(/[_-]/g,' ').slice(0,105)})
  }
  return matches.slice(0,15)
}
export async function socialMonitor(snapshots,apiKey,fetcher=fetch){
  const links=new Map(snapshots.flatMap(s=>s.mentions||[]).map(x=>[x.url,x]))
  let reason='Checks announcement links on monitored sites. Web search needs a Brave API key.'
  if(apiKey){
    const url=new URL('https://api.search.brave.com/res/v1/web/search')
    url.search=new URLSearchParams({q:'site:linkedin.com/posts hackathon India register',country:'IN',freshness:'pm',count:'20'})
    try{
      const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{'X-Subscription-Token':apiKey,Accept:'application/json'}})
      if(!response.ok)throw Error()
      const data=await response.json()
      for(const item of data.web?.results||[]){
        const text=clean(item.title+' '+item.description).replace(/<[^>]*>/g,'')
        const href=item.url?.match(announcement)?.[0]
        if(!href||!themed.test(text)||!/\bindia\b/i.test(text))continue
        links.set(href,{url:href,name:clean(item.title).replace(/<[^>]*>/g,'').slice(0,130)})
      }
      reason='Public search index and partner announcements. Check registration on the organizer’s website.'
    }catch{reason='Search index unavailable. Checking partner announcements only.'}
  }
  return {rows:[],kind:'Indirect',reason,leads:[...links.values()].slice(0,30)}
}
