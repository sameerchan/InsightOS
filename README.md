# InsightOS

Enter a business name to find potential competitors, collect public reviews and turn recurring complaints into experiments. InsightOS links recommendations to their sources and flags gaps in collection. A reviewer decides what to test.

**[One-page summary](docs/portfolio/InsightOS-One-Page.pdf)** · **[Full case study](docs/portfolio/InsightOS-Case-Study.pdf)** · **[Interactive review audit](docs/portfolio/InsightOS-Case-Study.html)** · [Development log](DEVELOPMENT_LOG.md)

Download the HTML file and open it in a browser to explore all 44 audited reviews, compare businesses and enlarge the dashboard screenshots. It works offline.

### What the pilots revealed

I evaluated public data from Manychat, IKEA, Airbnb, Duolingo, DoorDash and Warby Parker. In the DoorDash audit, two of five reviews tagged as pricing complaints centered on incorrect orders. That distinction changes which problem a team should investigate first. Page 8 of the case study walks through the decision.

| Check | Result | Interpretation |
| --- | --- | --- |
| Unclassified low-star reviews | 42 → 22 of 105 | Replayed the same reviews after adding secondary labels and broader issue rules. |
| Time to a Manychat brief | 273s → 56s | Both live runs had gaps. The review feed also became available again. |
| Primary theme agreement | 11 → 31 of 44 | The same single-reviewer sample informed tuning. Accuracy on unseen businesses remains open. |

The companies did not participate. These tests measured the pipeline. The proposed experiments still need first-party data and a live trial.

## Stage 10 · Release and self-hosting

InsightOS runs on a local CPU without a ChatGPT account or OpenAI API key. Local installation works on Node.js 24 with npm. From a clean checkout run `npm ci`, `npm run models`, `npm run build`, and `npm start`. Open `http://127.0.0.1:3000`, create a local account, and start a business or explore the sample workspace. Models are downloaded once and verified against pinned manifests. Allow several GB of disk and memory for the runtime and model files.

Public search can use the existing Agent Reach executable (`INSIGHT_SEARCH_PROVIDER=reach`) on your own computer. Alternatively set `INSIGHT_SEARCH_PROVIDER=exa` and an operator-owned `EXA_API_KEY` in `.env.local`. The native Exa adapter avoids a separate CLI installation. `INSIGHT_SEARCH_PROVIDER=off` keeps direct public app reviews, manually supplied public pages and imported feedback available. Search results remain discovery leads in every mode. A search key may have a provider cost or quota. No key is sent to the browser.

### Deploy on your own server

The app uses a single persistent SQLite database, a research worker and a local analyst. Deploy a single instance on a Linux server with Docker Engine and Compose, enough CPU/RAM for the local models, a domain pointed to the server and ports 80 and 443 available. The repository's `Dockerfile`, `compose.yaml` and `Caddyfile` define the HTTPS reverse-proxy deployment. The application port stays internal.

1. Copy `deploy.env.example` to `.env` and set `INSIGHT_DOMAIN`. Use Google signup for a public site by configuring the web OAuth client and exact callback URL `https://YOUR_DOMAIN/api/google`. For an invitation-only instance, set `INSIGHT_SIGNUP_MODE=invite` and generate a random code of at least 24 characters (for example `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`). Password accounts can sign in after registration. Invite mode does not create new Google accounts. Protect `.env`.
2. Set `INSIGHT_SEARCH_PROVIDER=exa` and `EXA_API_KEY` if you want autonomous search. Leave it `off` to begin with direct reviews and imports.
3. Run `docker compose up -d --build`. The model setup runs on the first startup with persistent storage. Check `docker compose logs -f insight` and the public `/api/health` endpoint. Readiness means the research and analyst workers are responding. It does not guarantee that individual public providers are available.
4. Run `docker compose exec insight node scripts/backup.mjs` to create a verified private backup under `/app/.data/backups`. Schedule it on your host and securely retain off-machine copies. Stop the app and workers before restoring a verified database. Keep backups separate from the live volume and set a retention period consistent with your privacy obligations.

Hosted mode requires an HTTPS origin and explicit signup settings, validates browser request origins, sets secure session cookies, and limits authentication attempts, writes, workspace creation, stored evidence and daily search requests. Accounts can export evidence and reports and permanently delete live workspaces/account data in Settings. Account deletion requires recent sign-in and email confirmation. Previously downloaded exports and backups are separate copies. In invite mode, password account recovery requires an operator process. Private users should avoid importing secrets and unnecessary personal data.

Stage 10 also adds a human-review queue and persistent rejected suggestions, imports optional CSV `rating`/`stars` values from 1 to 5, and strengthens issue classification. The correction learner only lowers its threshold when reviewed examples meet calibration requirements. Research gaps and insufficient evidence stay visible. Verified pricing is available only when public sources supply it.

Use `npm run test:unit`, `npm run check`, `npm run build`, `npm run test:autopilot`, and `AI_TEST=1` with `npm test` for verification. The reverse-proxy deployment follows the [Next.js self-hosting guide](https://nextjs.org/docs/app/guides/self-hosting) and [Caddy request-body controls](https://caddyserver.com/docs/caddyfile/directives/request_body). See the [Exa Search API](https://docs.exa.ai/reference/search) for provider configuration. A single-instance deployment is supported by design. Horizontal replicas, distributed queues and independent load/penetration testing require separate validation.

## Stage 9 · Cross-industry research and multilingual intelligence

Autopilot searches for public App Store and Google Play product listings as well as independent review directories. The consumer app's title and publisher must match the business. Merchant and employee apps are excluded when researching the consumer brand. Google Play review bodies, rating and dates come from explicitly visible review cards; aggregate ratings and developer responses are excluded. The collector seeks additional distinct review domains when the current sample is thin. Access cooldowns and source gaps remain visible.

Competitor discovery requires a named comparison or corroborating comparison evidence and a candidate's own website. If a search produces comparison publishers, the worker resolves a bounded number of explicitly named businesses to official sites. Retail and service page snapshots can retain structured product offer names, currency, amounts and ranges when the public page exposes them. Subscription plan extraction remains separately scoped.

The analyst uses lightweight language identification plus locally installed multilingual embeddings. Spanish, French, German, Italian and Dutch sentiment uses a multilingual rating-trained model, with explicit issue cues or abstention for other languages. Original-language evidence is preserved. Run `npm run models` to install the two pinned and checksum-verified model revisions. Broad issue rules cover product experience, privacy and transaction quality, and praise without an actionable issue is tracked separately.

Correction learning evaluates distinct reviewed examples using leave-one-out comparisons in each workspace. A lower automatic-transfer threshold requires at least 12 examples, eight accepted validation decisions, 90% observed agreement and adequate representation of two themes. Weak or conflicting matches remain human-review suggestions. These checks are internal calibration, and independent validation is still required.

## Stage 8 · Research and intelligence quality

App lookup and direct reviews have priority in a direct collection lane. Agent Reach search keeps its own request spacing and cooldown. Empty US App Store recent feeds trigger bounded alternate storefront checks before the featured listing fallback. Storefront labels, publication dates and available star ratings remain attached to review evidence. The dashboard distinguishes collected, empty and unavailable tasks, recent review counts, and source coverage. A denied public host is deferred for an hour. Official help pages found on the business's domain family can supply plan evidence when the main site is unavailable.

The analyst scores individual issue clauses, preserves per-issue sentiment, and ranks opportunities using sample prevalence, negative complaints, source diversity, recency and goal fit. Industry suggestions from public business pages carry source IDs and provisional status. Pricing comparisons extract identifiable plans and billing conditions from pricing pages only. Open-ended customer questions can present multiple relevant cited excerpts. Draft experiments describe a measurable problem when at least two relevant complaints support it.

Prior reviewed examples inform suggestions even for already-classified records. Confirm a suggested theme under **Intelligence → Source analysis** to save it as a workspace correction. Automatic transfer still requires two strongly similar, agreeing examples without a close conflicting example. Source failures and low-confidence inferences remain visible for review. Stage 8 uses the existing local SQLite database, workers and models.

## Stage 7 · Autonomous research

Choose **Research a business** and enter a name. The website and industry/location are optional identity hints. The workspace starts with the editable defaults Improve customer experience and Customer satisfaction. Autopilot queues discovery immediately. Existing workspaces can enable it from Overview.

The research worker runs a daily, resumable cycle using the existing leased source queue. It resolves an official domain when the name evidence is unambiguous, proposes up to three competing websites from explicit comparison results, discovers public pricing and feature links, and captures public reviews. US App Store discovery checks app title and publisher. If the recent public feed is empty, it tries the app's visible review listing (which may show older featured reviews). Other review-search results remain unverified leads unless a readable page exposes first-person structured reviews of the named business. No credentials or business APIs are assumed.

As sources arrive, the analyst updates the evidence brief. A final refresh runs once the queue drains. Autopilot displays collection progress, unavailable sources, review dates, candidate links, recommended investigations and draft tests. Daily monitoring and weekly reports run while the local workers are online. Candidate dismissal and restoration, pause, resume and Run now are workspace-scoped. A search-provider cooldown does not stop public page or app collection. Each cycle has a bounded source budget, and existing manual source schedules are preserved.

**Correction loop.** Review feedback in Intelligence using single or batch corrections. The analyst uses prior human-reviewed themes belonging to that workspace. It can classify an unresolved record using at least two distinct, strongly similar and agreeing examples when there is no conflicting close example. Learned labels cite the supporting record IDs. Evidence, corrections, source status and reports remain in SQLite. The local models do not retrain automatically. Experiment suggestions still need real measurements and owner approval before an experiment is started in the tracker.

**Checks.** Run `npm run test:unit`, `npm run build`, and `npm run test:autopilot`. The latter uses a separate test database and a Next.js-only server so deterministic source fixtures pass through the actual pipeline without contacting public providers. Run the existing `npm test` with `AI_TEST=1` for the full manual workflow regression.

The name-only Manychat smoke test used live public sources and local analysis. It resolved Manychat, found Chatfuel and LinkDM candidates, collected 10 direct reviews and captured competitor pricing and feature pages. Some pages returned HTTP 403. See the development log for verification and limits.

## Stage 6 · Intelligence reliability

The local analyst adds multi-label issue classification, recurring phrases from unresolved notes, possible paraphrase pairs and a batch theme correction workflow. Imported notes stay traceable to source IDs. Select up to 100 notes under **Intelligence → Source analysis** and apply a common theme. The worker reuses recent embeddings and sentiment results in memory. English inference is supplemented by limited Spanish rules and language review flags.

Questions naming a workspace business or known competitor restrict retrieval to corresponding public domains. Explicit supported plan headings and quantitative checks reduce wrong-tier answers. When the named page was unavailable, the analyst can decline the question. **Research → Monitor a page** allows a manually supplied excerpt, stored with its public URL and manual provenance. Provider rate-limit failures pause search jobs across workspaces for an hour while page jobs continue.

Weekly reports use the same ranked themes as Intelligence, with unresolved counts shown separately. The worker regenerates older archived reports when the algorithm version changes. The current weekly counts use records captured during the week.

The Stage 5 public-data pilot was replayed using the same 150 reviews and captured source material. Theme coverage improved from 73/150 to 97/150. Four of six factual questions returned correct answers, with two abstentions. The frozen dataset served as a development regression benchmark. Validate with unseen reviews and other languages before relying on the results.

## Stage 5 · Executive dashboard and weekly intelligence

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm run models
npm run dev
```

Open [InsightOS on this computer](http://127.0.0.1:3000). Create a local email and password account. Select **Use sample data** for a guided retail example, or create your own business. The workspace selector lets you switch between them.

| Area | Available today |
| --- | --- |
| Account | Registration, sign-in, sign-out, profile editing and seven-day sessions |
| Business | Multiple owner-specific workspaces, goals, metrics and manual competitor notes |
| Discovery | Example conversion chart, customer themes and experiment decisions in the sample workspace |
| Opportunities | Experiment planning, evidence review, results and decision history for real workspaces |
| Overview | Daily evidence counts, customer themes, page changes, measured decisions and overdue reviews |
| Reports | Current and archived weekly intelligence plus a separate Markdown export for the full workspace |

### Read the weekly brief

Open **Overview** in a real workspace. Evidence is counted by capture date on the host computer. Counts include all stored records before the analyst filters noise. A first page capture counts as a snapshot. Only later changes count toward monitored changes. Search leads never count as customer feedback. The top three themes are ordered by negative notes, then total notes. The next step comes from rules over those counts.

**Reports → Download week** exports a Monday-to-Sunday brief in Markdown. The current week runs through today and uses the latest fresh workspace analysis. Refresh Intelligence after adding feedback to see current themes. The dashboard shows how many unique notes the analysis covered. Decisions use the closing date and only measured results enter the target comparison.

The analysis worker checks for completed weeks while idle. It catches up across the last 12 calendar weeks on restart, skips weeks without evidence or decisions, and analyzes up to 250 imported records per week independently of the current brief. Archived coverage can differ from the live sample. The archive stores counts, themes, changed domains and decision metrics. It omits customer excerpts and URLs. Deleting a source clears that workspace's saved weeks for regeneration. Correcting a record invalidates its week. Files you download or back up are separate copies.

### Check and recover the local app

Run `npm run test:unit`, `npm run build` and `npm start`. With the app running, use `npm run check:local` in another terminal to check model file presence, SQLite integrity, worker heartbeats and the weekly scheduler. Reports shows worker status and failed sources. A pending scheduler can indicate a busy analyst. If a worker stays offline, restart the launcher and check the terminal for failures.

Run `npm run backup` for an on-demand SQLite backup under the ignored `.data/backups` directory. A verified backup contains account records and private workspace data. Login sessions are cleared. Protect the file and store a secure copy off the laptop. To restore, stop the app and both workers, preserve the current database and its matching WAL and SHM files together elsewhere, then copy the verified backup to `.data/insight.sqlite`. Restart, sign in again and run the local check. Models and environment files are separate.

The scheduler runs only while the worker is running. Weekly reports stay in the app. No email, hosted scheduler or public deployment is configured.

### Track a decision

1. In a real workspace, analyze imported notes and open **Intelligence → Priorities**. Review the supporting evidence and select **Test** for a theme.
2. Choose **View in Opportunities → Plan experiment**. Set a hypothesis, owner, review date, baseline and target. The workspace metric is captured when you save the plan. Use the same units and time window for all three measurements.
3. Edit the plan if needed. **Start test** locks the plan and adds it to the active count in Overview. Run the actual experiment in your business.
4. **Record outcome** compares your observed value with the target. For example, reducing wait time from 12 minutes to a target of 8 succeeds at 7 minutes. A comparison alone cannot establish that the intervention caused the change.
5. Choose **Adopt**, **Iterate** or **Stop** and record the reason. Stop allows an unmeasured result. Canceling an unstarted plan records a reason without a measurement. Saved decisions are final. Iterate makes the theme available again when it remains marked Test. Download the decision history through **Reports**.

Experiment records retain the theme, evidence counts and original brief timestamp. Supporting notes are available while the matching brief is current. Reanalysis or removing a research source does not erase saved plans or decisions. Avoid copying sensitive feedback into the hypothesis or rationale. Those fields appear in the report.

Run `npm run test:experiments` for plan verification and outcome rules. The browser workflow below also checks the full experiment lifecycle with `AI_TEST=1`.

### Try the local analyst

The one-time model setup downloads pinned model files from Hugging Face and checks their hashes. Weights stay under the ignored `.data/models` directory. The analysis worker runs on CPU with remote model loading disabled. Public research queries still use the Stage 2 connectors.

1. Create a new business workspace for testing. Open **Customer voice** and import [the synthetic store notes](examples/synthetic-store.txt). Keep these separate from real customer data.
2. Select **Intelligence → Analyze evidence**. Inspect a priority, open its source passages and record a decision.
3. Under **Ask evidence**, try “How much does the Pro plan cost?” Open the cited note to check the excerpt. Answers come from retrieved text. A matching excerpt alone cannot verify the truth of a source.
4. Use **Market comparison** to compare monitored pages, changes and currency mentions. Search results remain leads. They cannot answer questions or affect the customer priority score.
5. Open **Critique** for sample warnings, excluded records and duplicate attribution. In **Source analysis → Review record**, correct a customer theme or sentiment, enter your own theme, or exclude a record. Restore excluded records under **Critique**. Changes trigger a new analysis. Use **Export brief** to archive previous work before making corrections.

The CPU worker selects up to 250 records, rotating across collection jobs and keeping the latest monitored snapshots. It indexes overlapping passages across each stored text. One representative passage drives the label per record. Imported notes alone count toward customer priorities. Two negative notes with different source labels are needed for a suggested test. Check whether those sources represent distinct people.

Decisions carry over when the goal, metric, action, supporting IDs and sentiments match. Q&A resets after evidence, corrections, goal, metric or model changes. The [critique report](CRITIQUE.md) explains what the checks can miss.

Run `npm run test:ai` for inference and storage checks, and `npm run eval:ai` to reproduce the small synthetic benchmark. Enable `AI_TEST=1` when running Playwright to exercise local inference. See the [development log](DEVELOPMENT_LOG.md) for limitations and results.

### Stage 2 · Try a research run

Create a **new workspace**. The sample workspace is fictional and does not collect data.

1. Open **Research → Agent Reach**. Choose competitor discovery, enter a business and its category, and run a search. Review each source before adding a competitor. Comparison sites and the business itself may appear in results.
2. In **Monitor a page**, select pricing or features and paste the exact public URL. Choose once, daily or weekly. Under **Sources**, inspect the outcome, stop repeats, or run another check. Deleting a source also removes its history.
3. In **Customer voice**, upload customer evidence as CSV (required `text`, optional `source,url,title,date`) or UTF-8 Markdown/TXT separated by blank lines. Maximum 500 KB and 1,000 rows or paragraphs. Reuse the filename for subsequent imports to deduplicate within that source.
4. Inspect the latest 150 records in **Research**. Export JSON for all stored records, including timestamps, changed lines and original source links where supplied. Keep exports private.

### Architecture

```mermaid
flowchart LR
  A[Next.js workspace] --> B[Authenticated research API]
  B --> C[(SQLite jobs and evidence)]
  B --> D[File parser]
  D --> C
  C --> E[Separate Node worker]
  E --> AP[Autopilot cycle and source expansion]
  AP --> C
  E --> F[Agent Reach public search]
  E --> G[Public page collector]
  E --> P[App Store and structured public reviews]
  F --> H[Normalize, deduplicate and version]
  G --> H
  P --> H
  H --> C
  C --> B
  C --> I[Independent AI worker]
  I --> M[Local ONNX models]
  M --> D2[Ranked themes and cited excerpts]
  D2 --> C
  I --> W[Completed weekly summaries]
  W --> C
  C --> R[Owner-scoped dashboard and reports]
  R --> U[Human corrections and candidate feedback]
  U --> C
```

The web app and two workers share SQLite on one machine. The API checks workspace membership on reads, writes and exports. The research worker leases one queued or overdue job at a time. Run one instance of each worker per database. The launcher starts both workers with `npm run dev` or `npm start` after a build. When running Next.js separately, run `npm run worker` and `npm run analyst` from the same directory.

Agent Reach must be installed locally for searches. Verify with `agent-reach channels` and `agent-reach web search "sample business" --limit 3`. The worker detects the standard Windows virtual environment or uses the executable on PATH. Override with `AGENT_REACH_BIN` in `.env.local` pointing to an executable, not a shell script wrapper on Windows. Search sends the entered query to the web backend. Reddit, reviews, social and ad searches return public search results, not authenticated feeds, full reviews or ad performance. Agent Reach errors pause repeats for that source.

The page collector makes direct requests to the specified public HTTP(S) page, checks redirects and stores up to 24,000 characters of extracted text. No browser JavaScript runs. Dynamic prices may be absent. Currency mentions and text changes need human verification. Identical consecutive checks update last-seen time. A later reversal creates a new snapshot. Failed checks leave earlier evidence intact. Search results and imports deduplicate by content and attribution within each source. Automated interpretation and recommendations belong to Stage 3.

### Storage and sign-in

The Next.js server uses Node SQLite under `.data`. Data stays on the host computer. Passwords use salted scrypt hashes. Local emails are unverified. This build is intended for local evaluation. Before opening registration publicly, add email verification, password recovery, rate limits and durable hosted storage.

Optional Google sign-in requires a Google OAuth web application. Copy `.env.example` to `.env.local`, supply the client ID and secret, and register `http://127.0.0.1:3000/api/google` as the redirect URI. Restart the server. A matching local email does not automatically link an account. Keep secrets out of git.

### Checks

Run `npm run test:engine`, `npm run build`, `npm run check` and `npm test`. Playwright starts the production build and worker on port 3472 with a separate test database and uses Microsoft Edge by default. Set `PW_CHANNEL=chromium` to use an installed Playwright Chromium browser. Set `LIVE_RESEARCH=1` to include a live Agent Reach search and public Photoroom pricing page. External content may change.

---

## Original local prototypes

### Try the original browser-only prototype

Download the repository ZIP, extract it and open **[business.html](business.html)** in a browser. No server, account or API key is required.

1. Choose **Online store** from the example menu. The synthetic dataset explores abandoned carts.
2. Select **Pricing & value**. Compare what shoppers say about shipping with the competitor offer and the store's checkout data.
3. Adjust impact, confidence and effort. Inspect how the ranking changes.
4. Select **Draft brief**. Describe the experiment, choose a metric and record a decision. Return to **Decision log** to update the result.
5. Select **Save workspace** before closing the tab. Restore the downloaded JSON through **Add evidence**.

## Bring your own evidence

Choose **Add evidence** and start a new business. Paste one observation per line or import a CSV. Only the text column is required. Supported kinds are customer, competitor, internal and market.

```csv
text,kind,source,subject,date,url
"Delivery fees surprised me",customer,Survey,Example Store,2026-12-01,
"Shipping included in listed price",competitor,Listing,Example Rival,2026-12-02,https://example.org/
```

## How the analysis works

A local multinomial Naive Bayes classifier starts with English seed terms. Correct a theme and choose **Reclassify** to incorporate the correction. The priority score multiplies observation count, impact and confidence, then divides by effort in person-days. A high score is a prompt to investigate. It does not establish customer reach, causality or revenue impact.

The examples are synthetic. The brief uses templates. The prototype does not collect live competitor data or call an external AI service. Workspace exports include the imported evidence and should stay out of version control.

## Project history

- [Market research](market-research.html) compares 16 products and alternatives, with links to pricing and user feedback.
- [Original Signal prototype](index.html) explores customer feedback for an AI photo editor. It uses a separate workspace format.
