import ICAL from 'ical.js'
import { load } from 'cheerio'

export const brabble = 'https://brabble.ai/hackathons'
const clean = value => String(value ?? '').replace(/&#8217;/g,'’').replace(/&amp;/g,'&').replace(/\s+/g, ' ').trim()
const known = value => /^(?:see listing|not disclosed|unknown|tbd|-|n\/a)$/i.test(clean(value)) ? '' : clean(value)
export function safeLink(value) {
  try {
    const u = new URL(value)
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href
  } catch { /* A missing destination cannot be published. */ }
  return ''
}

// Prefer missing a city to publishing an overseas event just because the host is Indian.
const places = /\b(india|andhra pradesh|assam|bihar|karnataka|gujarat|maharashtra|madhya pradesh|tamil nadu|kerala|uttar pradesh|telangana|odisha|west bengal|rajasthan|uttarakhand|jharkhand|goa|chhattisgarh|haryana|punjab, india|himachal pradesh|bengaluru|bangalore|delhi|gurugram|gurgaon|noida|hyderabad|mumbai|bombay|chennai|madras|pune|kanpur|kolkata|calcutta|kharagpur|indore|allahabad|prayagraj|meerut|jaipur|patna|bhubaneswar|mysuru|mysore|lucknow|bhopal|tirupati|surat|vadodara|gandhi ?nagar|ahmedabad|nagpur|guwahati|coimbatore|thrissur|roorkee|jodhpur|varanasi|dehradun|kochi|cochin|vellore|chandigarh|mohali|patiala|rourkela|raurkela|gwalior|thane|kharghar|gorakhpur|bhimavaram|karjat|sangli|sangareddi|sangareddy|thiruvallur|vijayawada|ujjain|visakhapatnam|rajpura|kalyanpur|hamirpur|mathura|bidhannagar|vashi|sanquelim|durgapur|pipri|vidisha|pitampura|ranchi|raipur|siliguri|sikkim|jammu|srinagar|ghaziabad|trivandrum|thiruvananthapuram|kalyani|mangaluru|puducherry|guntur|madurai|warangal|faridabad|rajkot|hubli|tiruchirappalli)\b/i
const campus = /\b(university|colleges?|iit\w*|iiit\w*|nit\w*|institute|school|polytechnic|vidyapeeth|bits pilani|vit|campus|institution|higher education)\b/i
const govt = /\b(government of|govt\.? of|ministry of|department of|isro|meity|mygov|bhashini|municipal corporation|indiaai mission|national informatics centre)\b/i
const reject = /\b(quiz|ideathon|aptitude test|capture the flag|ctf|cryptic hunt|market simulation|coding contest|coding competition|debugging contest|code wars|sql mania|olympiad|webinar|robo race|drone soccer|robowars|treasure hunt|trading competition)\b/i

// A university's own “Department of Computer Science” is not a government department.
export const hostName = org => campus.test(org||'') || /\bacademy\b/i.test(org||'') ? String(org).replace(/\bdepartment of\b/gi, '') : String(org||'')

export function platformListing(raw) {
  const {title, org, platform, mode, city, url} = raw
  if (!title || !org || !platform || !safeLink(url) || !Number.isFinite(Date.parse(raw.deadline))) return
  if (/^this is a new event|\b(dsa war|talent challenge|code kombat|game jam)\b/i.test(title) && !/hackathon/i.test(title)) return
  if (/techkriti/i.test(org) && !/hack|buildathon/i.test(title)) return
  if (reject.test(title) || /\b(pakistan|nepal|bangladesh|usa|canada|sri lanka|singapore|thailand)\b/i.test(city)) return
  const remote = mode === 'Online'
  if (remote) {
    const localCohort = campus.test(org) && (places.test(org) || /\bindian institute of\b/i.test(org))
    if (!places.test(title) && !localCohort && !govt.test(org)) return
    if (/\b(global|worldwide|international)\b/i.test(title) && !/india (track|chapter|edition)/i.test(title)) return
  } else if (!places.test(city)) return
  const category = govt.test(hostName(org)) ? 'Government' : campus.test(org) ? 'College' :
    /\b(ltd|limited|pvt|technologies|inc|solutions|corp|labs|private|consulting|moss)\b/i.test(org) ? 'Company' : 'Other'
  return {
    id: raw.id, title: clean(title), org: clean(org), category, platform, mode,
    city: remote ? '' : clean(city), url: safeLink(url), deadline: new Date(raw.deadline).toISOString(),
    prize: known(raw.prize), team: known(raw.team), fee: known(raw.fee), eligibility: known(raw.eligibility),
    source: brabble, note: remote ? 'India match based on the event name or host institution. Confirm regional eligibility in the rules.' : ''
  }
}

export function calendar(body) {
  const events = new ICAL.Component(ICAL.parse(body)).getAllSubcomponents('vevent')
  if (!events.length) throw Error('Calendar contains no events')
  return events.flatMap(component => {
    const entry = new ICAL.Event(component)
    const [byline, ...lines] = (entry.description || '').split('\n')
    const [org, platform] = byline.split(' · via ')
    if (!lines.some(text => /^Registration closes/i.test(text))) return []
    const prize = lines.find(text => text.startsWith('Prize: '))?.slice(7)
    const city = clean(entry.location)
    const mode = /^online$/i.test(city) ? 'Online' : /hybrid/i.test(city) ? 'Hybrid' : 'In-person'
    const record = platformListing({id: entry.uid.split('@')[0], title: entry.summary.replace(/ closes$/i, ''),
      org, platform, mode, city, prize, deadline: entry.startDate.toJSDate().toISOString(), url: component.getFirstPropertyValue('url')})
    return record ? [record] : []
  })
}

// Read the public card data that Brabble sends alongside its HTML. Never evaluate scripts.
export function cards(html) {
  const $ = load(html)
  let chunks = ''
  for (const script of $('script').toArray()) {
    const text = $(script).text()
    if (!text.startsWith('self.__next_f.push([1,')) continue
    chunks += JSON.parse(text.slice(text.indexOf('(')+1, text.lastIndexOf(')')))[1]
  }
  const entries = [...chunks.matchAll(/"opportunity":(\{.*?\}),"className"/g)]
  if (!entries.length) throw Error('Listing format has changed')
  return entries.flatMap(([, json]) => {
    const row = JSON.parse(json)
    if (row.type !== 'HACKATHON' || row.kind !== 'competition') return []
    const mode = {ONLINE:'Online', OFFLINE:'In-person', HYBRID:'Hybrid'}[row.mode]
    if (!mode) return []
    const event = platformListing({...row, mode, team:row.teamLabel, fee:row.feeLabel,
      eligibility:row.eligibility?.join(', '), prize:row.prizeLabel})
    return event ? [event] : []
  })
}

export function mission(html, source) {
  const $ = load(html)
  const field = name => clean($('div').filter((_, el) => clean($(el).text()) === name).first().next().text())
  const notice = field('Proposal submission deadline')
  const match = notice.match(/^(\d+ \w+ \d{4}) \((\d+:\d+ [AP]M) IST\)/)
  const title = clean($('h1').filter((_,el) => /AI for Science Hackathon/i.test($(el).text())).last().text())
  const url = safeLink($('a').filter((_,el) => /Submit your proposal/i.test($(el).text())).first().attr('href'))
  if (/submissions? (?:are )?closed|registration (?:is )?closed/i.test($('body').text())) return []
  if (!match || !title || !url || !/C-DAC, Pune/.test($('body').text())) throw Error('Check the proposal notice')
  return [{id:'nsm-science-2027', title, org:'National Supercomputing Mission', category:'Government',
    platform:'NSM', mode:'Hybrid', city:'Pune', source, url, prize:field('Total prize money').split(' +')[0],
    deadline:new Date(match[1]+' '+match[2]+' GMT+0530').toISOString(), team:field('Team size'),
    eligibility:clean($('#nsm-eligibility h2').next().text()),
    note:notice+' Online kickoff and in-person final at C-DAC, Pune.', application:'Submit proposal'}]
}

function publicNotice(title, org, platform, url, period, source) {
  const date = period.split(/\s+(?:-|to)\s+/i).at(-1)
  const end = Date.parse(date.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/, '$2/$1/$3')+' 23:59:59 GMT+0530')
  if (!safeLink(url) || !Number.isFinite(end)) return []
  return [{id:safeLink(url), title, org, platform, category:'Government', mode:/online/i.test(title)?'Online':'Check rules',
    city:'', source, url:safeLink(url), until:new Date(end).toISOString(), note:'Official event window: '+period+'. Check registration and selection rules on the programme page.'}]
}

export function govIndia(html, source) {
  const $ = load(html)
  if (!$('.grid_title').length) throw Error('No government notice list found')
  return $('.grid_title').toArray().flatMap(el => {
    const block = $(el).closest('li')
    const title = clean($(el).text())
    if (!/hackathon/i.test(title) || block.find('.closed').length) return []
    return publicNotice(title, 'Open Government Data Platform India', 'Data.gov.in', $(el).attr('href'), clean(block.find('.times').first().text()), source)
  })
}

export function myGov(html, source) {
  const $ = load(html)
  if (!$('.challenge_item').length) throw Error('No MyGov notices found')
  return $('.challenge_item').toArray().flatMap(el => {
    const row = $(el), link = row.find('.chl-title a')
    if (!row.find('.sbm-open').length || !/hackathon/i.test(row.find('.chl_info').text())) return []
    return publicNotice(clean(link.text()), clean(row.find('.byministry').text()).replace(/^By\s*:\s*/i,'') || 'MyGov',
      'MyGov', link.attr('href'), clean(row.find('.subm-last-date').text()), source)
  })
}

export function hackClub(body) {
  return JSON.parse(body).filter(x => x.countryCode === 'IN' && !x.virtual && x.name && safeLink(x.website)).map(x => ({
    id:'hc-'+x.id, title:x.name, org:'Hack Club Hackathons', platform:'Hack Club', category:'Other', mode:x.hybrid?'Hybrid':'In-person',
    city:x.city, url:safeLink(x.website), source:'https://hackathons.hackclub.com/', until:new Date(x.start).toISOString(),
    note:'Event starts '+new Date(x.start).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})+'. Check age limits and registration dates with the organiser.'
  }))
}

export function kerala(body) {
  const payload = JSON.parse(body)
  const items = Array.isArray(payload) ? payload : payload.data
  if (!Array.isArray(items)) throw Error('Unexpected Kerala events response')
  return items.flatMap(item => {
    const url = safeLink(item.link) || safeLink(item.website)
    if (!url || !/hackathon|buildathon|hackfest/i.test(item.name) || reject.test(item.name)) return []
    if (/\b(global|international|worldwide)\b/i.test(item.name)) return []
    const date = clean(item.start_date)
    const start = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(date) ? date+'T00:00:00+05:30' : date)
    if (!Number.isFinite(start)) return []
    return [{id:'ksum-'+url, title:clean(item.name), org:'Kerala Startup Mission', category:'Government',
      platform:'Kerala Startup Mission', mode:/online/i.test(item.name)?'Online':'Check rules', city:'',
      source:'https://startupmission.kerala.gov.in/events', url, until:new Date(start).toISOString(),
      note:'The programme starts on '+date+'. Confirm the registration window and location with the organizer.'}]
  })
}

// Only the first registration block belongs to this opportunity. Further blocks are recommendations.
export function unstopDetails(html) {
  const $ = load(html)
  if (!$('h1').length || !$('.reg_box').length) throw Error('Unrecognised detail page')
  const team = clean($('.reg_box .item').filter((_, el) => /Team Size/i.test($(el).text())).first().find('strong').text())
  const eligibility = $('.eligibility_sect .items > div').toArray().map(el => clean($(el).text())).filter(Boolean).join(', ')
  const detail = clean($('#detail-tab .default-editor').first().text())
  const prize = detail.match(/(?:total )?prize pool\s*:?\s*(₹\s*[\d,.]+(?:\s*(?:lakhs?|crores?|[kl])\b)?)/i)?.[1]
  const official = safeLink($('.desktop_views a').filter((_,a) => /Official website/i.test($(a).text())).first().attr('href'))
  const close = clean($('.dates_box li').filter((_,el) => /Registration Deadline/i.test($(el).text())).first().find('strong').text())
  const match = close.match(/^(\d+ \w+)'(\d\d), (\d+:\d+ [AP]M) IST$/)
  const deadline = match && new Date(match[1]+' 20'+match[2]+' '+match[3]+' GMT+0530').toISOString()
  const closed = /(?:registration|applications?) (?:are |is )?closed/i.test(clean($('.reg_box').first().text()))
  // The event's own banner is the one drawn at 700x400. Smaller ones on the page advertise other events.
  // Unstop draws a plain title card (lambda-pdfs) when the organizer has not uploaded a banner. Keep uploads only.
  const banner=$('[src*="/uploads/images/opportunity/"][src*="d=700x400"]').first().attr('src')
  const poster=safeLink(banner?.split('?')[0])
  const stages=$('.round-info h3').toArray().map(el=>clean($(el).text())).filter(t=>t&&t.length<=90).slice(0,6)
  const dates=$('.dates_box li').toArray().flatMap(el=>{
    const name=clean($(el).find('span').first().text()),date=clean($(el).find('strong').first().text())
    return name && name.length<=100 && !/registration deadline/i.test(name) && /IST$/.test(date)?[{name,date}]:[]
  }).slice(0,6)
  const topics=['Machine Learning','AI','Healthcare','Agriculture','Education','Robotics','Blockchain','Cybersecurity','FinTech','IoT','Sustainability','Web3','Open Innovation'].filter(t=>new RegExp('\\b'+t+'\\b','i').test(detail)).slice(0,5)
  const extras={...(stages.length?{stages}:{}),...(dates.length?{dates}:{}),...(topics.length?{topics}:{})}
  return Object.fromEntries(Object.entries({team,eligibility,prize,official,deadline,closed,poster,...extras}).filter(([,v])=>v))
}
