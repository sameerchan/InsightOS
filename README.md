# InsightOS

InsightOS brings a business goal, a competitor watchlist and potential experiments into a single workspace.

## Stage 1 · Local app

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

New workspaces have no synthetic observations. Automatic collection and AI research are planned for later stages. The sample numbers are fictional.

### Storage and sign-in

The Next.js server uses Node SQLite under `.data`. Data stays on the host computer. Passwords use salted scrypt hashes. Local emails are unverified. This build is intended for local evaluation. Before opening registration publicly, add email verification, password recovery, rate limits and durable hosted storage.

Optional Google sign-in requires a Google OAuth web application. Copy `.env.example` to `.env.local`, supply the client ID and secret, and register `http://127.0.0.1:3000/api/google` as the redirect URI. Restart the server. A matching local email does not automatically link an account. Keep secrets out of git.

### Checks

Run `npm run build`, `npm run check` and `npm test`. Playwright starts the production build on port 3472 with a separate test database and uses Microsoft Edge by default. Set `PW_CHANNEL=chromium` to use an installed Playwright Chromium browser.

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
