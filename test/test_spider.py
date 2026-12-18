import json
import unittest
from scrapy.http import HtmlResponse
from india_spider import SITES, candidates, extract_detail, official, parse_day, url_for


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
