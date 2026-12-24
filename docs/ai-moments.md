# Where the AI got it wrong (and how it was caught)

A running log kept during the build, for the video walkthrough. Each entry: what the AI said or wrote, how it was caught, and the fix.

## 1. "Open index.html and it works": not true with a separate JSON file
- **Said:** plain HTML/CSS/JS means "you open index.html and it works".
- **Caught:** before writing the loader. Browsers block `fetch()` of `data/filings.json` when a page is opened as a `file://` URL.
- **Fix:** keep the raw JSON as the single source of truth, serve locally with a one-line static server (`python -m http.server`), and show a clear message if the file can't be loaded. GitHub Pages serves it normally.

## 2. Loan repayment year guessed as FY 2022-23: wrong
- **Said:** in the first data review, the mis-dated "Loan repaid" filing (S1190) was "probably mid-2023 … likely 2022-23".
- **Caught:** when writing the rule. The neighbouring IDs are dated 15 Dec 2022 and 29 Oct 2023, and mid-2023 is in **FY 2023-24** (the FY starts 1 April).
- **Fix:** the code keeps the filed day and month (30 June) and finds the one year that falls inside the window: **30 Jun 2023, FY 2023-24**. It's shown as "date estimated".

## 3. Message quoted the corrected date instead of the wrong one
- **Wrote:** "S1190 says the loan was repaid on **30 Jun 2023**, but it was only registered on 20 Jan 2020". That no longer describes a problem.
- **Caught:** by running `node tests/run-clean.js data/filings.json` and reading every message line by line.
- **Fix:** keep the original as `statedDate` and quote that (30 Jun 2019).

## 4. A hard-coded claim in a "generic" rule
- **Wrote:** the unit-mislabel message always said "the profit margin is unchanged". It happened to be true for this file, but it wasn't checked.
- **Caught:** same review of the test output.
- **Fix:** compute the year's margin and its neighbours' margins, and only make the claim when they're within 3 percentage points (8.6% against 8.5% and 9.1% here).

## 5. The "corrected by us" hatching didn't show
- **Wrote:** the FY 2023-24 bar was given `fill="url(#hatch)"` so it would appear striped, with a matching legend entry.
- **Caught:** in the first screenshot of the page. The legend showed stripes, but the bar was solid blue.
- **Why:** a CSS rule (`.bars .bar { fill: … }`) always beats an SVG presentation attribute.
- **Fix:** set the pattern as an inline `style`, which beats the stylesheet. Checked again with a screenshot.
