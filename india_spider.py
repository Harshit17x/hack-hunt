"""Bounded, read-only discovery of Indian hackathons. JSON on stdout, no account cookies."""
import hashlib
import json
import re
import shutil
import sys
import time
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit, urlunsplit

import scrapy
from scrapy.crawler import CrawlerProcess

IST = timezone(timedelta(hours=5, minutes=30))
SITES = {entry['id']: entry for entry in json.loads(Path(__file__).with_name('scrapy-sources.json').read_text())}
BUILD = re.compile(r'hackathon|hack[- ]?(?:fest|sprint|day|india)|buildathon|makeathon|hack[- ]?the[- ]|\bhack(?!ers?\b|ing\b)[a-z]\w+|हैकाथॉन|हैकाथन', re.I)
SKIP = re.compile(r'\b(pre-hackathon|quiz|ideathon|olympiad|ctf|capture the flag|winners?|finalists?|concluded|pitch competition|award ceremony|results?|(?:debugging|mock|coding|aptitude) test|202[0-5])\b', re.I)
INDIA = re.compile(r'\b(India|Indian Institute|Bharat|Delhi|Noida|Gurugram|Gurgaon|Pune|Mumbai|Bengaluru|Bangalore|Chennai|Kolkata|Kharagpur|Coimbatore|Goa|Jaipur|Hyderabad|Telangana|Bihar|Assam|Guwahati|Haryana|Patiala|Rajpura|Lucknow|Kerala|Madras|Roorkee|Vellore|Tamil Nadu|Karnataka|Uttar Pradesh|Maharashtra|Gujarat|Chandigarh|Ahmedabad|Nagpur|Mysuru|Kochi|Odisha|Bhubaneswar|Sikkim|Jharkhand|Calicut)\b', re.I)
FOREIGN = re.compile(r'\b(global|worldwide|international|Bangladesh|Pakistan|Sri Lanka|Nepal|Vietnam|USA|UK|Germany|Singapore|Canada|California)\b', re.I)
DATE = r'(?:\d{1,2} [A-Za-z]{3,9} 20\d\d|[A-Za-z]{3,9} \d{1,2}, 20\d\d)'
CUTOFF = re.compile(r'(?:registrations? (?:closes?|deadline|ends?)|register by|apply by|last date (?:to register|for registration))\s*[:–-]?\s*('+DATE+r')', re.I)
SOCIAL = re.compile(r'https://(?:(?:www\.|in\.)?linkedin\.com/(?:posts|events|feed/update)/|(?:www\.)?reddit\.com/r/[\w]+/comments/|(?:www\.)?(?:twitter|x)\.com/[\w]+/status/)[^?\s"<>#]+', re.I)
LIMITS = {'techsnap': 280, 'internshala': 120, 'internshalagov': 60, 'startupgrants': 60, 'devsafar': 15, 'contesthunt': 10, 'ea': 10, 'hackindia': 10}


# Public bodies that run or back hackathons, named the way listings name them.
PUBLIC = re.compile(r"\b(Department of (?:Science (?:&|and) Technology|Telecommunications|Agriculture|Space|Atomic Energy|Fisheries|Industries|Higher Education|School Education|Health|Drinking Water|Consumer Affairs|Financial Services|Posts|Tourism|Information Technology, Electronics)\b(?:[^.|]{0,40}?Government of [A-Z]\w+)?|Ministry of (?:[A-Z][\w’'-]+|&|and|,)(?: (?:[A-Z][\w’'-]+|&|and|of|,))*|Government of [A-Z]\w+(?: [A-Z]\w+)?|"
                    r"(?:District|City) Administration(?: of [A-Z]\w+)?|District Collector\w*|[A-Z]\w+ (?:Municipal Corporation|Smart City|Metro Rail\w*|Startup Mission)|"
                    r"(?:Pune|Nagpur|Delhi|Mumbai|Chennai|Kochi|Hyderabad|Lucknow|Jaipur) Metro|(?:Tamil Nadu|TN|Kerala|Gujarat|Bihar|Delhi|Rajasthan|Chandigarh|Punjab|Haryana|Goa|Assam|Odisha|Karnataka|Telangana|Maharashtra|Uttarakhand|Andhra|UP|MP) Police|"
                    r"StartupTN|Startup India|MeitY|ISEA|C-DAC|NIELIT|STPI|ISRO|IN-SPACe|DRDO|iDEX|CSIR|ICMR|ICAR|NITI Aayog|Atal Innovation Mission|IndiaAI(?: Mission)?|BHASHINI|NABARD|SIDBI|SEBI|NPCI|NHAI|Indian (?:Railways|Army|Navy|Air Force)|GUJCOST|DPIIT)\b")
BACKED = re.compile(r'(?:organi[sz]ed|hosted|conducted|launched|supported|sponsored|backed|run|initiative|powered) (?:jointly )?(?:by|of)|in (?:association|collaboration|partnership) with|under the|supporting organi[sz]ation|initiative:', re.I)
# A college describing its own approval ("approved by AICTE, Government of India") is not a public-sector event.
STANDING = re.compile(r'(?:approved|recogni[sz]ed|accredited|affiliated|aided|established|funded institute)[^.]{0,90}$', re.I)


def public_body(body):
    """The government agency a listing says runs or backs the event, if any."""
    for match in PUBLIC.finditer(body):
        before = body[max(0, match.start() - 130):match.start()].split('. ')[-1]
        if BACKED.search(before) and not STANDING.search(before):
            return clean(match[1]).strip(' ,&')
    return ''


def clean(value):
    return ' '.join((value or '').split())


# Every state and union territory, with the cities most often named as venues.
STATES = json.loads(Path(__file__).with_name('states.json').read_text())
STATE_ALIAS = {'nct of delhi': 'Delhi', 'delhi ncr': 'Delhi', 'orissa': 'Odisha', 'pondicherry': 'Puducherry',
               'jammu & kashmir': 'Jammu and Kashmir', 'andaman & nicobar islands': 'Andaman and Nicobar Islands',
               'uttaranchal': 'Uttarakhand', 'tamilnadu': 'Tamil Nadu', 'telengana': 'Telangana', 'keralam': 'Kerala'}
PLACES = [(name, re.compile(r'\b(' + re.escape(name) + '|' + cities + r')\b', re.I)) for name, cities in STATES.items()]


def state_of(*values):
    """Name the state or UT from an explicit state field first, then a city."""
    for value in values:
        value = clean(value)
        if not value:
            continue
        key = value.lower()
        if key in STATE_ALIAS:
            return STATE_ALIAS[key]
        for name in STATES:
            if key == name.lower():
                return name
    for value in values:
        for name, pattern in PLACES:
            if value and pattern.search(value):
                return name
    return ''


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
                         ('techgig.com','TechGig'),('luma.com','Luma'),('forms.gle','Google Forms'),('docs.google.com','Google Forms')]:
        if host == domain or host.endswith('.'+domain):
            return name
    return host.removeprefix('www.')


def plain(value):
    """Turn decorative Unicode letters (𝐇𝐀𝐂𝐊) into ordinary ones, so titles can be searched and read aloud."""
    return re.sub('[\U0001D400-\U0001D7FF\uFF01-\uFF5E]+', lambda m: unicodedata.normalize('NFKC', m[0]), clean(value))


def listing(source, url, title, org, mode, city, body, *, deadline=None, until=None, team='', exact=False, **extra):
    title, org = plain(title), plain(org)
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
        low, *high = re.findall(r'\d+', team) or [0]
        if high and int(low) > int(high[0]):
            team = ''  # “Teams of 4 to 1” is a typing mistake, and the real limits are unknown.
    result = dict(id='in-'+hashlib.sha256(link.encode()).hexdigest()[:18],url=link,source=source,
                  title=title[:155],org=org[:130] or platform(link),platform=platform(link),city=city,mode=mode,
                  team=team,category='College' if re.search('institute|college|university|iit |nit ',org,re.I) else 'Other')
    result.update(extra)
    result['deadline' if deadline else 'until']=(deadline or until).astimezone(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    result['dateOnly']=not exact
    return result


def techsnap(page, body):
    """One event page. Internshala and Odoo are read directly, and Unstop's own feed is the authority on its closing dates."""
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
            offer=item.get('offers') or {}
            # A hybrid event lists its online address and its venue.
            places=item.get('location') or {}
            places=[place for place in (places if isinstance(places,list) else [places]) if isinstance(place,dict)]
            if not isinstance(offer,dict) or not offer.get('url'):
                return
            title,org=item.get('name',''),(item.get('organizer') or {}).get('name','')
            target=offer['url'].replace('https://lu.ma/','https://luma.com/')
            if not (BUILD.search(title) or re.search('hackathon',str(item.get('description')),re.I)) or 'SoldOut' in str(offer.get('availability')) or 'Cancelled' in str(item.get('eventStatus')):
                return
            venue=next((place for place in places if place.get('@type')!='VirtualLocation'),None)
            address=(venue or {}).get('address') or {}
            if venue is None:
                if not INDIA.search(title+' '+org) or FOREIGN.search(title):
                    return
            elif not isinstance(address,dict) or address.get('addressCountry') not in ('IN','India'):
                return
            host=platform(target)
            close=re.search(r'Registration Opens .{0,55}?closes ('+DATE+r'), (\d{1,2}:\d\d [ap]m) \(IST\)',body,re.I)
            starts=None
            if not close:
                try:
                    starts=datetime.fromisoformat(str(item.get('startDate')))
                    starts=starts if starts.tzinfo else starts.replace(tzinfo=IST)
                except ValueError:
                    return
            if host in ('Internshala','hackathon.odoo.com') or not close and host=='Unstop':
                return
            city='' if venue is None else address.get('addressLocality') or (venue.get('name') or '').split(',')[0]
            city='' if re.search(r'organi[sz]er|announced',city,re.I) else city
            image=item.get('image')
            image=image[0] if isinstance(image,list) and image else image
            region=state_of(city,(venue or {}).get('name') or '',address.get('streetAddress') or '',org)
            # A few venues abroad are marked as India. Without a known Indian place, only Unstop's own data is enough.
            if venue is not None and not region and host!='Unstop':
                return
            return listing(page.url,target,title,org,'Online' if venue is None else 'Hybrid' if len(places)>1 else 'In-person',city,body,
                           deadline=parse_day(close[1],close[2]) if close else None,until=starts,exact=bool(close),
                           fee='Free' if item.get('isAccessibleForFree') is True else '',
                           **compact(region=region,poster=picture(page.url,image) if host!='Unstop' and isinstance(image,str) and not re.search(r'logo|-mark\.',image,re.I) else ''))
    # Without a fixed event date, the page has the same facts as text only.
    title,close=clean(page.css('h1::text').get()),re.search(r'Applications close on ('+DATE+')',body)
    org=re.search(r'Organised by (.{3,130}?) (?:Free to attend|Fee|Paid|₹|\d[\d,]* registered|Register on)',body)
    link=next((url for url in page.css('a::attr(href)').getall() if url.startswith('https://') and 'techsnap.in' not in url and not SOCIAL.match(url)),'')
    if not close or not org or not link or not BUILD.search(title) or platform(link)=='Internshala' or FOREIGN.search(title):
        return
    crumb=re.search(r'Home / Hackathons / ([^/]{3,40}) / ',body)
    city=clean(crumb[1]) if crumb else ''
    region=state_of(city,org[1],title)
    if not (region or INDIA.search(title+' '+org[1]+' '+city)):
        return
    return listing(page.url,link,title,org[1],'Check rules',city,body,deadline=parse_day(close[1]),
                   fee='Free' if 'Free to attend' in body else '',**compact(region=region))


def internshala(key,page,body,title,summary):
    """One competition page. The card's date is the last date to register."""
    about=body.split('Interested? Sign-up')[0].split('Related')[0]
    if not page.css('#participate-register-btn') or FOREIGN.search(title) and not INDIA.search(title+' '+summary):
        return
    if key=='internshala' and not (BUILD.search(title) or BUILD.search(about)):
        return
    org=clean(page.css('h1 + span::text').get()) or clean(summary.split('📅')[0].split(title)[-1])
    loc=re.search(r'📍\s*([^|🏷]+)',summary)
    mode='Hybrid' if 'Hybrid' in summary else 'Online' if 'Online' in summary else 'In-person'
    # Internshala also lists worldwide online events. Rupee prizes or an Indian entry rule mark the Indian ones.
    indian=INDIA.search(title+' '+org+' '+(loc[1] if loc else '')) or '₹' in summary
    if not indian and not re.search(r'Location:\s*India|across India|Indian (?:citizens|students|colleges|nationals)|(?:colleges|universities|institutions|students) in India',about):
        return
    agency=public_body(about)
    if key=='internshalagov' and not agency:
        return
    # The card shows the last date to register. Trust an earlier registration deadline in the text over it,
    # because a few cards show the final instead.
    shown=re.search(r'📅\s*('+DATE+r')',summary)
    stated=re.search(r'Registration[^:]{0,45}Deadline:\s*('+DATE+')',about)
    dates=[day for day in (parse_day(m[1]) if m else None for m in (shown,stated)) if day]
    deadline=min(dates) if dates else cutoff(about)
    solo=re.search(r'Team Size:?\s*(?:Individual participation|Individuals?|Solo) or[^.]{0,30}?up to (\d)',about,re.I)
    size=re.search(r'Team Size:?\s*(?:Teams? of )?(\d{1,2}\s*(?:–|-|to)\s*\d{1,2}|\d{1,2}|Up to \d{1,2})\b',about,re.I)
    team='1–'+solo[1] if solo else re.sub(r'\s*(?:-|to|–)\s*(?=\d)','–',size[1]) if size and not size[1].lower().startswith('up') else size[1] if size else ''
    who=re.search(r'Eligibility & Rules (.+?)(?: 🏆| 📌| ℹ️|$)',about)
    # A hybrid event names its venue in the text instead of on the card.
    site=re.search(r'Venue:\s*(.{6,170}?)\s(?:Team Size|Duration|Registration|Mode|Location|Date|Participa|Eligib|Event|Maximum|📅)',about)
    spot=loc[1] if loc else site[1] if site and mode!='Online' else ''
    place=next((c for _,pattern in PLACES for c in [pattern.search(spot)] if c),None)
    city=place[0] if place and place[0] not in STATES or place and place[0] in ('Goa','Delhi','Chandigarh','Puducherry') else ''
    prize=re.search(r'💵\s*(₹\s?[\d,.]+(?:\s?(?:lakhs?|crores?|L|Cr)\b)?\+?)',summary,re.I)
    first=re.search(r'About the Event (.+?)(?: ℹ️| 📅| 🎯|$)',about)
    extra=compact(brief=clip(first[1]) if first else '',eligibility=clip(who[1],220) if who else '',prize=prize[1].rstrip('.') if prize else '',region=state_of(spot),venue=clean(site[1])[:180] if site and mode!='Online' else '')
    if agency:
        extra.update(agency=agency,**({'category':'Government'} if key=='internshalagov' else {'governmentRole':'Public-sector partner'}))
    if not stated:
        extra['note']='Last date as listed on Internshala. Confirm it on the organizer’s page.'
    return listing(page.url,page.url,title,org,mode,city,about,deadline=deadline,team=team,
                   fee='Free' if 'Free' in summary else 'Paid entry' if 'Paid' in summary else '',**extra)


def startup_grant(page,body):
    """An open hackathon, or an open challenge set by a government body, on StartupGrants India."""
    title=clean(page.css('h1::text').get())
    provider=re.search(r'Provider (.{2,140}?) Application deadline',body)
    close=re.search(r'Application deadline [^—]{0,24}— ('+DATE+r')',body)
    about=re.search(r'About this competition (.+?)(?: Eligibility See if| Eligibility Sign up| Organizers )',body)
    if not title or not provider or not close or not about:
        return
    org,about=clean(provider[1]),about[1]
    public=PUBLIC.search(org)
    if not (BUILD.search(title) or public and re.search('challenge',title,re.I)):
        return
    if not (public or INDIA.search(title+' '+org)) or FOREIGN.search(title+' '+org):
        return
    money=re.search(r'Funding amount (Up to ₹[\d.,]+ ?(?:L|Cr|K)?)\b',body)
    region=state_of(org,title,about if public else '')
    return listing(page.url,page.url,title,org,'Check rules','',about,deadline=parse_day(close[1]),platform='StartupGrants India',region=region,
                   **compact(brief=clip(re.split(r'(?: The \w+ problems| Mapping )',about)[0]),prize=money[1] if money else '',category='Government' if public else ''),
                   note='Listed by StartupGrants India. Follow its link to the organizer and confirm the rules there.')


def aikosh_open(page,now):
    """Open Government of India challenges in the data AIKosh sends with its own page."""
    for raw in page.css('script[type="application/json"]::text').getall():
        try:
            state=json.loads(raw)
        except ValueError:
            continue
        for part in state.values() if isinstance(state,dict) else []:
            block=((part.get('b') or {}) if isinstance(part,dict) else {})
            block=block.get('data') if isinstance(block,dict) else None
            for item in (block.get('data') or []) if isinstance(block,dict) and isinstance(block.get('data'),list) else []:
                # The clock time is India time, although it is written with a Z.
                try:
                    end=datetime.fromisoformat(str(item.get('endDate'))[:19]).replace(tzinfo=IST)
                except (ValueError,AttributeError):
                    continue
                if end>now and re.fullmatch(r'[0-9a-f-]{36}',str(item.get('id'))):
                    yield item,end


def aikosh_row(page,item,end):
    body=text(page.css('body'))
    title=re.sub(r'\s*-(\d)',r' \1',clean(item.get('name')))
    who=re.search(r'\bEligibility (.{30,420}?\.)(?: [A-Z][a-z]+ applications| Grant | Program| $)',body)
    total=re.search(r'Prize Pool (₹[\d.,]+ ?(?:Cr|L|K)?)',body)
    return listing(page.url,page.url,title,clean(item.get('orgName')) or 'IndiaAI','Online','',body,deadline=end,exact=True,platform='AIKosh',
                   category='Government',agency='IndiaAI Mission · Ministry of Electronics and IT',
                   **compact(poster=picture(page.url,item.get('bannerImageUrl')),brief=clip(item.get('shortDescription')),
                             eligibility=who[1] if who else '',prize=total[1]+' pool' if total else '',
                             topics=[t if isinstance(t,str) else clean(t.get('name')) for t in item.get('tags') or []][:4]))


def artwork(key,page):
    """The event picture on a directory page. Site-wide share images are ignored later, in posters.js."""
    if key=='hackindia':
        for src in page.css('img::attr(src)').getall():
            found=re.search(r'[?&]url=([^&]+)',src)
            if found and '%2Fevents%2F' in found[1]:
                return url_for(page.url,unquote(found[1]))
        return ''
    return picture(page.url,page.css('meta[property="og:image"]::attr(content)').get() or page.css('article img::attr(src)').get())


def extract_detail(key,page,title,summary):
    body=text(page.css('body'))
    if key=='techsnap':
        return techsnap(page,body)
    if key in ('internshala','internshalagov'):
        return internshala(key,page,body,title,summary)
    if key=='startupgrants':
        return startup_grant(page,body)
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


# Feeds read a platform's own public listing. Each maps to a parser or a page-by-page walk below.
CAMPUS = re.compile(r'\b(institute|college|university|vidyapeeth|school|polytechnic|iit|nit|iiit)\b', re.I)
FEEDS = {'odoo', 'unstopstates', 'knowafest', 'devfolioapi', 'hackerearthlive', 'lumaindia', 'reskilll', 'whereuelevate', 'eventopia'}
MODES = {'online': 'Online', 'offline': 'In-person', 'hybrid': 'Hybrid'}


def unstop_rows(payload, source, now):
    """Open hackathons from Unstop's public search API, with the state from the venue address."""
    for item in (payload.get('data') or {}).get('data') or []:
        if not item.get('regn_open') or item.get('visibility') != 'public':
            continue
        if item.get('type') != 'hackathons':
            host = clean((item.get('organisation') or {}).get('name'))
            if item.get('type') != 'competitions' or not (re.search(r'hackathon|buildathon|makeathon', item.get('title') or '', re.I)
                                                          or PUBLIC.search(host) and not CAMPUS.search(host)):
                continue
        req = item.get('regnRequirements') or {}
        try:
            deadline = datetime.fromisoformat(req.get('end_regn_dt') or '')
        except ValueError:
            continue
        if deadline <= now:
            continue
        address = item.get('address_with_country_logo') or {}
        country = (address.get('country') or {}).get('iso') or ''
        mode = MODES.get(item.get('region'), 'Check rules')
        title, org = clean(item.get('title')), clean((item.get('organisation') or {}).get('name'))
        # Keep the panel India-only. Unstop is an Indian platform, so an online call with no address stays
        # unless its name or host points abroad; a physical venue must be in India.
        city = clean(address.get('city'))
        region = state_of(address.get('state'), city, address.get('address'), org)
        # "International" in the name of an event held in India is fine. For an online call it needs an Indian host.
        local = country == 'IN' or region or CAMPUS.search(org)
        if (country and country != 'IN') or (not country and mode != 'Online') or (FOREIGN.search(title + ' ' + org) and not local):
            continue
        cash = sum(p.get('cash') or 0 for p in item.get('prizes') or [] if p.get('currencyCode') in (None, 'INR'))
        low, high = req.get('min_team_size'), req.get('max_team_size')
        team = '' if not high else str(low) if low == high else f'{low}–{high}'
        opens = None
        try:
            start = datetime.fromisoformat(req.get('start_regn_dt') or '')
            opens = start.isoformat() if start > now else None
        except ValueError:
            pass
        eligible = [f['name'] for f in item.get('filters') or [] if f.get('type') == 'eligible'][:4]
        row = listing(source, item.get('seo_url') or 'https://unstop.com/' + (item.get('public_url') or ''),
                      title, org, mode, city if mode != 'Online' else '', '', deadline=deadline, exact=True, team=team,
                      region=region if mode != 'Online' else '', hostRegion=region, platform='Unstop',
                      fee='Paid entry' if item.get('isPaid') else 'Free to register',
                      prize=f'₹{cash:,} in prizes' if cash else '',
                      eligibility=', '.join(eligible),
                      topics=[w['name'] for w in item.get('workfunction') or []][:4], listed=True,
                      **({'opens': opens} if opens else {}))
        if row:
            if re.search('institute|college|university|iit|nit|school', org, re.I):
                row['category'] = 'College'
            yield row


def knowafest_event(page, now):
    """One KnowAFest event page: JSON-LD for venue and dates, page text for the registration cutoff."""
    body = text(page.css('main') or page.css('body'))
    for raw in page.css('script[type="application/ld+json"]::text').getall():
        try:
            data = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(data, dict) or data.get('@type') != 'Event':
            continue
        title = clean(data.get('name'))
        if not (BUILD.search(title) or re.search(r'TAKE PART\s+Hackathons\b', body)) or SKIP.search(title):
            return
        if 'Cancelled' in str(data.get('eventStatus')):
            return
        place = data.get('location') or {}
        place = place[0] if isinstance(place, list) and place else place
        address = (place.get('address') if isinstance(place, dict) else None) or {}
        if not isinstance(address, dict):
            address = {}
        attendance = str(data.get('eventAttendanceMode'))
        mode = 'Online' if 'Online' in attendance else 'Hybrid' if 'Mixed' in attendance else 'In-person'
        if address.get('addressCountry') not in (None, '', 'India', 'IN') or FOREIGN.search(title):
            return
        city = clean(address.get('addressLocality'))
        region = state_of(address.get('addressRegion'), city)
        close = re.search(r'Registration closes (' + DATE + r')(?: · (\d{1,2}:\d\d [AP]M))?', body)
        try:
            start = datetime.fromisoformat(data.get('startDate') or '')
        except ValueError:
            start = None
        deadline = parse_day(close[1], close[2]) if close else None
        if not deadline and not start:
            return
        org = clean((data.get('organizer') or {}).get('name')) if isinstance(data.get('organizer'), dict) else ''
        fee = 'Free' if re.search(r'Entry Free\b', body) else 'Paid entry' if re.search(r'Entry Paid\b', body) else ''
        forms = [u for u in page.css('a[href]::attr(href)').getall() if re.match(r'https://(forms\.gle|docs\.google\.com/forms|unstop\.com|[\w-]+\.devfolio\.co)/', u)]
        row = listing(page.url, page.url, title, org, mode, city if mode != 'Online' else '', body,
                      deadline=deadline, until=None if deadline else start, exact=bool(close and close[2]),
                      region=region if mode != 'Online' else '', hostRegion=region, platform='KnowAFest', fee=fee,
                      brief=clip(data.get('description')), listed=bool(deadline),
                      eventDates=start.strftime('%-d %b %Y') if start else '',
                      **compact(official=forms[0] if forms else '',
                                poster=picture(page.url, page.css('meta[property="og:image"]::attr(content)').get() or data.get('image'))))
        if row and re.search('institute|college|university|iit|nit|school', org, re.I):
            row['category'] = 'College'
        return row


def stamp(value):
    """An aware datetime from an ISO string, or None. Bare dates are read as IST."""
    try:
        found = datetime.fromisoformat(str(value or ''))
    except ValueError:
        return None
    return found if found.tzinfo else found.replace(tzinfo=IST)


def day_end(value):
    """A bare end date covers the whole day."""
    found = stamp(value)
    return found.replace(hour=23, minute=59, second=59) if found and re.fullmatch(r'\d{4}-\d\d-\d\d', str(value)) else found


def spot_of(item):
    """The physical venue of an event. Hybrid events list a virtual location as well."""
    places = item.get('location') if isinstance(item.get('location'), list) else [item.get('location')]
    place = next((p for p in places if isinstance(p, dict) and p.get('@type') != 'VirtualLocation'), {})
    address = place.get('address') if isinstance(place.get('address'), dict) else {}
    return clean(place.get('name')), address


def structured(page):
    """Every JSON-LD record on a page, with lists, graphs and item lists flattened."""
    pending = []
    for raw in page.css('script[type="application/ld+json"]::text').getall():
        try:
            pending.append(json.loads(raw))
        except ValueError:
            continue
    while pending:
        data = pending.pop(0)
        if isinstance(data, list):
            pending.extend(data)
        elif isinstance(data, dict):
            pending.extend(data.get('@graph') or [])
            pending.extend(e.get('item') for e in data.get('itemListElement') or [] if isinstance(e, dict))
            yield data


def picture(base, value):
    """The first image address in a JSON-LD image field."""
    while isinstance(value, (list, dict)):
        value = (value[0] if value else '') if isinstance(value, list) else value.get('url') or value.get('contentUrl')
    return url_for(base, value) if isinstance(value, str) else ''


def clip(value, size=260):
    """Shorten a description at a word, never in the middle of one."""
    value = plain(value)
    return value if len(value) <= size else value[:size].rsplit(' ', 1)[0].rstrip(' ,;:-–') + '…'


def compact(**fields):
    return {key: value for key, value in fields.items() if value}


HOST = re.compile(r'(?:organi[sz]ed|hosted|presented) by (?:the )?\**([A-Z][^.\n*()]{3,90})')


def devfolio_rows(payload, now):
    """Hackathons with an open or announced application window on Devfolio."""
    for item in payload.get('result') or []:
        setting = item.get('hackathon_setting') or {}
        title, details = clean(item.get('name')), item.get('desc') or ''
        opens, closes = stamp(setting.get('reg_starts_at')), stamp(setting.get('reg_ends_at'))
        if item.get('private') or item.get('type') != 'HACKATHON' or not closes or closes <= now:
            continue
        # Devfolio is used worldwide. Keep Indian venues, and unplaced events only on Indian time.
        if item.get('country') not in (None, '', 'India') or FOREIGN.search(title):
            continue
        if not item.get('country') and item.get('timezone') not in ('Asia/Kolkata', 'Asia/Calcutta'):
            continue
        mode = 'Hybrid' if setting.get('is_hybrid') else 'Online' if item.get('is_online') else 'In-person'
        host = HOST.search(details)
        venue = clean(item.get('location'))
        campus = venue.split(',')[0] if re.search('institute|college|university|iit|nit', venue.split(',')[0], re.I) else ''
        region = state_of(item.get('state'), item.get('city'), venue, host[1] if host else '')
        low, high = item.get('team_min'), item.get('team_size')
        start, end = stamp(item.get('starts_at')), stamp(item.get('ends_at'))
        link = f"https://{item['slug']}.devfolio.co/"
        row = listing('https://devfolio.co/hackathons', link, title, campus or (clean(host[1]) if host else 'Listed on Devfolio'),
                      mode, clean(item.get('city')) if mode != 'Online' else '', '', deadline=closes, exact=True,
                      team='' if not high else str(high) if low == high else f'{low or 1}–{high}', platform='Devfolio',
                      region=region if mode != 'Online' else '', hostRegion=region, listed=True,
                      **compact(poster=picture(link, item.get('cover_img')), brief=clip(item.get('tagline')),
                                venue=venue[:180], opens=opens.isoformat() if opens and opens > now else '',
                                topics=[t['name'] for t in item.get('themes') or [] if t.get('name') != 'No Restrictions'][:4],
                                eventDates=span(start, end), fee='Paid entry' if setting.get('paid') else ''))
        if row:
            yield row


def span(start, end):
    if not start:
        return ''
    first, last = start.astimezone(IST), (end or start).astimezone(IST)
    if first.date() == last.date():
        return first.strftime('%-d %b %Y')
    return first.strftime('%-d %b' if first.year == last.year else '%-d %b %Y') + ' – ' + last.strftime('%-d %b %Y')


ASIDE = re.compile(r'\b(workshops?|meet-?ups?|webinars?|pre-hackathon|info session|call for|partners|demo (?:day|night)|wrapped)\b', re.I)


def luma_rows(payload, now):
    """Indian hackathons in Luma's public event search. Luma gives a start time, not a closing date."""
    for entry in payload.get('entries') or []:
        item = entry.get('event') or {}
        title, place = clean(item.get('name')), item.get('geo_address_info') or {}
        start, end = stamp(item.get('start_at')), stamp(item.get('end_at'))
        if not BUILD.search(title) or ASIDE.search(title) or FOREIGN.search(title) or not start or start <= now:
            continue
        if place.get('country_code') != 'IN' and (place.get('country_code') or item.get('timezone') not in ('Asia/Kolkata', 'Asia/Calcutta')):
            continue
        if entry.get('registration_availability') not in (None, 'open', 'waitlist'):
            continue
        mode = 'Online' if item.get('location_type') == 'online' else 'In-person'
        city, tickets = re.sub(' Division$', '', clean(place.get('city'))), entry.get('ticket_info') or {}
        calendar = clean((entry.get('calendar') or {}).get('name'))
        hosts = [clean(h.get('name')) for h in entry.get('hosts') or [] if h.get('name')]
        link = 'https://luma.com/' + (item.get('url') or '')
        # Luma's image service returns a smaller copy of the same cover.
        cover = (item.get('cover_url') or '').replace('images.lumacdn.com/uploads/', 'images.lumacdn.com/cdn-cgi/image/format=auto,quality=85,width=1400/uploads/')
        region = state_of(place.get('region'), city, title)
        row = listing('https://luma.com/discover', link, title, calendar if calendar != 'Personal' and calendar else ', '.join(hosts[:2]) or 'Listed on Luma',
                      mode, city if mode != 'Online' else '', '', until=start, exact=True, platform='Luma',
                      region=region if mode != 'Online' else '', hostRegion=region, listed=entry.get('registration_availability') == 'open',
                      **compact(poster=picture(link, cover), eventDates=span(start, end), fee='Free' if tickets.get('is_free') else 'Paid entry' if tickets.get('price') else '',
                                note='Selection by the organizer. Luma asks for approval.' if tickets.get('require_approval') else ''))
        if row:
            yield row


def itemlist_rows(key, page, now):
    """Reskilll and Where U Elevate publish their listings as JSON-LD events."""
    for item in structured(page):
        if item.get('@type') != 'Event':
            continue
        title, about = clean(item.get('name')), clean(item.get('description'))
        end = day_end(item.get('endDate'))
        if not end or end <= now or not (BUILD.search(title + ' ' + about) or re.search(r'\bbuild|devquest', title, re.I)):
            continue
        if FOREIGN.search(title) or re.search('case study|sales|sneak peek', title, re.I) or 'Cancelled' in str(item.get('eventStatus')):
            continue
        spot, _ = spot_of(item)
        attendance = str(item.get('eventAttendanceMode'))
        mode = 'Online' if 'Online' in attendance else 'Hybrid' if 'Mixed' in attendance else 'In-person'
        region = state_of(spot.split('·')[-1], spot, title)
        organizer = item.get('organizer') if isinstance(item.get('organizer'), dict) else {}
        city = next((c for _, pattern in PLACES for c in [pattern.search(spot)] if c), None)
        name = {'reskilll': 'Reskilll', 'whereuelevate': 'Where U Elevate'}[key]
        row = listing(page.url, item.get('url'), title, clean(organizer.get('name')) or 'Listed on ' + name, mode,
                      city[0] if city and mode != 'Online' else '', '', until=end, platform=name,
                      region=region if mode != 'Online' else '', hostRegion=region, listed=True,
                      **compact(poster=picture(page.url, item.get('image')), venue=spot[:180], brief=clip(about),
                                note='The programme runs until ' + end.astimezone(IST).strftime('%-d %b %Y') + '. Check when entries close.'))
        if row:
            yield row


def odoo_rows(page, now):
    """Odoo India's own campus hackathons. The list gives the event day and says when registration has closed."""
    for a in page.css('a[href*="/event/"]'):
        title, about = clean(a.css('[itemprop="name"]::text').get()), text(a)
        if not BUILD.search(title) or re.search('Registrations? Closed|Sold Out', about, re.I) or clean(a.css('[itemprop="addressCountry"]::text').get()) != 'India':
            continue
        try:
            start = datetime.fromisoformat(a.css('meta[itemprop="startDate"]::attr(content)').get('')).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        city = clean(a.css('[itemprop="addressLocality"]::text').get())
        row = listing(page.url, a.attrib['href'], title, 'Odoo India', 'In-person' if 'In Person' in about else 'Check rules', city, '',
                      until=start, exact=True, platform='Odoo', region=state_of(city, title), category='Company', listed=True) if start > now else None
        if row:
            yield row


def eventopia_links(body, now):
    """Upcoming hackathon pages in Eventopia's sitemap, using the date in the address or a recent edit."""
    found = []
    for link, edited in re.findall(r'<loc>(https://eventopia\.in/event/[\w-]+)</loc>\s*<lastmod>([^<]+)', body):
        slug = link.rsplit('/', 1)[1]
        if not re.search(r'hack|thon|build', slug) or re.search(r'ideathon|quiz|ctf|marathon|202[0-5]', slug):
            continue
        dated = re.search(r'-(20\d\d-\d\d-\d\d)-', slug)
        day, changed = stamp(dated[1]) if dated else None, stamp(edited)
        if (day and day > now) or (not dated and changed and now - changed < timedelta(days=45)):
            found.append((changed or now, link))
    return [link for _, link in sorted(found, reverse=True)[:60]]


def eventopia_event(page, now):
    body = text(page.css('body'))
    item = next((d for d in structured(page) if d.get('@type') == 'Event'), None)
    if not item or 'Applications open' not in body or 'Cancelled' in str(item.get('eventStatus')):
        return
    title = clean(item.get('name'))
    if not (BUILD.search(title) or 'Hackathon Applications open' in body) or FOREIGN.search(title):
        return
    venue, address = spot_of(item)
    if address.get('addressCountry') not in (None, '', 'IN', 'India'):
        return
    attendance = str(item.get('eventAttendanceMode'))
    mode = 'Online' if 'Online' in attendance else 'Hybrid' if 'Mixed' in attendance else 'In-person'
    if mode == 'Online' and not INDIA.search(title + ' ' + clean(item.get('description'))):
        return
    close = re.search(r'Register by (' + DATE + ')', body)
    start, end = stamp(item.get('startDate')), stamp(item.get('endDate'))
    deadline = parse_day(close[1]) if close else None
    if not deadline and not start:
        return
    city = clean(address.get('addressLocality'))
    about = clean(item.get('description'))
    stated, host = re.search(r'\bVenue:?\s(.{8,130})', about), HOST.search(about)
    region = state_of(address.get('addressRegion'), city, stated[1] if stated else '')
    campus = next((part.strip() for part in venue.split(',') if CAMPUS.search(part)), '')
    return listing(page.url, page.url, title, campus or (clean(host[1])[:90] if host else 'Listed on Eventopia'), mode,
                   city if mode != 'Online' else '', '', deadline=deadline, until=None if deadline else start, platform='Eventopia',
                   region=region if mode != 'Online' else '', hostRegion=region, listed=True,
                   fee='Free' if re.search(r'Entry Free\b', body) else '',
                   **compact(poster=picture(page.url, item.get('image')), venue='' if venue == 'TBA' else venue[:180], brief=clip(about), eventDates=span(start, end)))


def hackerearth_rows(payload, now):
    """HackerEarth is global and its event pages redirect, so the listing itself has to mention India."""
    for item in payload.get('response') or []:
        title, about, end = clean(item.get('title')), clean(item.get('description')), stamp(item.get('end_utc_tz'))
        link = item.get('url') or ''
        if '/challenges/hackathon/' not in link or not end or end <= now or FOREIGN.search(title):
            continue
        if not re.search(r'\bIndian?\b|Bharat', title + ' ' + about) or re.search('specialist|hiring', title, re.I):
            continue
        row = listing('https://www.hackerearth.com/challenges/hackathon/', link, title, 'Listed on HackerEarth', 'Online', '', '',
                      deadline=end, exact=True, platform='HackerEarth', listed=item.get('status') == 'ONGOING',
                      **compact(poster=picture(link, item.get('cover_image')), brief=clip(about, 220)))
        if row:
            yield row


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
            # The event page settles the place, the closing date and whether it is a hackathon.
            if not re.fullmatch(r'/hackathons/[\w-]+-[0-9a-f]{8}',path):
                continue
            date=re.search(r'\b'+DATE+r'\b',summary) or ['']
            whole=urlsplit(response.url).path=='/hackathons'
            if date[0] and (whole or 'apply by' in summary) and (parse_day(date[0]) or now)<now or whole and not BUILD.search(title):
                continue
            title=title.split(' — ')[0].split(date[0] or ' — ')[0].strip()
        elif key in ('internshala','internshalagov'):
            if not a.xpath('parent::h2') or key=='internshalagov' and not re.search(r'challenge|innovat|hack|startup|cyber|build|\bAI\b',title,re.I):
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


LIVE={'dont_cache':True}
CALLBACKS={'internshala':'pages','internshalagov':'pages','startupgrants':'grants','aikosh':'aikosh','unstopstates':'unstop','knowafest':'knowafest','devfolioapi':'devfolio','lumaindia':'luma','reskilll':'itemlist',
           'whereuelevate':'itemlist','odoo':'odoo','hackerearthlive':'hackerearth','eventopia':'eventopia'}


class IndiaSpider(scrapy.Spider):
    name='hackhunt_india'

    def __init__(self,keys,**kwargs):
        super().__init__(**kwargs)
        self.keys=keys
        self.now=datetime.now(IST)
        self.output={}
        self.visited=set()
        self.allowed_domains=list({urlsplit(SITES[key]['url']).hostname for key in keys})

    async def start(self):
        for key in self.keys:
            entry=SITES[key]
            self.output[key]=dict(rows=[],leads=[],mentions=[],kind='Feed' if key in FEEDS else 'Directory' if key in LIMITS else 'Monitor',
                                  url=entry['url'],pages=0,failures=0)
            callback=getattr(self,CALLBACKS.get(key,'directory'))
            yield scrapy.Request(entry['url'],callback=callback,errback=self.failed,meta={'site':key,'page':1,**LIVE})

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

    def unstop(self,response):
        key=response.meta['site']
        result=self.output[key]
        payload=json.loads(response.text)
        result['pages']+=1
        known={row['url'] for row in result['rows']}
        result['rows'].extend(row for row in unstop_rows(payload,SITES[key]['url'],self.now) if row['url'] not in known)
        if response.meta['page']==1:
            last=min(int((payload.get('data') or {}).get('last_page') or 1),40)
            for number in range(2,last+1):
                yield scrapy.Request(SITES[key]['url'].replace('&page=1&','&page='+str(number)+'&'),callback=self.unstop,
                                     errback=self.failed,meta={'site':key,'page':number,'detail':True,**LIVE})
            for term in ('buildathon','hackathon','innovation%20challenge'):
                yield scrapy.Request(SITES[key]['url'].replace('opportunity=hackathons','opportunity=competitions')+'&searchTerm='+term,
                                     callback=self.unstop,errback=self.failed,meta={'site':key,'page':2,'detail':True,**LIVE})

    def devfolio(self,response):
        result=self.output[response.meta['site']]
        payload,page=json.loads(response.text),response.meta['page']
        result['pages']+=1
        result['rows'].extend(devfolio_rows(payload,self.now))
        if page==1 and 'application_open' in response.url:
            upcoming=response.url.replace('application_open','upcoming')
            yield scrapy.Request(upcoming,callback=self.devfolio,errback=self.failed,meta={'site':response.meta['site'],'page':1,'detail':True,**LIVE})
        if len(payload.get('result') or [])==20 and page<12:
            following=re.sub(r'page=\d+$','page='+str(page+1),response.url)
            yield scrapy.Request(following,callback=self.devfolio,errback=self.failed,meta={'site':response.meta['site'],'page':page+1,'detail':True,**LIVE})

    def luma(self,response):
        result=self.output[response.meta['site']]
        result['pages']+=1
        known={row['id'] for row in result['rows']}
        result['rows'].extend(row for row in luma_rows(json.loads(response.text),self.now) if row['id'] not in known)
        if response.meta['page']==1:
            for query in ('buildathon','hackathon%20india','makeathon%20india'):
                yield scrapy.Request(response.url.replace('query=hackathon','query='+query),callback=self.luma,errback=self.failed,
                                     meta={'site':response.meta['site'],'page':2,'detail':True,**LIVE})

    def itemlist(self,response):
        key,result=self.observe(response)
        result['rows'].extend(itemlist_rows(key,response,self.now))

    def odoo(self,response):
        key,result=self.observe(response)
        result['rows'].extend(odoo_rows(response,self.now))

    def hackerearth(self,response):
        result=self.output[response.meta['site']]
        result['pages']+=1
        result['rows'].extend(hackerearth_rows(json.loads(response.text),self.now))

    def eventopia(self,response):
        result=self.output[response.meta['site']]
        result['pages']+=1
        for link in eventopia_links(response.text,self.now):
            yield scrapy.Request(link,callback=self.eventopia_detail,errback=self.failed,meta={'site':response.meta['site'],'detail':True})

    def eventopia_detail(self,response):
        key,result=self.observe(response)
        row=eventopia_event(response,self.now)
        if row and datetime.fromisoformat(row.get('deadline') or row['until'])>self.now:
            result['rows'].append(row)

    def knowafest(self,response):
        key,result=self.observe(response)
        found=[]
        for href in (response.css('main') or response).css('a[href*="/event/"]::attr(href)').getall():
            url=url_for(response.url,href)
            if url and re.fullmatch(r'https://www\.knowafest\.com/event/[\w-]+',url) and url not in self.visited:
                self.visited.add(url)
                found.append(url)
        for url in found:
            yield scrapy.Request(url,callback=self.knowafest_detail,errback=self.failed,meta={'site':key,'detail':True})
        page=response.meta['page']
        if found and page<12:
            following='https://www.knowafest.com/events/page/'+str(page+1)+'?'+urlsplit(SITES[key]['url']).query
            yield scrapy.Request(following,callback=self.knowafest,errback=self.failed,
                                 meta={'site':key,'page':page+1,'detail':True,**LIVE})

    def knowafest_detail(self,response):
        key,result=self.observe(response)
        row=knowafest_event(response,self.now)
        if row and datetime.fromisoformat(row.get('deadline') or row['until'])>self.now:
            result['rows'].append(row)

    def pages(self,response):
        """Internshala's listing pages, then each new event once."""
        key,result=self.observe(response)
        for url,title,summary in candidates(key,response,self.now):
            shown=re.search(r'📅\s*('+DATE+r')',summary)
            if (key,url) in self.visited or shown and (parse_day(shown[1]) or self.now)<self.now:
                continue
            self.visited.add((key,url))
            yield scrapy.Request(url,callback=self.detail,errback=self.failed,
                                 meta={'site':key,'detail':True},cb_kwargs={'title':title,'summary':summary})
        if response.meta['page']==1:
            numbers=[int(n) for n in response.css('a::attr(href)').re(r'/page/(\d+)/')]
            for number in range(2,min(max(numbers,default=1),12 if key=='internshala' else 5)+1):
                yield scrapy.Request(SITES[key]['url']+'page/'+str(number)+'/',callback=self.pages,errback=self.failed,
                                     meta={'site':key,'page':number,'detail':True,**LIVE})

    def grants(self,response):
        result=self.output[response.meta['site']]
        result['pages']+=1
        found=[link for link in re.findall(r'<loc>(https://www\.startupgrantsindia\.com/[\w-]+)</loc>',response.text)
               if re.search(r'hack|challenge|buildathon|makeathon',link.rsplit('/',1)[1])]
        for link in found[:LIMITS['startupgrants']]:
            yield scrapy.Request(link,callback=self.detail,errback=self.failed,
                                 meta={'site':response.meta['site'],'detail':True},cb_kwargs={'title':'','summary':''})

    def aikosh(self,response):
        key,result=self.observe(response)
        for item,end in aikosh_open(response,self.now):
            yield scrapy.Request('https://aikosh.indiaai.gov.in/home/competitions/details/'+item['id'],callback=self.aikosh_detail,
                                 errback=self.failed,meta={'site':key,'detail':True},cb_kwargs={'item':item,'end':end})

    def aikosh_detail(self,response,item,end):
        key,result=self.observe(response)
        row=aikosh_row(response,item,end)
        if row:
            result['rows'].append(row)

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
            if (key,url) in self.visited:
                continue
            self.visited.add((key,url))
            yield scrapy.Request(url,callback=self.detail,errback=self.failed,
                                 meta={'site':key,'detail':True},cb_kwargs={'title':title,'summary':summary})
        if key=='techsnap' and response.meta['page']==1:
            # The full list also has events whose closing date is unknown, which “open now” leaves out.
            yield scrapy.Request('https://techsnap.in/hackathons',callback=self.directory,errback=self.failed,
                                 meta={'site':key,'page':2,'detail':True,**LIVE})

    def detail(self,response,title,summary):
        key,result=self.observe(response)
        row=extract_detail(key,response,title,summary)
        if row and not row.get('poster') and key!='startupgrants':
            row.update(compact(poster=artwork(key,response)))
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
    old=Path(__file__).with_name('.cache')/'pages'
    for saved in old.glob('hackhunt_india/??/*/pickled_meta'):
        if time.time()-saved.stat().st_mtime>2*86400:
            shutil.rmtree(saved.parent,ignore_errors=True)
    process=CrawlerProcess({
        'HTTPCACHE_ENABLED':True,'HTTPCACHE_DIR':str(old),'HTTPCACHE_EXPIRATION_SECS':6*3600,
        'HTTPCACHE_IGNORE_HTTP_CODES':list(range(300,600)),'HTTPCACHE_GZIP':True,
        # Stop cleanly before discovery.js gives up. Pages already read are saved, so the next cycle continues from there.
        'CLOSESPIDER_TIMEOUT':840,
        'LOG_LEVEL':'CRITICAL','ROBOTSTXT_OBEY':True,'DOWNLOAD_VERIFY_CERTIFICATES':True,
        'USER_AGENT':'HackHuntIndia/2.0 (public India hackathon discovery)',
        'DOWNLOAD_TIMEOUT':20,'DOWNLOAD_MAXSIZE':6000000,'DOWNLOAD_DELAY':1.2,
        'CONCURRENT_REQUESTS':14,'CONCURRENT_REQUESTS_PER_DOMAIN':1,'COOKIES_ENABLED':False,
        'RETRY_ENABLED':False,'REDIRECT_ENABLED':False,'METAREFRESH_ENABLED':False,'TELNETCONSOLE_ENABLED':False,
    })
    process.crawl(IndiaSpider,keys=keys)
    process.start()


if __name__=='__main__':
    main(sys.argv[1:] or list(SITES))
