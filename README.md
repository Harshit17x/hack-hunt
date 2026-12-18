# HackHunt India

A local hackathon finder with original manga illustrations. Search by title, organizer, college or city. Use **Government** for government opportunities, or **Filters** to combine organizer type, mode, location, platform, deadline, solo participation and free entry. Open any card to see its available details and registration links.

## Run locally

Use Node.js 22.18+ on the 22.x line, or 24.2+ and npm. From the project folder run the following on a fresh checkout.

```sh
npm ci
npm start
```

Open [HackHunt](http://127.0.0.1:4173/). On later starts only `npm start` is needed. The HTTP server listens on the loopback interface. Set `PORT` before starting to use a different port. Stop the process with Ctrl+C. Automatic updates run while this server is running.

No account, API key or database setup is required. Bookmarks and animation preferences stay in this browser's local storage. Registration goes to a third party and can require an account there. The panel does not submit applications.

## Data coverage

| Source | How HackHunt uses it | Refresh interval |
| --- | --- | --- |
| [Brabble](https://brabble.ai/hackathons) | Subscribe to the [hackathon calendar](https://brabble.ai/feed/hackathons.ics) for outbound links and dates. Read the public listings, online and offline pages for extra team, fee, prize and eligibility fields. Includes platforms such as Unstop, Devpost, Devfolio and Internshala. | Calendar every 12 hours, pages hourly |
| [Unstop](https://unstop.com/hackathons) | On demand, check the public event page for supported hackathon links. Extra details are cached in memory. | Up to once per event per hour |
| [MyGov](https://innovateindia.mygov.in/), [Open Government Data India](https://event.data.gov.in/), [Kerala Startup Mission](https://startupmission.kerala.gov.in/events) | Check event directories for hackathons. Separate event or submission windows from registration deadlines. | Every 6 hours |
| [National Supercomputing Mission](https://nsmindia.in/human-resource-development/nsm-ai-for-science-hackathon-2027/) | Read the 2027 AI for Science notice and proposal link. This collector covers that specific edition. | Every 6 hours |
| [Hack Club Hackathons](https://hackathons.hackclub.com/) | Read the upcoming events API for India venues. | Every 6 hours |

**Live feed** reports source check times, failures and counts before merging. **Check for updates** runs the checks that are due. A failed source retains its previous results and can be retried after ten minutes. Cached listings are stored under `.cache/` and excluded from Git. Online and in-person entries use place names and campus or government clues to estimate India relevance. Check the original rules, especially for online events, team limits, application caps and final-round travel. Prices, dates, classifications and open status can change or be incomplete. Events without an application deadline are grouped separately.

[LinkedIn](https://www.linkedin.com/help/linkedin/answer/a1341387) discovery is a manual web search from **Live feed**. [Devpost](https://info.devpost.com/legal/terms-of-service-1) listings come through Brabble. The app does not crawl either site directly. The calendar has an upstream item limit. Coverage depends on public listings and the configured sources. The [original plan](PLAN.md) and [research register](sources.csv) include future sources and features such as alerts.

## Development

- `npm test` runs parser, cache and local API tests without fetching external sites.
- `npm run build` bundles the UI, illustrations and fonts into `dist/`.
- `npm run scrape` updates due sources on disk without starting a web server. With a running server use **Live feed** instead.
- [Artwork and generation prompts](ART.md) describe the hero and card illustrations. The icons on cards are decorative.
