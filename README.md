# HackHunt India

[Open HackHunt](http://127.0.0.1:4173/) to search Indian hackathons immediately. No account is required. Share a direct link to [Government](http://127.0.0.1:4173/#government), [Gujarat](http://127.0.0.1:4173/#gujarat) or [all listings](http://127.0.0.1:4173/#events).

The page leads with pictures. A side panel holds the main views and states, and the bar on top has search, notices, community posts and saved events. The banner rotates through posters of the biggest prizes. Below it, a strip of bars shows how many hackathons close on each of the next 14 days. Select a bar to see that day.

Each card shows the poster, last date, place, name and prize. Hackathons without a poster get a plain card with the organizer, team size, entry fee and platform instead. Select a card for the full poster and every other fact. On a phone, the sections move to the bottom of the screen and the side panel opens from the menu button.

**Solo** lists hackathons that accept one person, and **Team** lists those that accept two or more. A hackathon for 1–4 people is in both. Hackathons that publish no team size are in neither.

Prizes are the organizer’s own figures. The banner skips claims of ₹1 crore or more unless a government body or company makes them.

**Government** separates agency-led events from partnerships and sponsorships. Its **IIT & NIT events** tab shows public campus listings separately. **Gujarat** includes both state programmes and local campus events. Check **Closed calls** for previous deadlines, including Gujarat STBI’s HackTheHurdle and SSIP’s Seva First. These records have links to the notices and no application button.

Use **Filters** to combine organizer, mode, region, city, deadline, fee, platform, registration status and team size. A team of three matches both fixed teams of three and ranges that include three. Select one for solo entry. Missing sizes stay out of size-filtered results.

Open a card to see the organizer, team size, entry fee, eligibility, registration platform, venue, entry instructions, round dates when published, recent check results, official notices and any additional registration steps. Confirm dates and eligibility with the organizer before you apply. The app never signs you in to a third party or submits an application.

Open **Notices** to browse public calls, campus announcements and links from directories. The government directory has separate menus for state and UT portals and central agencies. **Community** separates public discussions from registration evidence. Use the network filters there or search across posts by keyword. A matched post links to the corresponding event details.

## Run locally

Use Node.js 22.18+ on the 22.x line or Node.js 24.2+ and npm. Scrapy also needs Python with venv and pip. The tested setup uses Python 3.14 on macOS. From the project folder, run these commands on a fresh checkout.

```sh
npm ci
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm start
```

The three interactive collectors require Google Chrome or the Chromium build for the installed Playwright Core version. They open isolated headless sessions with no saved profile. The rest of the app still runs if a browser is unavailable.

For subsequent starts, use `npm start`. The server listens on the loopback interface. Set `PORT` before starting to change the port. Stop it with Ctrl+C.

The server fetches every enabled source **every 30 minutes while running**, and an open page updates itself. A new registration link is checked at once and rechecked every six hours. A page about one event is also read again after six hours, so each cycle only opens what is new. A browser tab can be closed. If the computer sleeps or the server stops, overdue checks resume on wake or next start. No background service is installed. The hosted site is refreshed **every hour** by a [GitHub Action](.github/workflows/refresh.yml), which needs a `BLOB_READ_WRITE_TOKEN` repository secret. Select **Sources** for the last cycle and next refresh in IST. **Check for updates** picks up due work, including retries of unavailable sources after ten minutes. Previously successful listings are retained through temporary source failures. Expired entries drop out by date.

Bookmarks, theme and motion preferences use local browser storage. The button at the bottom of the side panel switches the dark theme. The pause button beside the banner posters stops the movement, which starts paused if your system asks for reduced motion. Fonts and artwork are bundled locally.

## Posters

Posters come from the artwork field in each platform’s public feed or from the event page. The server downloads each one once, checks that it is a real image, and saves two WebP copies under `.cache/posters/`. The page loads only these local copies, so browsing sends nothing to the image hosts. Copies are removed about a month after an event leaves the listings.

An event shows a poster only when the organizer uploaded one. These are ignored:

- Cards that Unstop, Brabble, TechSnap and StartupGrants generate from the event name.
- Default and site-wide share images.
- Any picture used by four or more different events.

Events without a poster get a plain card with no picture. Posters belong to their organizers.

## Coverage

The [original register](sources.csv) contains 36 planned sources. **Sources** shows the collection method and current status for each one, plus 55 additional sources. A source can be a programme, directory, social channel or alternative listing page. Several rely on the same underlying hosts. Counts can overlap when several sites mention the same event.

| Method | Coverage |
| --- | --- |
| Feeds and event pages | [Brabble](https://brabble.ai/hackathons) supplies its [calendar](https://brabble.ai/feed/hackathons.ics), mode-specific pages and platform listings for Unstop, Devpost, Devfolio, HackerEarth, MLH, DoraHacks and ETHGlobal. Unstop details are checked against the public event pages. [Hack Club](https://hackathons.hackclub.com/), [MyGov](https://innovateindia.mygov.in/), [Open Government Data](https://event.data.gov.in/) and [Kerala Startup Mission](https://startupmission.kerala.gov.in/events) have dedicated collectors. |
| Directories | [TechGig](https://techgig.com/hackathons) lists live competitions. The [Union](https://igod.gov.in/ug/categories) and [state and UT](https://igod.gov.in/sg/states) directories surface official links for further review. The app does not crawl every organization in those directories. |
| Monitors | Public pages from agencies, companies, public institutions and IITs are scanned for relevant announcements. A matching link may appear as a notice to review. A dated application call must meet additional criteria before it becomes an event card. |
| Platform feeds | Public listing feeds from [Unstop](https://unstop.com/hackathons), [Devfolio](https://devfolio.co/hackathons), [Luma](https://luma.com/discover) and [HackerEarth](https://www.hackerearth.com/challenges/hackathon/), and event pages from [Eventopia](https://eventopia.in/browse), [KnowAFest](https://www.knowafest.com/events?category=Hackathons&country=India&event_status=upcoming), [Reskilll](https://reskilll.com/discover) and [Where U Elevate](https://whereuelevate.com/drills). Events outside India are dropped. Luma gives a start time but no closing date, so those events show **Check dates**. The same event on two sites becomes one listing when the name matches and the state or closing day agrees. |
| JavaScript directories | [Hack2skill](https://hack2skill.com/hackathons-listing) and [BHASHINI](https://bhashini.gov.in/hackathon) supply public event links. The collector checks up to 12 distinct detail pages per directory per cycle. [Rajasthan iStart](https://istart.rajasthan.gov.in/events) loads its public event list using its own page request. The app checks recent notices for future hackathons. These checks cover the initial displayed results and can miss additional pages. |
| Fallback monitors | [Unstop’s HackWithInfy guide](https://unstop.com/blog/hackwithinfy/amp) and [Talentd](https://www.talentd.in/articles/hackwithinfy) track the Infosys programme. [Just Ahmedabad’s article index](https://www.justahmedabad.com/sitemap.xml) and [regional reporting](https://www.justahmedabad.com/section/city/gujarat-incubator-closes-extended-applications-for-statewide-innovation-challenge) track Gujarat STBI. News, forecasts and historical closure reports can produce leads only. The official sources are retried independently. |
| Scrapy | The [Scrapy registry](scrapy-sources.json) covers 25 government portals including [SSIP Gujarat](https://www.ssipgujarat.in/hackathon.php), three campus pages, seventeen listing sites and four programmes. These include [Lokmanya TechFest via Internshala](https://internshala.com/competitions/lokmanya-techfest-2027-hackathon/), [Tamil Nadu Police via Eventopia](https://eventopia.in/event/tn-police-hackathon-2026-2027-01-29-r04) and [AID Nagpur’s Junction](https://junction2027.aidnagpur.in/). Junction was found through [a public organizer post](https://www.reddit.com/r/nagpur/comments/1y67hf7/vidarbhas_first_metro_hackathon/) and checked against [Polyground](https://polyground.app/events/junction2027). The collector uses HTTPS, robots.txt and per-host delays. It follows a limited number of same-host detail links per directory, from 10 up to 120 on Internshala, and checks other pages for notices.
| Government challenges | [AIKosh](https://aikosh.indiaai.gov.in/home/competitions/all) lists the IndiaAI Mission’s own competitions. [Internshala contests](https://internshala.com/competitions/contests/) and [StartupGrants India](https://www.startupgrantsindia.com/competitions) are read for open calls that name a public body as organizer or backer. Unstop competitions are kept when the title is a hackathon or buildathon, or the host is a public body. A date that only the directory gives carries a note to confirm it with the organizer. | A notice or event start date alone cannot establish a registration deadline. |
| Community | Partner links and expiring, manually reviewed references are available without credentials. The original LinkedIn register entry and the added Reddit and X channels can also use optional search providers. Social results remain leads until the organizer has been independently checked. |
| Additional | [National Supercomputing Mission](https://nsmindia.in/human-resource-development/nsm-ai-for-science-hackathon-2027/), [Madhya Pradesh Urban Growth Conclave](https://ugconclave.mp.gov.in/hackathon/hackathon-inauguration.html), [The Hartford India and T-Hub](https://www.t-hub.co/hartford-hackathon) and [MY Bharat](https://mybharat.gov.in/pages/hack-for-social-cause) cover specific programmes or notices. |

On 18 December 2026 the local checks for [Gujarat STBI](https://www.stbi.gujarat.gov.in/Index.aspx?MenuId=111&Redirect=5) and [Infosys](https://www.infosys.com/careers/hackwithinfy.html) failed with DNS resolution and HTTP 403 respectively. Manual review found a 13 December 2026 extended deadline for Hack The Hurdle and a November 2026 final for HackWithInfy. Both remain in the source register for future checks.

India matches use venue, edition, organizer and campus clues. Online eligibility needs confirmation. The feed has upstream limits, monitor coverage depends on the text published on each page, and restricted or unindexed announcements can be missed. **Registration listed** includes advertised entry routes and active screening rounds. The app groups unclear or conflicting application steps under **Check before applying**. A live event with no precise application deadline shows **Check dates**. An event end date alone never becomes an application deadline.

## Registration checks

Download the [current CSV report](http://127.0.0.1:4173/api/registration-links.csv) from **Sources**. It includes the event, platform, team size when known, application URL, HTTP status where available, link outcome, overall event status and check time in UTC. The report includes the primary and alternate destinations from current candidates. Known broken or closed links are hidden from the live cards. Sign-in, site restrictions and inconclusive responses are flagged separately.

Use **Filters → Registration status** to distinguish the evidence for each event.

| Status | Evidence |
| --- | --- |
| Opens later | The organizer has announced a future registration window. Check back on the opening date. |
| Form visible | Public form with an active first step. Later screens, payment and final acceptance remain untested. |
| Apply button visible | The event page shows an enabled application control. Devfolio uses published start and end times. TechGig must show an open first-round screening. |
| Registration listed | The platform advertises entry. On HackIndia the page can list registration while its interactive button still needs browser confirmation. For Unstop, the Register link must match the event ID and have a future registration deadline. Automatic checks stop before the restricted registration route. |
| Sign-in required | An account or sign-up step blocks further public checks. |
| Check manually | Includes restrictions, requests that failed, stale checks and [Devpost](https://info.devpost.com/legal/terms-of-service-1) header-only checks. A blocked request may have no HTTP status. |
| Broken application step or conflicting dates | A usable landing page can still lead to a missing event or disagree with its form. Check with the organizer. |

The report retains inactive destinations from current candidate listings. Closed directory calls appear under **Sources**. Selected government archives are also available under **Closed calls**. Neither form submission nor payment is attempted. An event-level warning takes precedence over an active-looking button on one of its pages.

## Optional social search

The server reads process environment variables. Use your own permitted API access and keep tokens out of the repository. The panel works with no accounts or API keys. An empty channel means no matching references were found in the enabled sources.

- `BRAVE_SEARCH_API_KEY` enables [Brave Search](https://api-dashboard.search.brave.com/api-reference/web/search/get) for recently indexed public posts on LinkedIn, Reddit and X. The app does not automate LinkedIn browsing or sign in.
- `REDDIT_ACCESS_TOKEN` enables [Reddit search](https://www.reddit.com/dev/api/#GET_search) using a valid OAuth access token. This app does not renew tokens.
- `X_BEARER_TOKEN` enables [X recent post search](https://docs.x.com/x-api/posts/search-recent-posts) with an authorized bearer token. Provider limits and charges can apply.

Newly enabled searches run on the next cycle. To check immediately with the server stopped, run `npm run scrape -- reddit x linkedin` with the variables present, then restart with the same environment. **Sources** indicates which channels have indirect coverage. The public search links in Community open a separate web search. Search results can be incomplete or outdated. An enabled registration control does not guarantee eligibility or successful submission.

## Development

- `.venv/bin/python -m unittest discover -s test` runs the offline Scrapy parser tests. `.venv/bin/python india_spider.py govchallenge mlhevents` prints a live JSON preview for the specified registry keys without updating the panel.
- `npm test` runs collector, link, cache, schedule, API and DOM tests without contacting external sites.
- `npm run build` bundles the UI, artwork and fonts into `dist/`.
- With the server stopped, `npm run scrape` updates due sources and `npm run audit-links` checks pending or stale destinations. `npm run scrape -- --retry` retries failed sources. Use `npm run audit-links -- --force` to recheck all current destinations. The running app uses an in-memory copy of the caches.
- Listings, checks and posters are stored under `.cache/` and excluded from Git. The Union directory and IndiaAI checks use the system `curl` command with TLS verification.
- See [the project plan](PLAN.md) for the original roadmap and [artwork notes](ART.md) for the current design and the earlier illustrations.
