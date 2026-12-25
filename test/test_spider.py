import json
import unittest
from scrapy.http import HtmlResponse
from datetime import datetime
from india_spider import (IST, SITES, STATES, aikosh_open, aikosh_row, candidates, devfolio_rows, eventopia_event, eventopia_links, extract_detail, hackerearth_rows,
                          itemlist_rows, luma_rows, odoo_rows, official, parse_day, plain, public_body, state_of, unstop_rows, url_for)


def page(key, html):
    return HtmlResponse(url=SITES[key]['url'], body=('<body>'+html+'</body>').encode(), encoding='utf8')


class IndiaDiscovery(unittest.TestCase):
    now = parse_day('18 Dec 2026')

    def test_announcements_are_not_registration_links(self):
        doc = page('odisha', '''
        <a href="/past">Startup Hackathon · Apply by 15 Dec 2026</a>
        <a href="/closed">Hackathon winners announced</a>
        <a href="/news">Startup Odisha Hackathon 2027</a>
        <a href="/apply">Odisha Hackathon · Register by 21 Dec 2026</a>''')
        rows, leads = official('odisha', doc, self.now)
        self.assertEqual([l['name'] for l in leads], ['Startup Odisha Hackathon 2027'])
        self.assertEqual([r['deadline'] for r in rows], ['2026-12-21T18:29:59.000Z'])
        self.assertEqual(rows[0]['category'], 'Government')

    def test_ended_call_still_showing_a_register_link(self):
        doc = page('uprite', 'Apply by 6 December 2026 <a href="/apply">Register for the Hackathon</a>')
        self.assertEqual(official('uprite', doc, self.now), ([], []))

    def test_mlh_country_and_start_date(self):
        def event(country, year):
            return f'''<a itemtype="https://schema.org/Event"><meta itemprop="addressCountry" content="{country}">
            <meta itemprop="url" content="https://events.example/{country}/{year}">
            <meta itemprop="startDate" content="{year}-01-09T13:30:00Z">
            <i>Chennai</i><i>, Tamil Nadu</i><b>DeFy</b><i>JAN 09</i><i>In-Person</i></a>'''
        doc = page('mlhevents', event('CA',2027)+event('IN',2026)+event('IN',2027))
        rows, leads = official('mlhevents', doc, self.now)
        self.assertFalse(rows)
        self.assertEqual([l['url'] for l in leads], ['https://events.example/IN/2027'])

    def test_india_event_and_actual_application_cutoff(self):
        def event(country):
            data = {'@type':'EducationEvent','name':'Hardware Hackathon',
                    'location':{'name':'Goa','address':{'addressCountry':country}},
                    'offers':{'url':'https://apply.devfolio.co'}}
            html = f'''<script type="application/ld+json">{json.dumps(data)}</script>
                Registration Opens 18 Dec 2026, closes 31 Dec 2026, 11:59 pm (IST) Teams of 2 to 4'''
            return extract_detail('techsnap',page('techsnap',html),'','')
        self.assertIsNone(event('US'))
        row = event('IN')
        self.assertEqual((row['platform'],row['team'],row['deadline']), ('Devfolio','2 to 4','2026-12-31T18:29:00.000Z'))

    def test_event_date_is_not_a_registration_deadline(self):
        html = '''Registration open Register now → Format Online Hacking starts Jan 4, 2027 · 09:00 IST Team size 1 – 6'''
        row = extract_detail('hackindia',page('hackindia',html),'India AI Hackathon','')
        self.assertNotIn('deadline',row)
        self.assertEqual(row['until'],'2027-01-04T18:29:59.000Z')
        self.assertEqual(row['team'],'1 – 6')

    def test_only_follow_internal_details(self):
        doc = page('internshala','''<h2><a href="https://evil.example/a">New Hackathon</a></h2>
              <h2><a href="/event">New Hackathon</a></h2>''')
        self.assertEqual([k[0] for k in candidates('internshala',doc,self.now)],['https://internshala.com/event'])
        for bad in ['javascript:alert(1)','//x:y@example.com/foo','http://example.com','#form']:
            self.assertFalse(url_for(doc.url,bad))

    def test_mygov_mixed_archive_and_live_calls(self):
        def card(name, label):
            return f'''<div class="challenge_item">{label}<div class="chl-title"><a href="#">{name} Hackathon</a></div>
                      <a href="/event/{name}">View</a></div>'''
        doc = page('govchallenge',card('AI','SUBMISSION CLOSED')+card('Water','01/01/2026 - 15/12/2026')+
                   card('Rural','SUBMISSION OPEN 05/12/2026 - 05/01/2027'))
        rows, leads = official('govchallenge', doc, self.now)
        self.assertEqual([x['name'] for x in leads], ['Rural Hackathon'])
        self.assertFalse(rows)

    def test_shortlisted_teams_later_cutoff_is_not_open_registration(self):
        doc=page('nit','''Team Registration Closed. Student hackathon 2027·JAN 9-10
                  <a href="hackflyer2027.pdf">Flyer</a>Registration closes 25 Dec 2026 for shortlisted teams''')
        self.assertEqual(official('nit',doc,self.now),([],[]))

    def test_state_sponsored_entry_window(self):
        doc=page('lokguj','Lokmanya TechFest 2027 Ahmedabad, Gujarat GUJCOST Registration Starts: 1 January 2027 Registration Deadline: 14 January 2027')
        rows,_=official('lokguj',doc,self.now)
        self.assertEqual(rows[0]['governmentRole'],'Government-sponsored')
        self.assertEqual(rows[0]['team'],'2–4')
        self.assertEqual(rows[0]['opens'],'2027-01-01T00:00:00+05:30')
        self.assertIn('Satellite, Ahmedabad',rows[0]['venue'])
        self.assertIn('technology courses',rows[0]['eligibility'])
        self.assertEqual(rows[0]['dates'][0]['date'],'15–22 Jan 2027')
        self.assertFalse(official('lokguj',doc,parse_day('15 Jan 2027'))[0])

    def test_ssip_launched_does_not_imply_registration_open(self):
        doc=page('ssip','<table><tr><td><a href="https://sfic.co.in/">Seva First Innovation Challenge 2026</a></td><td>Launched</td></tr><tr><td><a href="/next">Next Gujarat Hackathon</a></td><td>Launched</td></tr></table>')
        rows,notices=official('ssip',doc,self.now)
        self.assertFalse(rows)
        self.assertEqual([x['name'] for x in notices],['Next Gujarat Hackathon · SSIP Gujarat'])


class StateCoverage(unittest.TestCase):
    now = datetime(2026, 12, 18, tzinfo=IST)

    def item(self, **overrides):
        base = {'type': 'hackathons', 'regn_open': 1, 'visibility': 'public', 'region': 'offline',
                'title': 'Build Bharat', 'organisation': {'name': 'NIT Agartala'},
                'seo_url': 'https://unstop.com/hackathons/build-bharat-1',
                'address_with_country_logo': {'city': 'Agartala', 'state': 'Tripura', 'country': {'iso': 'IN'}},
                'regnRequirements': {'end_regn_dt': '2027-01-10T23:59:00+05:30', 'min_team_size': 2, 'max_team_size': 4},
                'prizes': [{'cash': 50000, 'currencyCode': 'INR'}], 'isPaid': False}
        base.update(overrides)
        return base

    def test_state_names_and_cities(self):
        self.assertEqual(state_of('NCT of Delhi'), 'Delhi')
        self.assertEqual(state_of('', 'Hamirpur'), 'Himachal Pradesh')
        self.assertEqual(state_of('', 'Imphal'), 'Manipur')
        self.assertEqual(len(STATES), 36)

    def test_unstop_rows_keep_state_team_and_prize(self):
        [row] = unstop_rows({'data': {'data': [self.item()]}}, 'https://unstop.com/api', self.now)
        self.assertEqual((row['region'], row['city'], row['team'], row['platform']), ('Tripura', 'Agartala', '2–4', 'Unstop'))
        self.assertEqual(row['prize'], '₹50,000 in prizes')
        self.assertEqual(row['category'], 'College')

    def test_unstop_rows_skip_closed_foreign_and_unplaced(self):
        closed = self.item(regnRequirements={'end_regn_dt': '2026-12-01T00:00:00+05:30'})
        abroad = self.item(address_with_country_logo={'city': 'Dubai', 'country': {'iso': 'AE'}})
        nowhere = self.item(address_with_country_logo=None)
        online = self.item(address_with_country_logo=None, region='online')
        rows = list(unstop_rows({'data': {'data': [closed, abroad, nowhere, online]}}, 'https://unstop.com/api', self.now))
        self.assertEqual([r['mode'] for r in rows], ['Online'])
        self.assertEqual(rows[0]['region'], '')

    def test_unstop_competitions_need_a_build_event_or_a_public_host(self):
        def entry(title, host):
            return self.item(type='competitions', title=title, organisation={'name': host})
        payload = {'data': {'data': [entry('Startup Buildathon', 'IIM Kozhikode'), entry('Brand Challenge', 'IIM Kozhikode'),
                                     entry('Road Safety Challenge', 'Kerala Police')]}}
        self.assertEqual([r['title'] for r in unstop_rows(payload, 'https://unstop.com/api', self.now)], ['Startup Buildathon', 'Road Safety Challenge'])


class TechSnapPages(unittest.TestCase):
    def read(self, text, **event):
        item = {'@type': 'EducationEvent', 'name': 'City Hackathon', 'startDate': '2027-01-03T08:30:00+05:30', 'organizer': {'name': 'GDG Kanpur'}, **event}
        ld = f'<script type="application/ld+json">{json.dumps({"@graph": [item]})}</script>' if event else ''
        return extract_detail('techsnap', page('techsnap', ld+text), '', '')

    def place(self, city):
        return {'@type': 'Place', 'name': city, 'address': {'addressLocality': city, 'addressCountry': 'IN'}}

    def test_an_event_without_a_closing_date_keeps_its_day(self):
        row = self.read('', offers={'url': 'https://lu.ma/kanpur'}, location=self.place('Kanpur'))
        self.assertEqual((row['url'], row['until'], row['region']), ('https://luma.com/kanpur', '2027-01-03T03:00:00.000Z', 'Uttar Pradesh'))
        self.assertNotIn('deadline', row)
        self.assertIsNone(self.read('', offers={'url': 'https://luma.com/austin'}, organizer={'name': 'n8n community in Austin'}, location=self.place('Lazarus Brewing Co.')))
        self.assertIsNone(self.read('', offers={'url': 'https://unstop.com/hackathons/a-123456'}, location=self.place('Kanpur')))

    def test_a_hybrid_event_uses_its_venue(self):
        row = self.read('Registration Opens 1 Dec 2026, 12:00 am , closes 30 Dec 2026, 11:59 pm (IST) Teams of 4 to 1', offers={'url': 'https://unstop.com/hackathons/a-123456'},
                        location=[{'@type': 'VirtualLocation', 'url': 'https://unstop.com/hackathons/a-123456'}, self.place('Pune')])
        self.assertEqual((row['mode'], row['city'], row['region'], row['team']), ('Hybrid', 'Pune', 'Maharashtra', ''))

    def test_the_full_list_adds_only_upcoming_hackathons(self):
        links = ''.join(f'<li><a href="/hackathons/{slug}">{name}</a> {when}</li>' for slug, name, when in [
            ('deccan-aaaaaaaa', 'Hack the Deccan', '30 Jan 2027'), ('old-bbbbbbbb', 'Old Hackathon', '3 Nov 2026'), ('quiz-cccccccc', 'Brand Relay', '30 Jan 2027'), ('ieee-dddddddd', 'HackIEEE', '')])
        def found(path):
            doc = HtmlResponse('https://techsnap.in'+path, body=links.encode(), encoding='utf8')
            return [title for _, title, _ in candidates('techsnap', doc, parse_day('18 Dec 2026'))]
        self.assertEqual(found('/hackathons'), ['Hack the Deccan', 'HackIEEE'])
        self.assertEqual(found('/hackathons/open-now'), ['Hack the Deccan', 'Old Hackathon', 'Brand Relay', 'HackIEEE'])

    def test_a_page_with_text_only(self):
        text = """Home / Hackathons / Bhopal / <h1>Innovators Hackathon</h1> Applications close on 31 Dec 2026 Teams of 1 to 3 . Open to: All
            Organised by Code Crate Free to attend <a href="https://unstop.com/hackathons/innovators-1868991">Register</a>"""
        row = self.read(text)
        self.assertEqual((row['org'], row['city'], row['region'], row['team'], row['fee']), ('Code Crate', 'Bhopal', 'Madhya Pradesh', '1 to 3', 'Free'))


class OdooEvents(unittest.TestCase):
    def test_open_campus_hackathons_only(self):
        def card(name, extra='', country='India'):
            return f'''<a href="/event/{name.lower().replace(' ', '-')}/register"><meta itemprop="startDate" content="2027-02-06T01:30:00"><b>In Person</b>
                <span itemprop="name">{name}</span><i itemprop="addressLocality">Ahmedabad</i><i itemprop="addressCountry">{country}</i>{extra}</a>'''
        doc = page('odoo', card('Campus Hackathon')+card('Lucknow Hackathon', 'Registrations Closed')+card('Odoo Workshop')+card('Dhaka Hackathon', country='Bangladesh'))
        [row] = odoo_rows(doc, parse_day('18 Dec 2026'))
        self.assertEqual((row['title'], row['city'], row['region'], row['until']), ('Campus Hackathon', 'Ahmedabad', 'Gujarat', '2027-02-06T01:30:00.000Z'))
        self.assertEqual(row['url'], 'https://hackathon.odoo.com/event/campus-hackathon/register')


class GovernmentSources(unittest.TestCase):
    now = parse_day('18 Dec 2026')

    def test_an_agency_must_run_or_back_the_event(self):
        self.assertEqual(public_body('It is hosted by the District Administration of Kanniyakumari with StartupTN.'), 'District Administration of Kanniyakumari')
        self.assertEqual(public_body('Organised by the college in association with Pune Metro.'), 'Pune Metro')
        for other in ['The institute is approved by AICTE and recognised by the Government of India.',
                      'Organised by the Department of Computer Science, City College.', 'Build tools for Indian Railways passengers.']:
            self.assertEqual(public_body(other), '')

    def contest(self, key, card, about, title='Civic Hackathon'):
        html = f'<h1>{title}</h1><span>Host College</span><a id="participate-register-btn">Join</a>{card} 📌 About the Event {about} Interested? Sign-up'
        return extract_detail(key, page(key, html), title, title+' Host College '+card)

    def test_internshala_uses_the_registration_date_not_the_final(self):
        card = '📅 27 Dec 2026 | 🌐 Online | 🏷️ Free 💵 ₹50,000'
        row = self.contest('internshala', card, 'A hackathon. Team Size: Individual participation or teams of up to 4 members')
        self.assertEqual((row['deadline'], row['team'], row['prize']), ('2026-12-27T18:29:59.000Z', '1–4', '₹50,000'))
        self.assertIn('Confirm', row['note'])
        past = self.contest('internshala', card, 'A hackathon. Registration & Initial Idea Submission Deadline: 5 October 2026')
        self.assertLess(past['deadline'], '2026-12-18')
        later = self.contest('internshala', card, 'January 20, 2027: Registration Deadline January 23, 2027: Session')
        self.assertEqual(later['deadline'], '2026-12-27T18:29:59.000Z')
        self.assertIsNone(self.contest('internshala', '📅 27 Dec 2026 | 🌐 Online | 🏷️ Free 💵 $5,000', 'A hackathon open worldwide.'))

    def test_only_government_contests_leave_the_general_list(self):
        card = '📅 18 Jan 2027 | 🌐 Online | 🏷️ Free 💵 ₹5,00,000'
        row = self.contest('internshalagov', card, 'Launched under the ISEA project.', 'Cyber Challenge')
        self.assertEqual((row['category'], row['agency']), ('Government', 'ISEA'))
        self.assertIsNone(self.contest('internshalagov', card, 'Organised by a private club.', 'Go Kart Challenge'))

    def test_startupgrants_keeps_open_public_challenges(self):
        def call(title, provider, close):
            return extract_detail('startupgrants', page('startupgrants', f'''<h1>{title}</h1> Provider {provider} Application deadline {close} Eligible stage Idea
                About this competition Teams solve problems. Organizers {provider}'''), '', '')
        row = call('SpaceTech Challenge', 'Department of Science & Technology, Government of Gujarat', '3d — 28 Dec 2026')
        self.assertEqual((row['category'], row['region'], row['deadline'][:10]), ('Government', 'Gujarat', '2026-12-28'))
        self.assertIsNone(call('SpaceTech Challenge', 'Government of Gujarat', 'Closed'))
        self.assertIsNone(call('Brand Challenge', 'Private Fund', '3d — 28 Dec 2026'))

    def test_aikosh_open_challenges_use_india_time(self):
        items = [{'id': str(n)*8+'-aaaa-aaaa-aaaa-'+'b'*12, 'name': name, 'endDate': end, 'orgName': 'IndiaAI', 'tags': []}
                 for n, (name, end) in enumerate([('Cancer AI Challenge', '2027-01-15T23:55:04.196Z'), ('Old Challenge', '2026-03-02T11:55:04.196Z')])]
        state = json.dumps({'1': {'b': {'data': {'total': 2, 'data': items}}}, '2': {'b': 'svg'}, '3': 'text'})
        doc = page('aikosh', f'<script type="application/json">{state}</script> Competitions Prize Pool ₹12 Cr')
        [(item, end)] = aikosh_open(doc, self.now)
        row = aikosh_row(doc, item, end)
        self.assertEqual((row['deadline'][:16], row['prize'], row['category']), ('2027-01-15T18:25', '₹12 Cr pool', 'Government'))


class PosterFeeds(unittest.TestCase):
    """Feeds that carry the organizer's artwork. Fixtures are cut down from the public responses."""
    now = parse_day('18 Dec 2026')

    def devfolio(self, **changes):
        return {'name': 'Binary v3', 'slug': 'binary-v3', 'type': 'HACKATHON', 'private': False, 'country': 'India', 'state': 'West Bengal', 'city': 'Kalyani',
                'location': 'Kalyani Government Engineering College, Kalyani', 'timezone': 'Asia/Kolkata', 'is_online': False, 'team_min': 2, 'team_size': 4,
                'starts_at': '2027-02-20T03:30:00+00:00', 'ends_at': '2027-02-21T12:30:00+00:00', 'cover_img': 'https://assets.devfolio.co/cover.png',
                'hackathon_setting': {'reg_starts_at': '2026-12-01T00:00:00+00:00', 'reg_ends_at': '2027-02-10T18:29:00+00:00'}, **changes}

    def test_devfolio_keeps_indian_events_with_an_open_window(self):
        ended = {'reg_ends_at': '2026-12-01T00:00:00+00:00'}
        rows = list(devfolio_rows({'result': [self.devfolio(), self.devfolio(country='Pakistan'), self.devfolio(country=None, timezone='Asia/Karachi'),
                                              self.devfolio(private=True), self.devfolio(hackathon_setting=ended)]}, self.now))
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual((row['url'], row['region'], row['team'], row['org']),
                         ('https://binary-v3.devfolio.co/', 'West Bengal', '2–4', 'Kalyani Government Engineering College'))
        self.assertEqual(row['poster'], 'https://assets.devfolio.co/cover.png')
        self.assertEqual(row['eventDates'], '20 Feb – 21 Feb 2027')

    def test_luma_start_time_is_not_a_deadline(self):
        def entry(name, country='IN', **event):
            return {'event': {'name': name, 'url': 'abc', 'start_at': '2027-01-09T04:30:00Z', 'end_at': '2027-01-09T14:30:00Z', 'timezone': 'Asia/Kolkata',
                              'cover_url': 'https://images.lumacdn.com/uploads/a.png', 'location_type': 'offline',
                              'geo_address_info': {'city': 'Bengaluru', 'region': 'Karnataka', 'country_code': country}, **event}, 'registration_availability': 'open'}
        rows = list(luma_rows({'entries': [entry('Agents Hackathon'), entry('Agents Hackathon', 'US'), entry('Hackathon prep workshop'), entry('Design talk')]}, self.now))
        self.assertEqual(len(rows), 1)
        self.assertNotIn('deadline', {k for k, v in rows[0].items() if v})
        self.assertTrue(rows[0]['until'].startswith('2027-01-09'))
        self.assertIn('width=1400', rows[0]['poster'])

    def test_json_ld_directories(self):
        def event(name, end, **extra):
            return {'@type': 'Event', 'name': name, 'startDate': '2026-12-01', 'endDate': end, 'url': 'https://reskilll.com/hack/' + name.replace(' ', ''),
                    'image': ['https://reskilll.com/a.jpg'], 'location': {'@type': 'Place', 'name': 'Indore, Madhya Pradesh'}, **extra}
        data = {'@type': 'ItemList', 'itemListElement': [{'item': event('MIT India Hackathon', '2027-01-29')}, {'item': event('Old Hackathon', '2026-12-10')},
                                                         {'item': event('Sales case study', '2027-02-01')}]}
        doc = page('reskilll', '<script type="application/ld+json">'+json.dumps(data)+'</script>')
        rows = list(itemlist_rows('reskilll', doc, self.now))
        self.assertEqual([(r['title'], r['region'], r['poster']) for r in rows], [('MIT India Hackathon', 'Madhya Pradesh', 'https://reskilll.com/a.jpg')])

    def test_eventopia_sitemap_and_poster_page(self):
        def loc(slug, edited):
            return f'<url><loc>https://eventopia.in/event/{slug}</loc><lastmod>{edited}</lastmod></url>'
        body = loc('innerve-hack-2027-01-29-68n', '2026-10-01T00:00:00Z')+loc('old-hack-2026-02-01-abc', '2026-02-01T00:00:00Z')+\
            loc('fresh-hackathon', '2026-12-10T00:00:00Z')+loc('stale-hackathon', '2026-06-01T00:00:00Z')+loc('dance-night', '2026-12-10T00:00:00Z')
        self.assertEqual({u.rsplit('/', 1)[1] for u in eventopia_links(body, self.now)}, {'innerve-hack-2027-01-29-68n', 'fresh-hackathon'})
        data = {'@type': 'Event', 'name': 'Makeathon 9.0', 'startDate': '2027-01-29', 'image': 'https://res.cloudinary.com/poster.webp',
                'eventAttendanceMode': 'https://schema.org/OfflineEventAttendanceMode',
                'location': {'@type': 'Place', 'name': 'Thapar Institute of Engineering, Patiala', 'address': {'addressLocality': 'Patiala', 'addressRegion': 'Punjab', 'addressCountry': 'IN'}}}
        html = '<script type="application/ld+json">'+json.dumps(data)+'</script><p>Hackathon Applications open</p><p>Register by 15 Jan 2027</p>'
        row = eventopia_event(page('eventopia', html), self.now)
        self.assertEqual((row['region'], row['deadline'], row['poster']), ('Punjab', '2027-01-15T18:29:59.000Z', 'https://res.cloudinary.com/poster.webp'))
        self.assertIsNone(eventopia_event(page('eventopia', html.replace('Applications open', 'Applications closed')), self.now))

    def test_hackerearth_needs_an_india_mention(self):
        def item(description):
            return {'title': 'Patram Hackathon', 'description': description, 'url': 'https://www.hackerearth.com/challenges/hackathon/patram/', 'status': 'ONGOING',
                    'end_utc_tz': '2026-12-28T18:29:00+00:00', 'cover_image': 'https://media.example.org/cover.png'}
        rows = list(hackerearth_rows({'response': [item('Build document AI for India.'), item('Build document AI.')]}, self.now))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['poster'], 'https://media.example.org/cover.png')

    def test_decorative_letters_become_searchable(self):
        self.assertEqual(plain('𝐇𝐀𝐂𝐊 ₹1,00,000 – 2.O'), 'HACK ₹1,00,000 – 2.O')
