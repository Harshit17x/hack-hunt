# HackHunt India

[Open HackHunt](http://127.0.0.1:4173/) to search Indian hackathons without an account. Choose **Company** or **Government**, or combine organizer, mode, city, deadline, fee, platform, registration status and team size under **Filters**. A team of three matches both fixed teams of three and ranges that include three. Select one for solo entry. Missing sizes stay out of size-filtered results.

Cards show the organizer, registration platform, published team size, mode and available prize and deadline details. Open a card to see eligibility, the host domain, recent check results, official notices and any additional registration steps. Confirm dates and eligibility with the organizer before you apply. The app never signs you in to a third party or submits an application.

## Run locally

Use Node.js 22.18+ on the 22.x line or Node.js 24.2+ and npm. From the project folder, run these commands on a fresh checkout.

```sh
npm ci
npm start
```

The three interactive collectors require Google Chrome or the Chromium build for the installed Playwright Core version. They open isolated headless sessions with no saved profile. The rest of the app still runs if a browser is unavailable.

For subsequent starts, use `npm start`. The server listens on the loopback interface. Set `PORT` before starting to change the port. Stop it with Ctrl+C.

The server refreshes enabled sources and registration links **every six hours while running**. A browser tab can be closed. If the computer sleeps or the server stops, overdue checks resume on wake or next start. No background service is installed. Select **Sources** for the last cycle and next refresh in IST. **Check for updates** picks up due work, including retries of unavailable sources after ten minutes. Previously successful listings are retained through temporary source failures. Expired entries drop out by date.

Bookmarks, theme and motion preferences use local browser storage. Use the moon or sun button to switch themes and the pause button to freeze movement. The initial motion setting follows the device’s reduced-motion preference. Fonts and artwork are bundled locally.

## Coverage

The [original register](sources.csv) contains 36 planned sources. **Sources** shows the collection method and current status for each one, plus four additional sources. Counts can overlap when several sites mention the same event.

| Method | Coverage |
| --- | --- |
| Feeds and event pages | [Brabble](https://brabble.ai/hackathons) supplies its [calendar](https://brabble.ai/feed/hackathons.ics), mode-specific pages and platform listings for Unstop, Devpost, Devfolio, HackerEarth, MLH, DoraHacks and ETHGlobal. Unstop details are checked against the public event pages. [Hack Club](https://hackathons.hackclub.com/), [MyGov](https://innovateindia.mygov.in/), [Open Government Data](https://event.data.gov.in/) and [Kerala Startup Mission](https://startupmission.kerala.gov.in/events) have dedicated collectors. |
| Directories | [TechGig](https://techgig.com/hackathons) lists live competitions. The [Union](https://igod.gov.in/ug/categories) and [state and UT](https://igod.gov.in/sg/states) directories surface official links for further review. The app does not crawl every organization in those directories. |
| Monitors | Public pages from agencies, companies, public institutions and IITs are scanned for relevant announcements. A matching link may appear as a notice to review. A dated application call must meet additional criteria before it becomes an event card. |
| JavaScript directories | [Hack2skill](https://hack2skill.com/hackathons-listing) and [BHASHINI](https://bhashini.gov.in/hackathon) supply public event links. The collector checks up to 12 distinct detail pages per directory per cycle. [Rajasthan iStart](https://istart.rajasthan.gov.in/events) loads its public event list using its own page request. The app checks recent notices for future hackathons. These checks cover the initial displayed results and can miss additional pages. |
| Fallback monitors | [Unstop’s HackWithInfy guide](https://unstop.com/blog/hackwithinfy/amp) and [Talentd](https://www.talentd.in/articles/hackwithinfy) track the Infosys programme. [Just Ahmedabad’s article index](https://www.justahmedabad.com/sitemap.xml) and [regional reporting](https://www.justahmedabad.com/section/city/gujarat-incubator-closes-extended-applications-for-statewide-innovation-challenge) track Gujarat STBI. News, forecasts and historical closure reports can produce leads only. The official sources are retried independently. |
| Indirect discovery | The app looks for public [LinkedIn](https://www.linkedin.com/help/linkedin/answer/a1341387) announcement URLs in partner pages. It does not sign in or scrape LinkedIn. An optional [Brave Search API](https://api-dashboard.search.brave.com/api-reference/web/search/get) query can add indexed public post links when the server starts with `BRAVE_SEARCH_API_KEY` configured. No key is included or required for the default partner scan. These references are leads for manual review. |
| Additional | [National Supercomputing Mission](https://nsmindia.in/human-resource-development/nsm-ai-for-science-hackathon-2027/), [Madhya Pradesh Urban Growth Conclave](https://ugconclave.mp.gov.in/hackathon/hackathon-inauguration.html), [The Hartford India and T-Hub](https://www.t-hub.co/hartford-hackathon) and [MY Bharat](https://mybharat.gov.in/pages/hack-for-social-cause) cover specific programmes or notices. |

On 18 December 2026 the local checks for [Gujarat STBI](https://www.stbi.gujarat.gov.in/Index.aspx?MenuId=111&Redirect=5) and [Infosys](https://www.infosys.com/careers/hackwithinfy.html) failed with DNS resolution and HTTP 403 respectively. Manual review found a 13 December 2026 extended deadline for Hack The Hurdle and a November 2026 final for HackWithInfy. Both remain in the source register for future checks.

India matches use venue, edition, organizer and campus clues. Online eligibility needs confirmation. The feed has upstream limits, monitor coverage depends on the text published on each page, and restricted or unindexed announcements can be missed. **Registration listed** includes advertised entry routes and active screening rounds. The app groups unclear or conflicting application steps under **Check before applying**. A live event with no precise application deadline shows **Check dates**. An event end date alone never becomes an application deadline.

## Registration checks

Download the [current CSV report](http://127.0.0.1:4173/api/registration-links.csv) from **Sources**. It includes the event, platform, team size when known, application URL, HTTP status where available, link outcome, overall event status and check time in UTC. The report includes the primary and alternate destinations from current candidates. Known broken or closed links are hidden from the live cards. Sign-in, site restrictions and inconclusive responses are flagged separately.

Use **Filters → Registration status** to distinguish the evidence for each event.

| Status | Evidence |
| --- | --- |
| Form visible | Public form with an active first step. Later screens, payment and final acceptance remain untested. |
| Apply button visible | The event page shows an enabled application control. Devfolio uses published start and end times. TechGig must show an open first-round screening. |
| Registration listed | The platform advertises entry. For Unstop, the Register link must match the event ID and have a future registration deadline. Automatic checks stop before the restricted registration route. |
| Sign-in required | An account or sign-up step blocks further public checks. |
| Check manually | Includes restrictions, requests that failed, stale checks and [Devpost](https://info.devpost.com/legal/terms-of-service-1) header-only checks. A blocked request may have no HTTP status. |
| Broken application step or conflicting dates | A usable landing page can still lead to a missing event or disagree with its form. Check with the organizer. |

The report retains inactive destinations from current candidate listings. Closed directory calls are listed separately under **Sources**. Neither form submission nor payment is attempted. An event-level warning takes precedence over an active-looking button on one of its pages.

## Development

- `npm test` runs collector, link, cache, schedule, API and DOM tests without contacting external sites.
- `npm run build` bundles the UI, illustrations and fonts into `dist/`.
- With the server stopped, `npm run scrape` updates due sources and `npm run audit-links` checks pending or stale destinations. `npm run scrape -- --retry` retries failed sources. Use `npm run audit-links -- --force` to recheck all current destinations. The running app uses an in-memory copy of the caches.
- Listings and checks are stored under `.cache/` and excluded from Git. The Union directory and IndiaAI checks use the system `curl` command with TLS verification.
- See [the project plan](PLAN.md) for the original roadmap and [artwork notes](ART.md) for illustration credits and generation prompts.
