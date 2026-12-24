/*
 * clean.js — turns raw MCA-style filings JSON into clean, checked data.
 *
 * Nothing here is specific to Tarangini Packaging: every problem is *detected*
 * by a rule, so an uploaded file goes through exactly the same checks.
 *
 * analyse(raw) returns:
 *   { company, incorporated, years[], events[], issues[] }
 * or throws an InputError with a message written for a non-technical reader.
 *
 * All money is converted to ₹ lakh (1 lakh = 1,00,000; 1 crore = 100 lakh).
 */
(function () {
  "use strict";

  class InputError extends Error {}

  // ---------- small helpers ----------

  const UNIT_TO_LAKH = {
    rupees: 1e-5, rupee: 1e-5, rs: 1e-5, inr: 1e-5,
    thousands: 0.01, thousand: 0.01,
    lakhs: 1, lakh: 1, lacs: 1, lac: 1,
    crores: 100, crore: 100, cr: 100,
  };
  const UNIT_NAME = { 1e-5: "rupees", 0.01: "thousands", 1: "lakhs", 100: "crores" };

  /** Parses "2019-10-29" (ISO) or "29/10/2019" (Indian day/month/year). */
  function parseDate(value) {
    if (typeof value !== "string") return null;
    const s = value.trim();
    let y, m, d, iso;
    let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (match) { [y, m, d] = [+match[1], +match[2], +match[3]]; iso = /^\d{4}-\d{2}-\d{2}$/.test(s); }
    else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) {
      [d, m, y] = [+match[1], +match[2], +match[3]]; iso = false;
    } else return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    // Rejects impossible dates such as 31/02/2020 (JS would roll them over).
    if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    if (y < 1850 || date.getTime() > Date.now() + 864e5) return null;
    return { date, iso };
  }

  const toISO = (date) => date.toISOString().slice(0, 10);

  /** Indian financial year runs April–March: 15 Feb 2019 is in FY 2018-19. */
  function fyStartOf(date) {
    return date.getUTCMonth() >= 3 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  }
  const fyLabel = (start) => `${start}-${String((start + 1) % 100).padStart(2, "0")}`;

  /** "2016-17" or "2016-2017" → 2016. Anything else → null. */
  function parseFY(value) {
    if (typeof value !== "string") return null;
    const m = /^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/.exec(value.trim());
    if (!m) return null;
    const start = +m[1];
    const end = +m[2];
    const ok = m[2].length === 2 ? end === (start + 1) % 100 : end === start + 1;
    return ok ? start : null;
  }

  /** Accepts real numbers, or text like "1,840,000" (flagged by the caller). */
  function parseNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? { n: value, text: false } : null;
    if (typeof value === "string") {
      const s = value.replace(/[₹,\s]/g, "");
      if (/^-?\d+(\.\d+)?$/.test(s)) return { n: parseFloat(s), text: true };
    }
    return null;
  }

  const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);

  /** Stable comparison of two records, ignoring how the date was written. */
  function sameContent(a, b) {
    const norm = (r) => {
      const copy = { ...r };
      const p = parseDate(r.filed);
      if (p) copy.filed = toISO(p.date);
      return JSON.stringify(Object.keys(copy).sort().map((k) => [k, copy[k]]));
    };
    return norm(a) === norm(b);
  }

  const idNumber = (id) => {
    const m = /(\d+)\s*$/.exec(String(id));
    return m ? +m[1] : null;
  };

  // ---------- the main pipeline ----------

  function analyse(raw) {
    const issues = [];
    const add = (issue) => issues.push({ ids: [], ...issue });

    // 1. Shape of the file
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      throw new InputError("The file should be one JSON object with a \"company\" name and a \"filings\" list.");
    }
    if (!Array.isArray(raw.filings)) {
      throw new InputError("We couldn't find a \"filings\" list in this file, so there is nothing to tell a story from.");
    }
    if (raw.filings.length === 0) {
      throw new InputError("This file has an empty \"filings\" list — there is nothing to tell a story from yet.");
    }
    if (raw.filings.length > 5000) {
      throw new InputError(`This file has ${raw.filings.length.toLocaleString("en-IN")} filings. We read up to 5,000 for one company — please check it is the right file.`);
    }

    let company = str(raw.company);
    if (!company) {
      company = "Unnamed company";
      add({ status: "flag", title: "Company name missing", found: "The file has no company name.", did: "We call it \"Unnamed company\"." });
    } else if (company.length > 200) {
      company = company.slice(0, 200) + "…";
      add({ status: "flag", title: "Very long company name", found: "The company name is over 200 characters.", did: "We shortened it for display." });
    }

    // 2. Read each record; fix dates; drop unreadable rows
    const unreadable = [];
    const badDates = [];
    const fileOrder = [];
    let records = [];
    raw.filings.forEach((r, i) => {
      if (r === null || typeof r !== "object" || Array.isArray(r)) { unreadable.push(`row ${i + 1}`); return; }
      const id = str(r.id) || `row ${i + 1}`;
      const form = str(r.form) || "Unknown filing";
      const parsed = parseDate(r.filed);
      if (!parsed) { badDates.push({ id, value: r.filed, readable: false }); }
      else if (!parsed.iso) { badDates.push({ id, value: r.filed, readable: true }); }
      const rec = { raw: r, id, form, date: parsed ? parsed.date : null, index: i };
      records.push(rec);
      if (rec.date) fileOrder.push(rec);
    });
    if (records.length === 0) {
      throw new InputError(`None of the ${raw.filings.length} entries in \u201Cfilings\u201D is a filing record, so there is nothing to tell a story from.`);
    }
    if (unreadable.length) {
      add({ status: "fixed", title: "Rows that aren't filings", ids: unreadable,
        found: `${unreadable.length} entr${unreadable.length === 1 ? "y is" : "ies are"} not a filing record at all.`,
        did: "We skipped them." });
    }

    // 3. Duplicates: same ID twice
    const byId = new Map();
    const dupes = [];
    const conflicts = [];
    records = records.filter((rec) => {
      const prev = byId.get(rec.id);
      if (!prev) { byId.set(rec.id, rec); return true; }
      if (sameContent(prev.raw, rec.raw)) {
        dupes.push(rec.id);
        // Keep whichever copy has the cleanly written date.
        if (!prev.date && rec.date) { byId.set(rec.id, rec); Object.assign(prev, rec); }
        return false;
      }
      conflicts.push(rec.id);
      return true;
    });
    if (dupes.length) {
      add({ status: "fixed", title: "Duplicate filing", ids: [...new Set(dupes)],
        found: `Filing ${listIds(dupes)} appears twice with the same figures (only the date is written differently).`,
        did: "We counted it once, so that year isn't double-counted." });
    }
    if (conflicts.length) {
      add({ status: "flag", title: "Two different filings share an ID", ids: [...new Set(conflicts)],
        found: `ID ${listIds(conflicts)} is used by records with different contents.`,
        did: "We kept both and show both; check the original filings." });
    }

    const readableBad = badDates.filter((b) => b.readable && records.some((r) => r.id === b.id));
    if (readableBad.length) {
      add({ status: "fixed", title: "Date written in a different format", ids: readableBad.map((b) => b.id),
        found: `${readableBad.map((b) => `\u201C${b.value}\u201D (${b.id})`).join(", ")} uses day/month/year; the rest of the file uses year-month-day.`,
        did: "We read it as an Indian day/month/year date." });
    }
    const unreadableDates = badDates.filter((b) => !b.readable);
    if (unreadableDates.length) {
      add({ status: "flag", title: "Date we couldn't read", ids: unreadableDates.map((b) => b.id),
        found: `${unreadableDates.length} filing${unreadableDates.length === 1 ? " has" : "s have"} a missing or impossible date.`,
        did: "Accounts are still placed by their financial year; other events without a date are left out of the timeline." });
    }

    // 4. Records not listed in date order
    let outOfOrder = [];
    for (let i = 1; i < fileOrder.length; i++) {
      if (fileOrder[i].date < fileOrder[i - 1].date) outOfOrder.push(fileOrder[i].id);
    }
    outOfOrder = [...new Set(outOfOrder)];

    // 5. Accounts → one figure per financial year, in lakhs
    const accounts = records.filter((r) => /^accounts?$/i.test(r.form) || r.form.toLowerCase().includes("financial statement"));
    const converted = [];
    const textNumbers = [];
    const unusable = [];
    const filedEarly = [];
    const perFY = new Map();
    for (const rec of accounts) {
      const r = rec.raw;
      const fy = parseFY(r.financial_year);
      const unitKey = typeof r.unit === "string" ? r.unit.trim().toLowerCase() : null;
      const factor = unitKey && UNIT_TO_LAKH[unitKey];
      const rev = parseNumber(r.revenue);
      const prof = parseNumber(r.profit);
      if (fy === null || !factor || !rev) {
        const why = fy === null ? "no readable financial year" : !factor ? `unknown unit \u201C${r.unit ?? "missing"}\u201D` : "no readable revenue";
        unusable.push({ id: rec.id, why });
        continue;
      }
      if (rev.text || (prof && prof.text)) textNumbers.push(rec.id);
      if (factor !== 1) converted.push({ id: rec.id, unit: unitKey, fy });
      if (rec.date && rec.date < new Date(Date.UTC(fy + 1, 3, 1))) filedEarly.push(rec.id);
      const entry = {
        id: rec.id, fy, date: rec.date, unit: unitKey,
        revenue: rev.n * factor, profit: prof ? prof.n * factor : null,
        original: { revenue: r.revenue, profit: r.profit, unit: r.unit },
        revised: /revis/i.test(String(r.note || "")), flags: [],
      };
      if (!perFY.has(fy)) perFY.set(fy, []);
      perFY.get(fy).push(entry);
    }
    if (converted.length) {
      add({ status: "fixed", title: "Figures in different units", ids: converted.map((c) => c.id),
        found: `Most accounts are in lakhs, but ${converted.map((c) => `FY ${fyLabel(c.fy)} is in ${c.unit}`).join(" and ")}.`,
        did: "We converted every figure to ₹ lakh before comparing years. The original figure is shown next to each year." });
    }
    if (textNumbers.length) {
      add({ status: "fixed", title: "Numbers written as text", ids: textNumbers,
        found: "Some amounts are written as text (for example \u201C18,40,000\u201D).", did: "We read them as numbers." });
    }
    if (unusable.length) {
      add({ status: "flag", title: "Accounts we couldn't use", ids: unusable.map((u) => u.id),
        found: unusable.map((u) => `${u.id}: ${u.why}`).join("; ") + ".",
        did: "Left out of the revenue and profit charts." });
    }
    if (filedEarly.length) {
      add({ status: "flag", title: "Accounts filed before the year ended", ids: filedEarly,
        found: "These accounts are dated before their financial year closed on 31 March, which isn't possible.",
        did: "We still use the figures, but the date is probably wrong." });
    }

    // 6. More than one set of accounts for a year → use the revision / latest
    const years = [];
    const revisions = [];
    for (const [fy, list] of perFY) {
      list.sort((a, b) => (a.date || 0) - (b.date || 0));
      const chosen = list.find((e) => e.revised) ? list.filter((e) => e.revised).pop() : list[list.length - 1];
      const others = list.filter((e) => e !== chosen);
      if (others.length) {
        chosen.flags.push("revised");
        chosen.supersedes = others;
        revisions.push({ fy, chosen, others });
      }
      years.push(chosen);
    }
    years.sort((a, b) => a.fy - b.fy);
    if (revisions.length > 3) {
      // Many repeats: one summary card instead of a wall of identical ones.
      add({ status: "fixed", title: "Accounts filed more than once", ids: revisions.flatMap((rv) => rv.others.map((x) => x.id)).slice(0, 12),
        found: `${revisions.length} financial years have more than one set of accounts (FY ${revisions.slice(0, 5).map((rv) => fyLabel(rv.fy)).join(", ")}${revisions.length > 5 ? " and more" : ""}).`,
        did: "For each year we use the revised filing, or the latest one if none is marked revised." });
    }
    for (const rv of revisions.length > 3 ? [] : revisions) {
      const o = rv.others[0];
      add({ status: "fixed", title: "Accounts filed twice for one year", ids: [...rv.others.map((x) => x.id), rv.chosen.id],
        found: `FY ${fyLabel(rv.fy)} has an original filing (${o.id}: revenue ${fmt(o.revenue)}, profit ${fmt(o.profit)}) and a later ${rv.chosen.revised ? "revised " : ""}one (${rv.chosen.id}: revenue ${fmt(rv.chosen.revenue)}, profit ${fmt(rv.chosen.profit)}).`,
        did: `We use the ${rv.chosen.revised ? "revised" : "latest"} figures; the original is noted on that year.` });
    }

    // 7. A figure ~100× off its neighbours → almost certainly a unit label error
    for (let i = 0; i < years.length; i++) {
      const y = years[i];
      const neighbours = [years[i - 1], years[i + 1]].filter((n) => n && n.revenue > 0);
      if (!(y.revenue > 0) || neighbours.length === 0) continue;
      const ref = Math.exp(neighbours.reduce((s, n) => s + Math.log(n.revenue), 0) / neighbours.length);
      const ratio = y.revenue / ref;
      if (ratio > 1 / 10 && ratio < 10) continue; // within normal growth/decline
      for (const f of [100, 0.01, 1e5, 1e-5]) {
        const fixed = ratio * f;
        if (fixed > 1 / 3 && fixed < 3) {
          const from = UNIT_TO_LAKH[y.unit];
          const assumed = UNIT_NAME[from * f] || "a different unit";
          y.assumedUnit = { labelled: y.unit, assumed, before: y.revenue };
          y.revenue *= f;
          if (y.profit !== null) y.profit *= f;
          y.flags.push("unit-assumed");
          const prev = years[i - 1], next = years[i + 1];
          const up = f > 1;
          // Only claim "margin is in line" if the numbers actually say so.
          const margin = (e) => (e && e.profit !== null && e.revenue > 0 ? (e.profit / e.revenue) * 100 : null);
          const m = margin(y);
          const nm = neighbours.map(margin).filter((v) => v !== null);
          const steady = m !== null && nm.length && nm.every((v) => Math.abs(v - m) <= 3);
          add({ status: "assumed", title: "A year's unit looks mislabelled", ids: [y.id],
            found: `FY ${fyLabel(y.fy)} says \u201C${y.unit}\u201D, which would make revenue ${fmt(y.assumedUnit.before)}` +
              `${prev ? ` — ${up ? "down" : "up"} from ${fmt(prev.revenue)}` : ""}${next ? `, then ${prev ? "back " : ""}to ${fmt(next.revenue)}` : ""}.` +
              (steady
                ? ` Yet the profit margin (${m.toFixed(1)}%) is in line with the years around it (${nm.map((v) => v.toFixed(1) + "%").join(", ")}), so the business didn't change size — the label is wrong.`
                : " A jump that size in one year is far more likely to be a wrong unit label than a real change."),
            did: `We read it as ${assumed} (revenue ${fmt(y.revenue)}). This is our judgement; the filing itself isn't changed.` });
          break;
        }
      }
    }

    // 8. Gaps between the first and last year of accounts
    const missing = [];
    for (let i = 1; i < years.length; i++) {
      for (let fy = years[i - 1].fy + 1; fy < years[i].fy; fy++) missing.push(fy);
    }
    if (missing.length) {
      add({ status: "flag", title: "Missing year of accounts",
        found: `There are no ${unusable.length ? "usable " : ""}accounts for FY ${missing.map(fyLabel).join(", FY ")}.`,
        did: "We leave a visible gap in the charts and don't guess a figure or draw across it." });
    }

    // 9. Events (everything that isn't accounts)
    const isAccounts = new Set(accounts);
    const events = records.filter((r) => !isAccounts.has(r)).map((rec) => ({
      id: rec.id, form: rec.form, date: rec.date, raw: rec.raw,
      fy: rec.date ? fyStartOf(rec.date) : null, flags: [],
    }));

    // 9a. A loan repaid before it was registered
    const byForm = (re) => events.filter((e) => re.test(e.form));
    for (const repaid of byForm(/loan.*(repaid|satisf|closed)/i)) {
      const taken = byForm(/loan.*(regist|taken|created)/i).find((t) =>
        (t.raw.lender ?? null) === (repaid.raw.lender ?? null) &&
        (repaid.raw.amount_inr == null || t.raw.amount_inr === repaid.raw.amount_inr));
      if (!taken) {
        add({ status: "flag", title: "Loan repaid that was never registered", ids: [repaid.id],
          found: `${repaid.id} records a repayment, but there is no matching loan in the file.`, did: "Shown as filed." });
        continue;
      }
      if (repaid.date && taken.date && repaid.date < taken.date) {
        const est = estimateFromIds(repaid, records);
        repaid.flags.push("date-wrong");
        repaid.statedDate = repaid.date;
        if (est) { repaid.fy = est.fy; repaid.estimated = est; repaid.date = est.date; }
        add({ status: "assumed", title: "Loan repaid before it was taken", ids: [taken.id, repaid.id],
          found: `${repaid.id} says the ${taken.raw.lender || ""} loan was repaid on ${longDate(repaid.statedDate)}, but it was only registered on ${longDate(taken.date)} (${taken.id}).`,
          did: est
            ? `The date must be wrong. Filing IDs run in date order, and ${repaid.id} sits between ${est.before.id} (${longDate(est.before.date)}) and ${est.after.id} (${longDate(est.after.date)}). ` +
              (est.sameDayGuess
                ? `Keeping the same day and month, ${longDate(est.date)} is the only date in that window — most likely a typo in the year. We place it there, marked \u201Cdate estimated\u201D.`
                : `We place it in FY ${fyLabel(est.fy)}, marked \u201Cdate estimated\u201D.`)
            : "The date must be wrong; we show it with a warning and leave it out of the timeline." });
      }
    }

    // 9b. Annual returns are filed every year — note years without one
    const returnFYs = new Set(byForm(/annual return/i).map((e) => parseFY(e.raw.financial_year) ?? e.fy));
    const noReturn = years.map((y) => y.fy).filter((fy) => !returnFYs.has(fy));
    if (returnFYs.size > 0 && noReturn.length) {
      add({ status: "flag", title: "Annual returns missing for most years",
        found: `Companies file an annual return every year, but this file has them for only ${returnFYs.size} year${returnFYs.size === 1 ? "" : "s"} — none for FY ${noReturn.map(fyLabel).join(", ")}.`,
        did: "Noted only — this may be a gap in the extract rather than a missed filing. Shareholder counts are shown where we have them." });
    }

    if (outOfOrder.length) {
      add({ status: "fixed", title: "Filings not listed in date order", ids: outOfOrder,
        found: `${listIds(outOfOrder)} ${outOfOrder.length === 1 ? "is" : "are"} listed after filings that are dated later.`,
        did: "We sort everything by date (and by financial year for accounts), never by list position." });
    }

    events.sort((a, b) => (a.date || Infinity) - (b.date || Infinity));
    const inc = events.find((e) => /incorporat/i.test(e.form));

    // Changes to the numbers come first, then judgement calls, then notes.
    const rank = { assumed: 0, fixed: 1, flag: 2 };
    issues.sort((a, b) => rank[a.status] - rank[b.status]);

    return { company, incorporated: inc ? inc.date : null, incorporation: inc || null, years, missing, events, issues };
  }

  /** Uses the nearest filings by ID number to estimate when a mis-dated filing really happened. */
  function estimateFromIds(target, records) {
    const n = idNumber(target.id);
    if (n === null) return null;
    let before = null, after = null;
    for (const r of records) {
      if (r.id === target.id || !r.date) continue;
      const k = idNumber(r.id);
      if (k === null) continue;
      if (k < n && (!before || k > idNumber(before.id))) before = r;
      if (k > n && (!after || k < idNumber(after.id))) after = r;
    }
    if (!before || !after || before.date > after.date) return null;
    // Best guess: same day and month as written, in the one year that fits the window.
    const d = target.date;
    const fits = [];
    for (let y = before.date.getUTCFullYear(); d && y <= after.date.getUTCFullYear(); y++) {
      const c = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
      if (c >= before.date && c <= after.date) fits.push(c);
    }
    if (fits.length === 1) return { before, after, date: fits[0], fy: fyStartOf(fits[0]), sameDayGuess: true };
    const mid = new Date((before.date.getTime() + after.date.getTime()) / 2);
    return { before, after, date: mid, fy: fyStartOf(mid), sameDayGuess: false };
  }

  function listIds(ids) { return [...new Set(ids)].join(", "); }

  function fmt(lakh) {
    if (lakh === null || lakh === undefined) return "not given";
    const sign = lakh < 0 ? "\u2212" : "";
    const a = Math.abs(lakh);
    if (a >= 100) return `${sign}₹${(a / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} crore`;
    return `${sign}₹${a.toLocaleString("en-IN", { maximumFractionDigits: 2 })} lakh`;
  }

  function longDate(d) {
    return d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "an unknown date";
  }

  window.Clean = { analyse, InputError, fyLabel, fmt, longDate, parseDate };
})();
