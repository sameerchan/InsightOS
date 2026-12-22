# InsightOS critique · 18 December 2026

**Main risk** — A business owner can mistake a high score or a precise quote for proof. Show what the evidence supports, let the owner correct the analysis and reserve experiment suggestions for repeated complaints.

An independent critique agent probed Stage 3 with synthetic records and the installed English models. The in-app Critique tab uses deterministic checks on each analysis. It does not call a second language model.

## Reproduced failures and local fixes

| Priority | Before | Change | How to check |
| --- | --- | --- | --- |
| Critical | Two Pro prices led to an answer for Basic, Enterprise and annual billing. A plan limit of five seats became a price. | Check named terms and billing periods in price passages. Require monetary support for extracted numbers. Show competing extracts with source IDs. | Import Pro at 35 and 90 dollars monthly. Ask for Pro, then Basic and yearly Pro. Expect disagreement for the first and no direct answer for the others. |
| High | Five vendor snippets scored 54 against 37 for a declined payment. A search copy displaced an imported complaint. | Rank only imported feedback. Keep research for discovery. Prefer customer notes when grouping duplicates. Require negative feedback across two source labels before proposing a test. | Add five vendor snippets and one failed payment. Only the payment should count toward a priority. |
| High | Repeated wording and tracking links inflated volume. Boilerplate received sentiment. | Group by normalized text or canonical public URL. Keep the chosen ID and a sample of what was skipped. Remove common standalone banners and offer restoration for filtered text. | Compare repeated punctuation and tracking links. Check that changed prices, negation and a genuine login complaint survive. |
| High | A large upload hid other sources. The middle of long documents was dropped. | Rotate across jobs within the 250-record window. Index overlapping passages through the full stored body. | Mix 260 uploads with one website. Confirm the website is included. Place a unique fact halfway through a long document and inspect indexed passages. |
| High | A wrong order triggered a delivery estimate suggestion. Canceled bookings and unanswered calls were often unclassified. | Add service examples, compare contrasting clauses, flag mixed tone and allow custom labels, exclusion and restoration. | Try “Delivery was quick but the order was completely wrong.” Check the quality theme and mixed sentiment. Correct a salon note and restore it after exclusion. |
| High | Refreshing wiped manual decisions. | Keep decisions on unchanged issues and keep Q&A on equivalent refreshes. Persist corrections per evidence record and remove them on source deletion. | Mark pricing for a test. Edit an unrelated record, restore it and reload. Check the pricing decision. |
| Medium | Real workspaces showed an active-test count disconnected from analyst decisions. | Show research source count on the live overview. Explain that Test records intent. | Check the overview after a review decision. No experiment should start automatically. |

## Next priorities

1. **Validate across businesses before expanding automation.** Recruit one service business, one retailer and one software team. Collect consented, de-identified examples. Have two people label issues, duplicate groups, mixed sentiment and supported answers independently. Freeze a holdout by business. Log false answers, missed complaints, incorrect merges and review time per 100 records for each business separately.
2. **Separate repeated wording from repeated customers.** Identical feedback can be genuine. Paraphrases can inflate counts. Keep independent respondent and channel counts where available. Suggest near-duplicate groups for human review. Track how often users undo merges. A source label alone cannot verify independence.
3. **Sharpen question answering.** Retrieval checks up to four distinct records and up to six price sentences per selected passage. It can miss contradictory details elsewhere, misunderstand a multi-plan table or flag equivalent wording. Add structured fields for entity, currency, period, effective date, units and source reliability. Test stale offers and conflicting dates.
4. **Reduce correction cost.** Each edit reruns the sample. Cache embeddings by text and model version, batch corrections and show old and new decisions side by side. Check performance with 250 long records. Collection currently stores up to 24,000 characters per record. One primary theme can still hide a second issue.
5. **Connect decisions to outcomes.** Capture an owner, baseline, target, review date and measured result. Compare scores with the issues teams actually choose. Until then the score is a prioritization heuristic. It cannot predict revenue or customer reach.
6. **Keep deployment local during evaluation.** Add account verification, recovery, rate limits, retention controls and personal data redaction before hosting customer data. Test other languages separately before claiming support.

## Repeat this review

Run `npm run test:engine`, `npm run test:ai`, `npm run eval:ai`, `npm run check`, `npm run build` and the Playwright flow with `AI_TEST=1`. Use a separate test workspace. Ask a fresh reviewer to propose counterexamples before seeing the existing fixtures. Preserve new failures in regression tests. See [development log](DEVELOPMENT_LOG.md) for observed results.
