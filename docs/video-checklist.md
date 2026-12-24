# Video checklist (10 minutes or less, with screen, face and voice)

Keep your camera on throughout. Have open: the live page (laptop), Chrome DevTools phone view, VS Code with `js/clean.js` and `js/render.js`, a terminal in the repo, and `docs/ai-moments.md`.

## 0:00–0:30 · Intro
- [ ] Name, final-year B.Tech AI, and what you built in one sentence: "a page that turns one company's MCA filings into a one-minute story, and shows every problem in the data and how it was handled."

## 0:30–3:00 · The page working
- [ ] Live link on the laptop. Read the summary aloud; it's the "one minute" test.
- [ ] Charts: point out the **dashed gap for FY 2020-21** and the **hatched FY 2023-24 bar**. Hover a bar, then open "Show the figures as a table".
- [ ] Year cards: FY 2021-22 (revised accounts) and FY 2023-24 (loan repayment "date estimated").
- [ ] **What we found in the data:** walk through the two "Our judgement" cards and say *why* each call was made.
- [ ] Switch to phone width (DevTools, 375 px) and tap a bar.
- [ ] Edge cases, live in "Read another company's filings":
  - [ ] Empty box → "There's nothing here yet…"
  - [ ] Broken JSON (delete a comma) → "This isn't valid JSON… around line N"
  - [ ] `{"company":"X","filings":[]}` → empty-list message
  - [ ] (Optional) Paste the sample with one `"unit"` changed to `"bananas"` → that year is left out and flagged.

## 3:00–4:30 · One design decision you're proud of
Pick one (suggested: the first):
- [ ] **The data check is in the top row, not hidden at the bottom.** CAs and lawyers won't trust numbers until they know the data was checked, so the "9 issues · 2 judgement calls" tile sits next to revenue and profit and links to the list. Each problem says *what we found / what we did*, with the filing IDs, and status is shown with an icon + word, never colour alone.
- Alternatives: two charts instead of one with two y-axes (revenue and profit differ ~10× in scale); Indian ₹ lakh/crore throughout; gaps shown as gaps instead of drawing a line across a missing year.

## 4:30–7:30 · Code walkthrough
- [ ] `js/clean.js` → `analyse()`: the pipeline in order (shape check → dates → duplicates → units to ₹ lakh → revised accounts → **unit-outlier rule** → missing years → loan date check). Stress that **nothing is hard-coded to this company**: the same rules run on uploads.
- [ ] Show the unit-outlier rule (~100× off from its neighbours, and fixed by ×100 → treated as a label error) and the loan date estimate (same day/month, the one year inside the ID window).
- [ ] `js/render.js` → `h()` helper: all text goes in via `textContent`, which is why the `<img onerror>` injection test does nothing. `drawBars()`: hand-written SVG, redrawn at the real width with `ResizeObserver` so text stays crisp.
- [ ] Terminal: `node tests/edge-cases.js` → 23 checks pass.

## 7:30–9:30 · Where the AI got it wrong, and how you caught it
Open `docs/ai-moments.md`. Show 1–2 in detail:
- [ ] **Hatching didn't show (#5).** The legend said "unit corrected" but the bar was solid. Caught from a screenshot. The cause was that CSS beats SVG presentation attributes; the fix was an inline style. Good on video because it's visual.
- [ ] **Loan year wrong (#2/#3).** The AI first said FY 2022-23. Working through the ID window showed mid-2023 is FY 2023-24 (the FY starts 1 April). Then the test run showed the message quoting the *corrected* date, which made it meaningless.
- [ ] Mention #4: a "margin unchanged" claim was hard-coded; now it's computed.
- [ ] Mention #1: "open index.html and it works" was wrong because of `file://` fetch blocking.

## 9:30–10:00 · Close
- [ ] What you'd do next: MCA form codes (AOC-4, MGT-7, CHG-1…) instead of plain names, a PDF export, comparing two companies.
- [ ] Repo link, and say the chat export is in `chat/`.

## Be ready for live-change requests
Likely asks, and where to make them:
- Change the accent colour → `--accent` / `--series` in `styles.css` (`:root` and the dark block).
- Show amounts in crore only → `fmt()` in `js/clean.js`.
- Add a tile (e.g. "Total raised") → `summary()` in `js/render.js`, tiles section.
- Change a rule threshold (e.g. unit outlier 10× → 5×) → step 7 in `analyse()`; then run `node tests/edge-cases.js`.
- Run locally: `python -m http.server 8000`.
