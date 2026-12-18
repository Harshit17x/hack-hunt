"""Bounded, read-only discovery of Indian hackathons. JSON on stdout, no account cookies."""
import hashlib
import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit

import scrapy
from scrapy.crawler import CrawlerProcess

IST = timezone(timedelta(hours=5, minutes=30))
SITES = {entry['id']: entry for entry in json.loads(Path(__file__).with_name('scrapy-sources.json').read_text())}
BUILD = re.compile(r'hackathon|hack[- ]?(?:fest|sprint|day|india)|buildathon|makeathon|hack[- ]?the[- ]|\bhack(?!ers?\b|ing\b)[a-z]\w+|हैकाथॉन|हैकाथन', re.I)
SKIP = re.compile(r'\b(quiz|ideathon|olympiad|ctf|capture the flag|winners?|finalists?|concluded|pitch competition|award ceremony|results?|202[0-5])\b', re.I)
INDIA = re.compile(r'\b(India|Indian Institute|Bharat|Delhi|Noida|Gurugram|Gurgaon|Pune|Mumbai|Bengaluru|Bangalore|Chennai|Kolkata|Kharagpur|Coimbatore|Goa|Jaipur|Hyderabad|Telangana|Bihar|Assam|Guwahati|Haryana|Patiala|Rajpura|Lucknow|Kerala|Madras|Roorkee|Vellore|Tamil Nadu|Karnataka|Uttar Pradesh|Maharashtra|Gujarat|Chandigarh|Ahmedabad|Nagpur|Mysuru|Kochi|Odisha|Bhubaneswar|Sikkim|Jharkhand|Calicut)\b', re.I)
FOREIGN = re.compile(r'\b(global|worldwide|international|Bangladesh|Pakistan|Sri Lanka|Nepal|Vietnam|USA|UK|Germany|Singapore|Canada|California)\b', re.I)
DATE = r'(?:\d{1,2} [A-Za-z]{3,9} 20\d\d|[A-Za-z]{3,9} \d{1,2}, 20\d\d)'
CUTOFF = re.compile(r'(?:registrations? (?:closes?|deadline|ends?)|register by|apply by|last date (?:to register|for registration))\s*[:–-]?\s*('+DATE+r')', re.I)
SOCIAL = re.compile(r'https://(?:(?:www\.|in\.)?linkedin\.com/(?:posts|events|feed/update)/|(?:www\.)?reddit\.com/r/[\w]+/comments/|(?:www\.)?(?:twitter|x)\.com/[\w]+/status/)[^?\s"<>#]+', re.I)
LIMITS = {'techsnap': 32, 'internshala': 12, 'devsafar': 15, 'contesthunt': 10, 'ea': 10, 'hackindia': 10}


def clean(value):
    return ' '.join((value or '').split())


def text(node):
    return clean(' '.join(node.xpath('.//text()[not(ancestor::script or ancestor::style or ancestor::noscript)]').getall()))


def url_for(base, link):
    if not link or link.startswith(('#', '?')):
        return ''
    try:
        u = urlsplit(urljoin(base, link))
        if u.scheme == 'https' and u.hostname and '.' in u.hostname and not u.username and not u.password and not u.port:
            return urlunsplit((u.scheme, u.netloc, u.path or '/', u.query, ''))
    except ValueError:
        pass
    return ''


def parse_day(value, time=None):
    for fmt in ('%d %B %Y', '%d %b %Y', '%b %d, %Y', '%B %d, %Y'):
        try:
            stamp = datetime.strptime(value + ' ' + (time or '11:59 PM'), fmt + ' %I:%M %p')
            return stamp.replace(tzinfo=IST, second=0 if time else 59)
        except ValueError:
            continue


def cutoff(body):
    match = CUTOFF.search(body)
    return parse_day(match[1]) if match else None


def platform(url):
    host = urlsplit(url).hostname
    for domain, name in [('devfolio.co','Devfolio'),('unstop.com','Unstop'),('hackindia.org','HackIndia'),
                         ('internshala.com','Internshala'),('devpost.com','Devpost'),('hack2skill.com','Hack2skill'),
                         ('techgig.com','TechGig'),('forms.gle','Google Forms'),('docs.google.com','Google Forms')]:
        if host == domain or host.endswith('.'+domain):
            return name
    return host.removeprefix('www.')


def listing(source, url, title, org, mode, city, body, *, deadline=None, until=None, team='', exact=False, **extra):
    link = url_for(source, url)
    if not link or not title or SKIP.search(title) or not (deadline or until):
        return
    if SOCIAL.match(link) or re.search(r'\.(?:pdf|zip)$',urlsplit(link).path,re.I):
        return
    if urlsplit(link).hostname=='hack2skill.com' and urlsplit(link).path.startswith('/hackathon/'):
        return  # legacy route has no verified application
    if not team:
        sizes = re.search(r'(?:team size|teams of|team must consist of)\s*[:–-]?\s*(\d{1,2}(?:\s*(?:–|-|to)\s*\d{1,2})?)\b',body,re.I)
        team = sizes[1] if sizes else ''
    result = dict(id='in-'+hashlib.sha256(link.encode()).hexdigest()[:18],url=link,source=source,
                  title=title[:155],org=org[:130] or platform(link),platform=platform(link),city=city,mode=mode,
                  team=team,category='College' if re.search('institute|college|university|iit |nit ',org,re.I) else 'Other')
    result.update(extra)
    result['deadline' if deadline else 'until']=(deadline or until).astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    result['dateOnly']=not exact
    return result


def techsnap(page, body):
    for raw in page.css('script[type="application/ld+json"]::text').getall():
        try:
            data=json.loads(raw)
        except ValueError:
            continue
        if not isinstance(data,dict):
            continue
        for item in data.get('@graph',[data]):
            if item.get('@type') not in ('Event','EducationEvent','Hackathon'):
                continue
            offer,place=item.get('offers') or {},item.get('location') or {}
            if not isinstance(offer,dict) or not isinstance(place,dict) or not offer.get('url'):
                continue
            title=item.get('name','')
            if not BUILD.search(title) or 'SoldOut' in str(offer.get('availability')) or 'Cancelled' in str(item.get('eventStatus')):
                continue
            org=(item.get('organizer') or {}).get('name','')
            address=place.get('address') or {}
            remote=place.get('@type')=='VirtualLocation'
            if remote:
                if not INDIA.search(title+' '+org) or FOREIGN.search(title):
                    continue
            elif not isinstance(address,dict) or address.get('addressCountry') not in ('IN','India'):
                continue
            close=re.search(r'Registration Opens .{0,55}?closes ('+DATE+r'), (\d{1,2}:\d\d [ap]m) \(IST\)',body,re.I)
            if not close:
                continue
            city='' if remote else address.get('addressLocality') or place.get('name','').split(',')[0]
            return listing(page.url,offer['url'],title,org,'Online' if remote else 'In-person',city,body,
                           deadline=parse_day(close[1],close[2]),exact=True,fee='Free' if item.get('isAccessibleForFree') is True else '')


def extract_detail(key,page,title,summary):
    body=text(page.css('body'))
    if key=='techsnap':
        return techsnap(page,body)
    if key=='internshala':
        if not page.css('#participate-register-btn') or not INDIA.search(body[:1600]) or FOREIGN.search(summary):
            return
        org=clean(page.css('h1 + span::text').get()) or clean(summary.split('📅')[0].split(title)[-1])
        loc=re.search(r'📍\s*([^|🏷]+)',summary)
        mode='Hybrid' if 'Hybrid' in summary else 'Online' if 'Online' in summary else 'In-person'
        if mode=='Online' and not INDIA.search(title+' '+org):
            return
        return listing(page.url,page.url,title,org,mode,clean(loc[1].split(',')[-1]) if loc else '',body,
                       deadline=cutoff(body.split('Related')[0]),fee='Free' if 'Free' in summary else 'Paid entry' if 'Paid' in summary else '')
    if key=='devsafar':
        short=body.split('Similar hackathons')[0]
        link=page.xpath('//a[contains(normalize-space(.),"Register on the official page")]/@href').get()
        location=re.search(r'Format (In-person|Hybrid|Online) · (.+?) (?:Prize|Entry|Registration|Topic) ',short)
        if not link or not location or not INDIA.search(location[2]) or FOREIGN.search(location[2]):
            return
        org=re.search(r'Organised by (.+?) (?:Live now|Upcoming|Ended)',short)
        return listing(page.url,link,title,org[1] if org else 'Listed on DevSafar',location[1],location[2].split(',')[0],
                       short,deadline=cutoff(short))
    if key=='contesthunt':
        city=re.search(r' Location (.+?) Times are',body)
        link=page.css('a[href*=".devfolio.co/"]::attr(href)').get()
        start=re.search(r'Starts \w+, ('+DATE+')',body)
        if city and link and start and 'India' in city[1] and 'Mode In person' in body:
            return listing(page.url,link,title,'Listed on ContestHunt','In-person',city[1].split(',')[-3].strip()
                           if len(city[1].split(','))>=3 else '',body,until=parse_day(start[1]))
    if key=='ea':
        link=page.xpath('//a[normalize-space(.)="Register Now"]/@href').get()
        if link and INDIA.search(body[125:1400]) and not FOREIGN.search(title) and 'pre-registration' not in body.lower():
            return listing(page.url,link,title,'Listed on EventNews','Check rules','',body,deadline=cutoff(body[:2400]))
    if key=='hackindia':
        if 'Registration open' not in body[:1200] or not re.search(r'Register now',body[:1500],re.I):
            return
        if FOREIGN.search(title) or not INDIA.search(title+' '+body[500:1750]) and not re.search(r'Chaitanya Bharathi|Mailam Engineering College',summary):
            return
        end=re.search(r'Registration open · closes ('+DATE+r')',summary)
        start=re.search(r'(?:When |Hacking starts )([A-Za-z]+ \d{1,2})[^0-9]{0,4}(?:[A-Za-z]+ )?\d{0,2}, (20\d\d)',summary+' '+body[:1100])
        mode='Online' if 'Format Online' in body or 'Virtual' in summary else 'In-person' if 'Format In person' in body else 'Check rules'
        return listing(page.url,page.url,title,'HackIndia',mode,'',body[:1500],fee='Free' if 'Entry fee Free' in body else '',
                       deadline=parse_day(end[1]) if end else None,until=parse_day(start[1]+', '+start[2]) if start else None)


def candidates(key,response,now):
    seen=set()
    for a in response.css('a[href]'):
        url=url_for(response.url,a.attrib['href'])
        if not url or url in seen or urlsplit(url).netloc!=urlsplit(response.url).netloc:
            continue
        path=urlsplit(url).path
        title=text(a)
        if not title or SKIP.search(title):
            continue
        summary=text(a.xpath('..')) if key=='techsnap' and a.xpath('parent::li|parent::div[not(a[3])]') else title
        if key=='techsnap':
            if not re.fullmatch(r'/hackathons/[\w-]+-[0-9a-f]{8}',path) or not BUILD.search(title):
                continue
            date=re.search(r'\b'+DATE+r'\b',summary)
            if not date or (parse_day(date[0]) or now)<now or ', online' in summary.lower() and not INDIA.search(summary):
                continue
            title=title.split(' — ')[0].split(date[0])[0].strip()
        elif key=='internshala':
            if not a.xpath('parent::h2') or not BUILD.search(title):
                continue
            summary=text(a.xpath('ancestor::div[starts-with(@id,"post-")][1]'))
        elif key=='devsafar':
            if not re.fullmatch(r'/hackathon/[a-f0-9-]{36}',path) or not BUILD.search(title):
                continue
            summary=text(a.xpath('../..'))
            if 'Registration closes' not in summary:
                continue
        elif key=='contesthunt':
            if not path.startswith('/hackathons/devfolio/') or 'In person' not in title or 'Starts' not in title:
                continue
            title=title.split('Starts')[0].strip()
        elif key=='ea':
            if not path.startswith('/events/') or not BUILD.search(title):
                continue
        elif key=='hackindia':
            if not re.fullmatch(r'/20\d\d/[\w-]+',path) or not a.xpath('parent::h2|parent::h3|parent::h1'):
                continue
            summary=text(a.xpath('../..'))
            if 'Registration open' not in summary:
                continue
        seen.add(url)
        yield url,title[:160],summary[:650]
        if len(seen)>=LIMITS[key]:
            return



def official(key,page,now):
    """Collect dated calls and links to announcements, never turn awards into open applications."""
    source=SITES[key]
    body=text(page.css('body'))
    records,leads=[],{}
    if key=='ssip':
        for tr in page.css('tr'):
            name=clean(tr.css('a').xpath('string()').get())
            if not name or re.search('completed|closed|past|cancelled',text(tr),re.I):
                continue
            dest=url_for(page.url,tr.css('a::attr(href)').get())
            # SSIP keeps "Launched" on the page even after the dated challenge has ended.
            if dest and not name.startswith('Seva First Innovation Challenge 2026'):
                leads[dest]=name+' · SSIP Gujarat'
        return [],[dict(name=n,url=u) for u,n in leads.items()]
    if key=='dotsurat':
        if 'DotSlash 10.0' in body and '20 – 21 February 2027' in body and now<parse_day('20 Feb 2027'):
            return [],[dict(name='DotSlash 10.0 · SVNIT Surat, Gujarat · 20–21 Feb 2027 · Check registration dates',url=page.url)]
        return [],[]
    if key=='lokguj':
        close=cutoff(body)
        opens=re.search(r'Registration Starts:\s*('+DATE+')',body)
        if ('Lokmanya TechFest 2027' in body and 'GUJCOST' in body and 'Ahmedabad, Gujarat' in body and
                opens and close and close>now and 'Registration Closed' not in body):
            # The institute publishes the team range and the registration window.
            row=listing(page.url,'https://www.lokmanya.ac.in/techfest','Lokmanya TechFest 2027',
                        'Lokmanya Institute of Management and Computer Application','In-person','Ahmedabad',body,
                        deadline=close,team='2–4',category='College',governmentRole='Government-sponsored',
                        agency='GUJCOST · Gujarat Department of Science & Technology',
                        opens=parse_day(opens[1]).replace(hour=0,minute=0,second=0).isoformat(),
                        fee='Free',prize='₹40,000+ pool',eventDates='1 February 2027',
                        venue='Lokmanya Institute, Satellite, Ahmedabad, Gujarat. Finalists receive the hall details.',
                        eligibility='Students in technology courses at Gujarat colleges, including BCA, MCA, BE, B.Tech, CS and IT. Ask the institute about other courses.',
                        brief='A 24-hour build for student teams. Topics include healthcare, smart cities, AI and financial technology.',
                        steps='The team leader registers the whole team. Submit a prototype, documentation and a demo video online. The institute plans to invite 25 teams to the campus final.',
                        dates=[dict(name='Online challenge',date='15–22 Jan 2027'),
                               dict(name='Evaluation',date='23–25 Jan 2027'),
                               dict(name='Campus final',date='1 Feb 2027')],
                        platform='Lokmanya Institute')
            return [row],[]
        return [],[]
    if key=='tncop':
        close=re.search(r'Submit your abstract by ('+DATE+')',body)
        if ('TN Police Hackathon 2026' in body and 'Cyber Crime Wing' in body and close and
                parse_day(close[1])>now and 'Applications open' in body):
            # The registration link in the Cyber Crime Wing announcement resolves to this Google Form.
            row=listing(page.url,'https://docs.google.com/forms/d/1VM1HDC6RGoH0VA2Ni7fjnUC3cDH1Rj4NCbxnHjbQ-rQ/viewform',
                        'TN Police Hackathon 2026','Tamil Nadu Police · Cyber Crime Wing','In-person','Chennai',body,
                        category='Government',deadline=parse_day(close[1]),fee='Free',prize='₹1 lakh first prize',
                        eventDates='29 January 2027 · Venue to be confirmed',
                        eligibility='Students, innovators and technology enthusiasts. Check the form for team rules.',
                        brief='Choose a challenge in cybercrime investigation, digital intelligence or fraud prevention.',
                        steps='Sign in to Google and submit your abstract by the deadline. Check the event notice for the final venue.',
                        official='https://drive.google.com/drive/folders/1Cn_WnMkIEnHpegf3_R2QILqcmnFEIJ88')
            return [row],[]
        return [],[]
    if key=='govchallenge':
        # MyGov mixes archived submissions and open calls in the same result list.
        for card in page.css('.challenge_item'):
            name=text(card.css('.chl-title'))
            label=text(card)
            if not BUILD.search(name) or SKIP.search(name) or FOREIGN.search(name):
                continue
            if re.search(r'closed|ended|results|concluded|winner',label,re.I):
                continue
            dates=re.findall(r'\b(\d\d)/(\d\d)/(20\d\d)\b',label)
            if dates:
                try:
                    day,month,year=map(int,dates[-1])
                    if datetime(year,month,day,23,59,59,tzinfo=IST)<now:
                        continue
                except ValueError:
                    continue
            for link in card.css('a[href]::attr(href)').getall():
                url=url_for(page.url,link)
                if url and urlsplit(url).hostname=='innovateindia.mygov.in':
                    leads[url]=name[:155]
                    break
        return [],[dict(name=name,url=url) for url,name in leads.items()]
    if key=='junction':
        route=page.css('a[href="https://polyground.app/events/junction2027"]::attr(href)').get()
        end=re.search(r'19 Dec 2026 Registrations on Polyground',body)
        if route and end and 'Nagpur' in body and 'Metro Hackathon' in body and now<parse_day('19 Dec 2026','3:30 PM'):
            row=listing(page.url,route,'Junction 2027 · Vidarbha Metro Hackathon','AID Nagpur','Hybrid','Nagpur',body,
                        deadline=parse_day('19 Dec 2026','3:30 PM'),exact=True,platform='Polyground',team='2–4',
                        eligibility='Students, recent graduates and early-stage startups. Each team member must register.',
                        note='Online first round, followed by a Nagpur Metro build and an in-person final. Check the first-round submission time on Polyground.')
            return [row],[]
        return [],[]
    if key=='mlhevents':
        for a in page.css('a[itemtype$="/Event"]'):
            if a.css('[itemprop="addressCountry"]::attr(content)').get()!='IN':
                continue
            url=url_for(page.url,a.css('[itemprop="url"]::attr(content)').get())
            date=a.css('[itemprop="startDate"]::attr(content)').get()
            parts=[clean(v) for v in a.xpath('.//text()').getall() if clean(v)]
            if url and date and len(parts)>4 and datetime.fromisoformat(date)>now:
                leads[url]=parts[2]+' · '+parts[0]+' · '+parts[3]
        return [],[dict(name=name,url=link) for link,name in leads.items()]
    if key=='nit' and 'Team Registration Closed' in body:
        return [],[]
    if key=='nit' and 'student hackathon' in body.lower() and 'JAN 9-10' in body and now<parse_day('9 Jan 2027'):
        flyer=url_for(page.url,page.css('a[href$="hackflyer2027.pdf"]::attr(href)').get())
        if flyer:
            leads[flyer]='RCAI 2027 · Student AI hackathon at NIT Calicut · 9–10 Jan'
    if key=='uprite' and (cutoff(body) or now)<now:
        return [],[]
    if key=='iitmadras':
        title='Road Safety Hackathon 2027'
        closes=re.search(r'Submission deadline ('+DATE+r')',body)
        if closes and 'Register now' in body and title in body and parse_day(closes[1])>now:
            leads[page.url]=title+' · submission by '+closes[1]
    for a in page.css('a[href]'):
        url=url_for(page.url,a.attrib['href'])
        if not url or url in leads or SOCIAL.match(url) or url==page.url:
            continue
        name=text(a)
        summary=text(a.xpath('ancestor::tr[1]')) or text(a.xpath('..'))
        if len(summary)>390 or a.xpath('../a[2]'):
            summary=name
        if re.search(r'submit (your|a[n]?) hackathon|past events',name,re.I):
            continue
        if key=='upmission':
            posted=re.search(DATE,summary)
            if not posted or (parse_day(posted[0]) or now)<now-timedelta(days=7):
                continue
        if key=='nsmhub' and not re.search(r'\b20\d\d\b',name):
            continue
        if not name or len(name)>190 or SKIP.search(summary) or not BUILD.search(name+' '+summary):
            continue
        if key=='biharcyber' and re.search('closed|results|finalist|winner|archived|past events',body,re.I):
            continue
        if re.search(r'closed|winners|concluded|grand finale|register / login|past hackathon',summary,re.I):
            continue
        if key=='upmission':
            name=re.split(r'\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),',re.sub(r'^\d+\s+','',summary))[0]
        if not BUILD.search(name):
            if not re.search('view|apply|register|notice|details|download',name,re.I):
                continue
            name=summary[:154]
        if not re.search(r'\b(?:20\d\d|register|apply|hackathon|hackfest|buildathon)\b',name,re.I) or len(name)<13:
            continue
        if key in ('hackquest','hackathonindia') and not INDIA.search(summary):
            continue
        end=cutoff(summary)
        if FOREIGN.search(summary) or (end and end<now):
            continue
        if end and 'Government' in source['category'] and re.search('apply|register|applications',summary,re.I):
            row=listing(page.url,url,name,source['name'],'Check rules','',summary,deadline=end,category='Government')
            if row:
                records.append(row)
                continue
        leads[url]=name
    return records, [{'name':name,'url':link} for link,name in list(leads.items())[:10]]


class IndiaSpider(scrapy.Spider):
    name='hackhunt_india'

    def __init__(self,keys,**kwargs):
        super().__init__(**kwargs)
        self.keys=keys
        self.now=datetime.now(IST)
        self.output={}
        self.allowed_domains=list({urlsplit(SITES[key]['url']).hostname for key in keys})

    async def start(self):
        for key in self.keys:
            entry=SITES[key]
            self.output[key]=dict(rows=[],leads=[],mentions=[],kind='Directory' if key in LIMITS else 'Monitor',
                                  url=entry['url'],pages=0,failures=0)
            yield scrapy.Request(entry['url'],callback=self.directory,errback=self.failed,meta={'site':key})

    def failed(self,failure):
        result=self.output[failure.request.meta['site']]
        result['failures']+=1
        if not failure.request.meta.get('detail'):
            code=getattr(getattr(failure.value,'response',None),'status',None)
            result['error']=True
            result['reason']='HTTP '+str(code) if code else 'Source unavailable · '+type(failure.value).__name__

    def observe(self,response):
        key=response.meta['site']
        result=self.output[key]
        if len(text(response.css('body')))<90 or re.search('access denied|verify you are human|captcha|just a moment',text(response.css('title')),re.I):
            raise ValueError('Interactive page or incomplete response')
        result['pages']+=1
        for anchor in response.css('a[href]'):
            match=SOCIAL.match(anchor.attrib['href'])
            if not match:
                continue
            context=text(anchor.xpath('..'))[:200]
            if BUILD.search(context+' '+match[0]) and len(result['mentions'])<20:
                result['mentions'].append(dict(name=context[:140],url=match[0],source=response.url))
        return key,result

    def directory(self,response):
        key,result=self.observe(response)
        if key not in LIMITS:
            rows,leads=official(key,response,self.now)
            result.update(rows=rows,leads=leads)
            if key in ('nit','uprite','biharcyber'):
                body=text(response.css('body'))
                if key=='nit' and 'Team Registration Closed' in body:
                    result['excluded']=[dict(name='RCAI 2027 AI Hackathon',url=response.url,reason='Team registration closed')]
                elif key=='uprite' and (cutoff(body) or self.now)<self.now:
                    result['excluded']=[dict(name='AI Samadhan Hackathon',url=response.url,reason='Application deadline passed')]
                elif key=='biharcyber' and 'See Final Result' in body:
                    result['excluded']=[dict(name='Bihar Cyber Hackathon',url=response.url,reason='Final result published')]
            return
        for url,title,summary in candidates(key,response,self.now):
            yield scrapy.Request(url,callback=self.detail,errback=self.failed,
                                 meta={'site':key,'detail':True},cb_kwargs={'title':title,'summary':summary})

    def detail(self,response,title,summary):
        key,result=self.observe(response)
        row=extract_detail(key,response,title,summary)
        if row and datetime.fromisoformat(row.get('deadline') or row['until'])>self.now:
            result['rows'].append(row)

    def closed(self,reason):
        for key,result in self.output.items():
            result['rows'].sort(key=lambda row: row['url'])
            if result.get('error'):
                continue
            if not result['pages'] or (result['pages']==1 and result['failures']):
                result.update(error=True,reason='No readable directory or event pages')
                continue
            count=result['pages']
            result['reason']=f"Scrapy · {count} {'page' if count==1 else 'pages'} checked"
            if result['failures']:
                result['reason']+=' · '+str(result['failures'])+' inaccessible'
        print(json.dumps(self.output,ensure_ascii=False),flush=True)


def main(keys):
    if not set(keys)<=SITES.keys():
        raise SystemExit('Unknown source')
    process=CrawlerProcess({
        'LOG_LEVEL':'CRITICAL','ROBOTSTXT_OBEY':True,'DOWNLOAD_VERIFY_CERTIFICATES':True,
        'USER_AGENT':'HackHuntIndia/2.0 (public India hackathon discovery)',
        'DOWNLOAD_TIMEOUT':20,'DOWNLOAD_MAXSIZE':6000000,'DOWNLOAD_DELAY':1.2,
        'CONCURRENT_REQUESTS':6,'CONCURRENT_REQUESTS_PER_DOMAIN':1,'COOKIES_ENABLED':False,
        'RETRY_ENABLED':False,'REDIRECT_ENABLED':False,'METAREFRESH_ENABLED':False,'TELNETCONSOLE_ENABLED':False,
    })
    process.crawl(IndiaSpider,keys=keys)
    process.start()


if __name__=='__main__':
    main(sys.argv[1:] or list(SITES))
