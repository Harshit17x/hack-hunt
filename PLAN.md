# India hackathon search panel

The first screen should answer **“Which hackathons in India can I apply to today, and where do I register?”** Show open opportunities first, sorted by the nearest registration deadline. Give government opportunities their own filter from day one.

The [source register](sources.csv) contains 36 starting points for implementation. These include directories, programme pages, access policies and past announcements. This document records the original roadmap. See the [running version and source coverage](README.md) for the implemented features.

## 1. What the panel will show

| Control | Behaviour |
| --- | --- |
| Search | Match event, company, department, city, institute or theme. |
| Organiser | All · Government · Public sector · Company · College · Community. Allow multiple labels for joint events. |
| Government | Filter by central agency, state, union territory or local authority. Show the responsible department and its official notice. |
| Participation | Select online, in person or hybrid, state/city, free entry, solo/team, deadline window and eligibility. |
| Status | Open now · Opens soon · Nomination required · Saved. Keep expired events in a separate archive. |
| Each result | Title, organiser, venue or online scope, mandatory travel, registration deadline in IST, event dates, team size, fee, prize, eligibility, original sources and last check. Mark missing details as unknown. |
| Actions | **Apply** opens the official registration destination. **View rules** opens the notice. **See nomination steps** explains college selection. Save a listing or report a broken link. |

An optional profile records student or professional status, course, graduation year, age band, state, college and team size. Start with all India opportunities visible. Once preferences are provided, show **Likely eligible**, **Check rules** or **Doesn't match**, with the exact reason. A missing requirement never counts as a match.

### India-only rules

- Include physical and hybrid events with their required in-person rounds in India. Surface an offline final even when the first round is online.
- Include online editions explicitly aimed at India or an Indian state, institution or cohort. Exclude worldwide virtual events that merely allow applicants from India. An Indian sponsor or an IST deadline alone is insufficient.
- Keep unclear locations and conflicting eligibility in a review queue. Separate public hackathons from employee-only events, quizzes, routine coding tests, grants and conferences.

## 2. How to find events

| Channel | First implementation |
| --- | --- |
| Major platforms | Test the [Brabble listings API](https://brabble.ai/docs) for Unstop, Devpost, Devfolio, HackerEarth and others. Page through the hackathon category, retain attribution and use the organiser link. Check each platform's actual coverage separately. |
| Central government | Begin with [MyGov Innovate India](https://innovateindia.mygov.in/), [Smart India Hackathon](https://sih.gov.in/), [data.gov.in events](https://event.data.gov.in/), [BHASHINI](https://bhashini.gov.in/hackathon), ISRO and [PIB](https://www.pib.gov.in/). Look for new calls, guidelines, corrigenda and extensions. |
| States, UTs and local government | Start with Gujarat and Rajasthan. Use the [government directory](https://igod.gov.in/sg/states) to track all states and UTs, then add IT departments, startup missions, municipal bodies and police innovation programmes. Record coverage gaps by region. |
| Public sector | Track public banks, public enterprises and institutions separately. Verify joint events against both the institution and its campus or platform partner. |
| Companies and campuses | Start with [Infosys](https://www.infosys.com/careers/hackwithinfy.html) and [JPMorganChase India programmes](https://www.jpmorganchase.com/careers/explore-opportunities/programs/tfsg-hackathons). Expand through company developer, hiring and newsroom pages, IITs, NITs, IIITs, universities, student clubs and regional communities. |
| LinkedIn | Let organisers or users submit the independent event or registration URL from an announcement. Use an approved integration only within its granted scope. [LinkedIn restricts automated scraping](https://www.linkedin.com/help/linkedin/answer/a1341387). |

**Discover new organisers daily.** Use a search API with queries such as `site:gov.in "hackathon" "registration"`, `site:ac.in "hackathon" "apply"` and `"buildathon" "India" "register"`. Rotate cities, states, company names and regional-language terms. Search for PDFs and date extensions too. Follow leads to the original organiser. Add productive domains to the source register after checking access rules.

**Choose collection methods per site.** Prefer documented APIs, feeds and sitemaps. Where permitted, parse public structured data, HTML and linked PDFs, with browser rendering for JavaScript pages and OCR for scanned notices. Check terms, robots rules and rate limits before activating each source. Use submissions or an approved feed where access is restricted. [Devpost's terms](https://info.devpost.com/legal/terms-of-service-1) restrict direct scraping. Do not automate logins or bypass access controls.

## 3. From a new lead to a trustworthy listing

1. **Collect and record evidence.** Keep source ID, original URL, retrieval time, source update time, attribution and evidence for location, eligibility and dates. Use the [Brabble API's](https://brabble.ai/developers) outbound `url` for the organiser. Its share page is a separate link. For a contest the reported deadline may mean start time.
2. **Extract and verify.** Store registration opening, closing, submission deadline and event dates separately. Preserve the stated time zone and show IST. If only a date is known, show “time unspecified”. Check for closed forms, cancellations and explicit extensions. Resolve conflicts using the latest official instructions or flag them for review.
3. **Merge duplicate announcements.** Match source IDs and canonical registration URLs first. Then compare title, organiser, edition, city and dates. Retain all source links and avoid merging different years or regional rounds. Send ambiguous pairs to review.
4. **Publish with the right action.** Require evidence of India scope and a usable official route. An event can be running while registration is closed, as [Devfolio's guide](https://guide.devfolio.co/docs/guide/participating-in-hackathons/hackathon-modes) explains. Keep unverified applications out of Open now.
5. **Refresh and expire.** Refresh enabled feeds and notices every 30 minutes, and registration destinations every six hours, while the local server runs. Daily discovery remains a future extension. Cache responses, slow down on rate limits and flag stale sources. Hide expired applications immediately by deadline. Reopen only after confirmation. A failed fetch must never delete a whole source's listings.

### Government examples for testing

| Historical case | Expected result |
| --- | --- |
| [ISRO's 2025 announcement](https://www.isro.gov.in/ISRO_EN/Launching_Bharatiya_Antariksh_Hackathon2025.html) linked to Hack2skill | One government event with separate links for ISRO rules and the designated application portal. |
| [Smart India Hackathon 2024 guidelines](https://sih.gov.in/letters/Guidelines-College-SPOC.pdf#page=12) required internal selection | Show nomination instructions and distinguish the campus deadline from the national deadline. Check each new edition independently. |
| [Gujarat STBI](https://stbi.gujarat.gov.in/Index.aspx?MenuId=111&Redirect=5) published a deadline extension | Preserve both dates in history, display the revised date and update saved reminders. |

## 4. Build sequence

The local implementation uses Node.js, a JavaScript interface and persistent JSON caches. Its 30-minute timer runs in the same process as the server. The original roadmap below includes future work such as alerts and broader discovery.

| Stage | Deliverable | Ready when |
| --- | --- | --- |
| 1. Prove coverage | Test the feed and one central and one state source. Compare results with hand-checked official notices. | Real examples have correct India scope, application routes and dates. Record unavailable sources and missing fields. |
| 2. Launch the first panel | Complete phase 1 of the register. Add search, government filters, eligibility, saved items, expiry and duplicate review. | A user can find an open India event, understand restrictions and reach the correct application page on mobile or desktop. |
| 3. Expand discovery | Add phase 2 sources, rotating web searches, state-by-state tracking and organiser submissions. | Each source reports last success, new events, failures and missing coverage. |
| 4. Add alerts | Offer opt-in reminders for new matches, deadline changes and 72-hour and 24-hour warnings. | No duplicate reminders, and closed or cancelled events stop generating alerts. |

**First release targets.** Audit 30 listings across government, company and campus sources. All 30 should have valid India evidence and correct participation routes, with no expired events in Open now. Keep unknown dates and eligibility explicit. Each week, compare results with a manually checked sample of official pages and report missed listings, duplicates and broken links by source.

**Dependencies and limits.** The public calendar works without a key. A future integration with the [Brabble developer API](https://brabble.ai/developers) would use its own access credentials. Automated web discovery may require a paid search quota. Hosting and alert costs depend on usage. Track coverage of public sources explicitly. Private groups, restricted platforms and unindexed notices make complete web coverage impossible to guarantee.
