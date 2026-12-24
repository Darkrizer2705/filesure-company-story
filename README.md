# A company's story

A one-page site that turns one company's MCA filings (JSON) into a story a business owner can read in about a minute: what happened each year, how revenue and profit changed, and **every problem found in the data and how it was handled**.

Built for the FileSure AI Builder Internship take-home. The sample company, *Tarangini Packaging Private Limited*, and all its figures are made up.

**Live page:** https://darkrizer2705.github.io/filesure-company-story/

## What's on the page
1. **Summary:** three sentences and four key numbers, including a "data check" tile that links to the problems list.
2. **Revenue and profit charts:** hand-drawn SVG, one financial year per bar, with a visible gap for the missing year and hatching where we corrected a unit. Tap or hover for details, or open the table view.
3. **Year by year:** each financial year with its figures, a one-line explanation and the events filed that year.
4. **What we found in the data:** each problem, what we did, and the filing IDs involved.
5. **Read another company's filings:** paste or choose a JSON file. It's read in the browser only, and bad input gets a plain-language message.

## Problems found in the sample data
| # | Problem | Filings | How it's handled |
|---|---|---|---|
| 1 | FY 2023-24 labelled "lakhs" but clearly crores (₹8.91 L between ₹638 L and ₹1,125 L, with the same ~8.6% margin) | S1239 | **Judgement call:** read as crores, marked on the chart |
| 2 | Loan repaid (30 Jun 2019) before it was registered (20 Jan 2020) | S1102, S1190 | **Judgement call:** ID order puts it between Dec 2022 and Oct 2023, so it's placed on 30 Jun 2023, marked "estimated" |
| 3 | Same filing listed twice | S1081 | Counted once |
| 4 | Date written as `29/10/2019` (DD/MM/YYYY) instead of ISO | S1081 | Read as an Indian date |
| 5 | Mixed units: rupees (FY 2016-17), crores (FY 2022-23), lakhs (rest) | S1014, S1204 | Everything converted to ₹ lakh |
| 6 | FY 2021-22 filed twice (original and revised) | S1166, S1171 | Revised figures used, original shown |
| 7 | Filings not in date order | S1130, S1190 | Sorted by date |
| 8 | No accounts for FY 2020-21 | none | Visible gap; no value guessed |
| 9 | Annual returns only for 3 of 8 years | none | Noted only |

These are **detected by rules** in `js/clean.js`, not hard-coded, so an uploaded file goes through the same checks.

## Code
Plain HTML, CSS and JavaScript: no framework, no build step, no dependencies.

| File | What it does |
|---|---|
| `index.html` | Page shell |
| `styles.css` | Layout, type, colour, light and dark mode, phone layout |
| `js/clean.js` | All data checks and fixes; converts money to ₹ lakh |
| `js/render.js` | Summary, SVG charts, year cards, data-check list (text inserted safely with `textContent`) |
| `js/app.js` | Loads the sample, handles paste/upload and error messages |
| `data/filings.json` | The sample filings, unchanged |
| `tests/edge-cases.js` | 23 checks: planted problems, empty, wrong and very large input |
| `docs/ai-moments.md` | Places where the AI got something wrong and how it was caught |
| `chat/` | Unedited export of the AI chat used to build this |

## Run locally
The page loads `data/filings.json` with `fetch`, which browsers block for `file://` pages, so use any static server:

```
python -m http.server 8000
```

Then open http://localhost:8000. To run the tests (Node 18+):

```
node tests/edge-cases.js
```
