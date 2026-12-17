# SignalAtlas

SignalAtlas helps a team decide what to test next. It groups customer feedback, competitor observations and internal evidence by theme, then lets the team rank opportunities and record decisions.

## Try the prototype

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
