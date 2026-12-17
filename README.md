# InsightOS

InsightOS brings a business goal, a competitor watchlist and potential experiments into a single workspace.

## Stage 2 · Local app and research worker

Use Node.js 24 and npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [InsightOS on this computer](http://127.0.0.1:3000). Create a local email and password account. Select **Use sample data** for a guided retail example, or create your own business. The workspace selector lets you switch between them.

| Area | Available today |
| --- | --- |
| Account | Registration, sign-in, sign-out, profile editing and seven-day sessions |
| Business | Multiple owner-specific workspaces, goals, metrics and manual competitor notes |
| Discovery | Example conversion chart, customer themes and experiment decisions in the sample workspace |
| Reports | Markdown export using the active workspace |

### Try a research run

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
  E --> F[Agent Reach public search]
  E --> G[Public page collector]
  F --> H[Normalize, deduplicate and version]
  G --> H
  H --> C
  C --> B
```

The web app and worker share the Stage 1 database on one machine. The API checks workspace membership on reads, writes and exports. The worker leases one queued or overdue job at a time. A stopped worker resumes overdue checks on startup. The scheduler only runs while the worker is alive. Run one worker per database. The launcher starts both with `npm run dev` or `npm start` after a build. For a separate deployment, run Next.js alone and `npm run worker` from the same directory.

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
