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

const networks={
  linkedin:{name:'LinkedIn',site:'linkedin.com/posts',pattern:/^https:\/\/(?:www\.|in\.)?linkedin\.com\/(?:posts|events|feed\/update)\/[\w%:.-]+\/?$/i},
  reddit:{name:'Reddit',site:'reddit.com/r',pattern:/^https:\/\/(?:www\.)?reddit\.com\/r\/\w+\/comments\/[a-z0-9]+\/?(?:[\w-]+\/?)?$/i},
  x:{name:'X',site:'x.com',pattern:/^https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/\d+\/?$/i}
}
export const socialSources=Object.entries(networks).map(([id,{name,site}])=>({
  id,name,category:'Social',url:'https://www.google.com/search?'+new URLSearchParams({q:'site:'+site+' hackathon India register',tbs:'qdr:m'})
}))
const themed=/hackathon|buildathon|hackfest|makeathon|hackwithinfy|hackthehurdle/i
const india=/\b(india|indian|bharat|pune|nagpur|delhi|bengaluru|bangalore|kochi|chennai|hyderabad|kerala|noida|gurugram|goa|mumbai|kolkata|jaipur|gujarat|assam|odisha|ahmedabad|bhopal|guwahati|lakshadweep|lucknow|bhubaneswar|maharashtra|telangana|punjab|chandigarh|rajasthan|tamil nadu|karnataka|bihar|kharagpur|iit|nit)\b/i
const relevant=value=>themed.test(value)&&india.test(value.replaceAll('_',' '))&&!/registration(?:s)? (?:are |is )?(?:now )?closed|winners announced|hackathon results|worldwide|global hackathon|202[0-5]\b/i.test(value)
const plain=value=>clean(value).replace(/<[^>]*>/g,'').replace(/https?:\/\/\S+/g,'').trim()
const canonical=value=>String(value||'').split(/[?#]/)[0]
function network(url){return Object.keys(networks).find(key=>networks[key].pattern.test(url))}
export function publicMentions(html){
  if(!/(linkedin|reddit|twitter|x)\.com\//i.test(html))return []
  const matches=new Map()
  const $=load(html)
  $('script,style,noscript').remove()
  for(const a of $('a[href]').toArray()){
    const url=canonical(a.attribs.href)
    if(!network(url))continue
    const slug=url.split('/').filter(Boolean).pop().replace(/[_-]/g,' ')
    const label=plain($(a).text())
    const context=plain($(a).parent().text()).slice(0,200)
    if(!relevant(slug+' '+context))continue
    matches.set(url,{url,name:(themed.test(label)?label:themed.test(context)?context:slug).slice(0,130)})
  }
  return [...matches.values()].slice(0,20)
}

async function searchJSON(fetcher,endpoint,headers){
  const response=await fetcher(endpoint,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{...headers,Accept:'application/json'}})
  if(!response.ok)throw Error('Search unavailable')
  return response.json()
}
async function directPosts(id,token,fetcher){
  const headers={Authorization:'Bearer '+token}
  if(id==='reddit'){
    const endpoint=new URL('https://oauth.reddit.com/search')
    endpoint.search=new URLSearchParams({q:'(hackathon OR buildathon) AND (India OR Bengaluru OR Delhi OR Mumbai OR Pune OR Chennai OR Hyderabad)',sort:'new',type:'link',t:'month',limit:'50',raw_json:'1'})
    const data=await searchJSON(fetcher,endpoint,{...headers,'User-Agent':'HackHuntIndia/2.0 (India hackathon search)'})
    return data.data.children.map(({data:p})=>({url:'https://www.reddit.com'+p.permalink,title:p.title,description:p.selftext,posted:p.created_utc*1000}))
  }
  const endpoint=new URL('https://api.x.com/2/tweets/search/recent')
  endpoint.search=new URLSearchParams({query:'(hackathon OR buildathon OR makeathon) (India OR Bengaluru OR Mumbai OR Delhi OR Hyderabad OR Pune OR Chennai) -is:retweet',max_results:'50','tweet.fields':'created_at'})
  const data=await searchJSON(fetcher,endpoint,headers)
  return (data.data||[]).map(p=>({url:'https://x.com/i/status/'+p.id,title:p.text,posted:Date.parse(p.created_at)}))
}

// Public references manually reviewed on 18 December 2026. Expire with the call.
const reviewedPosts=[
  ['2026-12-19','Junction 2027 · Nagpur Metro hackathon announcement','https://www.reddit.com/r/nagpur/comments/1y67hf7/vidarbhas_first_metro_hackathon/','Junction 2027'],
  ['2026-12-19','Junction 2027 · Find teammates in Nagpur','https://www.reddit.com/r/nagpur/comments/1yb01wr/looking_for_teammates_junction_2027_metro/','Junction 2027'],
  ['2026-12-25','MIT India National Level Hackathon · Pune registration announcement','https://www.linkedin.com/posts/mitsde_mit-india-hackathon-registration-open-pune-activity-7486338581708357632-TGCj','MIT India National Level'],
  ['2026-12-31','Goa Buildathon ’27 · South Goa in January','https://www.reddit.com/r/hackathon/comments/1xmxauw/were_bringing_a_hackathon_to_goa/','Goa Buildathon'],
  ['2026-12-31','Goa Buildathon ’27 · Team discussion','https://www.reddit.com/r/hackathon/comments/1xsr3k6/goa_buildathon_27_1617_jan_south_goa_team_of_3/','Goa Buildathon']
]
export async function socialMonitor(snapshots,apiKey,fetcher=fetch,id='linkedin',token='',now=Date.now()){
  const links=new Map(),notes=[]
  const add=(item,via)=>{
    const url=canonical(item.url)
    if(network(url)!==id||links.has(url))return
    const name=plain(item.name||item.title).slice(0,150)
    if(!name||!relevant([name,plain(item.description),url].join(' ')))return
    if(item.posted && now-item.posted>31*86400000)return
    links.set(url,{name,url,via,posted:item.posted})
  }
  for(const item of snapshots.flatMap(s=>s.error?[]:s.mentions||[]))add(item,'Partner site')
  let active=false
  if(token&&id!=='linkedin'){
    try{
      for(const item of await directPosts(id,token,fetcher))add(item,'Official API')
      notes.push('Official API checked')
      active=true
    }catch{notes.push('Official API unavailable')}
  }
  if(apiKey){
    const url=new URL('https://api.search.brave.com/res/v1/web/search')
    url.search=new URLSearchParams({q:'site:'+networks[id].site+' hackathon India register',country:'IN',freshness:'pm',count:'20'})
    try{
      const data=await searchJSON(fetcher,url,{'X-Subscription-Token':apiKey})
      for(const item of data.web?.results||[])add(item,'Search index')
      notes.push('Public search index checked')
      active=true
    }catch{notes.push('Search index unavailable')}
  }
  if(!active)notes.push('Indirect coverage from partner sites and reviewed links')
  return {rows:[],kind:active?'Post search':'Indirect',reason:notes.join(' · '),leads:[...links.values()].slice(0,50)}
}

export async function socialUpdates(snapshots,now,env=process.env,fetcher=fetch){
  const tokens={reddit:env.REDDIT_ACCESS_TOKEN,x:env.X_BEARER_TOKEN}
  return Object.fromEntries(await Promise.all(socialSources.map(async ({id,url})=>{
    const data=await socialMonitor(snapshots,env.BRAVE_SEARCH_API_KEY,fetcher,id,tokens[id],now)
    const links=new Map(data.leads.map(item=>[item.url,item]))
    for(const [end,name,href,match] of reviewedPosts){
      const expires=Date.parse(end+'T23:59:59+05:30')
      if(network(href)===id&&expires>now&&now>=Date.parse('2026-12-18T00:00:00+05:30')&&!links.has(href))
        links.set(href,{name,url:href,via:'Reviewed',expires,match})
    }
    return [id,{...data,url,checked:now,success:now,leads:[...links.values()]}]
  })))
}
