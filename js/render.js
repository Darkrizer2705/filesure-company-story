/*
 * render.js — draws the story from the cleaned data produced by clean.js.
 * Every piece of text from the file goes in through textContent (via h()),
 * never innerHTML, so a malicious upload can't inject markup.
 */
(function () {
  "use strict";
  const { fyLabel, fmt, longDate } = window.Clean;

  // ---------- DOM helpers ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    setProps(el, props);
    append(el, kids);
    return el;
  }
  const SVGNS = "http://www.w3.org/2000/svg";
  function s(tag, props, ...kids) {
    const el = document.createElementNS(SVGNS, tag);
    setProps(el, props);
    append(el, kids);
    return el;
  }
  function setProps(el, props) {
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.setAttribute("class", v);
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
  }
  function append(el, kids) {
    for (const c of kids.flat(Infinity)) {
      if (c === null || c === undefined || c === false) continue;
      el.append(c instanceof Node ? c : String(c));
    }
  }

  // ---------- formatting ----------
  const fmtINR = (rupees) => (typeof rupees === "number" && Number.isFinite(rupees) ? fmt(rupees / 1e5) : null);
  const shortFY = (fy) => `${String(fy % 100).padStart(2, "0")}-${String((fy + 1) % 100).padStart(2, "0")}`;
  const pct = (x) => `${Math.round(x)}%`;
  const margin = (y) => (y.profit !== null && y.revenue > 0 ? (y.profit / y.revenue) * 100 : null);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + "s"}`;
  const monthYear = (d) => d.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  function axisMoney(lakh, inCrore) {
    if (lakh === 0) return "₹0";
    const sign = lakh < 0 ? "\u2212" : "";
    const v = Math.abs(lakh);
    return inCrore
      ? `${sign}₹${+(v / 100).toFixed(2)} Cr`
      : `${sign}₹${+v.toFixed(1)} L`;
  }
  /** "as filed" text, e.g. "18,40,000 rupees" or "6.38 crores". */
  function asFiled(y) {
    const o = y.original;
    const n = (v) => (typeof v === "number" ? v.toLocaleString("en-IN") : String(v));
    return `${n(o.revenue)} / ${n(o.profit)} ${o.unit}`;
  }

  // ---------- 1. Summary ----------
  function summary(data) {
    const { years, events, issues } = data;
    const first = years[0];
    const last = years[years.length - 1];
    const sentences = [];

    const inc = data.incorporation;
    if (inc && inc.date) {
      const cap = fmtINR(inc.raw.capital_inr);
      const dirs = Array.isArray(inc.raw.directors) ? inc.raw.directors.length : 0;
      sentences.push(`Set up in ${monthYear(inc.date)}${cap ? ` with ${cap} of share capital` : ""}${dirs ? ` and ${plural(dirs, "director")}` : ""}.`);
    }

    if (years.length >= 2) {
      const r = last.revenue / first.revenue;
      const growth = r >= 1.5 ? `— about ${r >= 10 ? Math.round(r) : r.toFixed(1)} times larger` : "";
      sentences.push(
        `Revenue ${last.revenue >= first.revenue ? "grew" : "fell"} from ${fmt(first.revenue)} in FY ${fyLabel(first.fy)} to ${fmt(last.revenue)} in FY ${fyLabel(last.fy)} ${growth}`.trim() + "."
      );
      const withProfit = years.filter((y) => y.profit !== null);
      const losses = withProfit.filter((y) => y.profit < 0);
      if (withProfit.length) {
        sentences.push(
          losses.length === 0
            ? `It made a profit in all ${withProfit.length} years on record.`
            : `It made a profit in ${withProfit.length - losses.length} of ${withProfit.length} years; the loss${losses.length > 1 ? "es were" : " was"} in FY ${losses.map((y) => fyLabel(y.fy) + (y === first ? " (its first year)" : "")).join(" and FY ")}.`
        );
      }
    } else if (years.length === 1) {
      sentences.push(`Only one year of accounts is on file: FY ${fyLabel(first.fy)}, revenue ${fmt(first.revenue)}${first.profit !== null ? `, ${first.profit < 0 ? "loss" : "profit"} ${fmt(Math.abs(first.profit))}` : ""}.`);
    } else {
      sentences.push("There are no usable accounts in this file, so we can only show its events.");
    }

    const moves = [];
    const year = (e) => (e.date ? ` (${e.date.getUTCFullYear()}${e.estimated ? ", estimated" : ""})` : "");
    for (const e of events) {
      if (/share allot/i.test(e.form) && fmtINR(e.raw.raised_inr)) moves.push(`raised ${fmtINR(e.raw.raised_inr)} by issuing new shares${year(e)}`);
      else if (/loan.*regist/i.test(e.form) && fmtINR(e.raw.amount_inr)) moves.push(`borrowed ${fmtINR(e.raw.amount_inr)}${e.raw.lender ? ` from ${e.raw.lender}` : ""}${year(e)}`);
      else if (/loan.*repaid/i.test(e.form)) moves.push(`repaid that loan${year(e)}`);
    }
    const dirChanges = events.filter((e) => /director (left|joined|resigned|appointed)/i.test(e.form));
    if (dirChanges.length) {
      const yrs = [...new Set(dirChanges.filter((e) => e.date).map((e) => e.date.getUTCFullYear()))];
      moves.push(`changed ${dirChanges.length > 2 ? "directors" : "a director"}${yrs.length ? ` (${yrs.join(", ")})` : ""}`);
    }
    if (moves.length) {
      const list = moves.length > 1 ? moves.slice(0, -1).join(", ") + " and " + moves[moves.length - 1] : moves[0];
      sentences.push(`Along the way it ${list}.`);
    }

    // Key numbers
    const tiles = [];
    if (last) {
      tiles.push(tile(`Revenue, FY ${fyLabel(last.fy)}`, fmt(last.revenue),
        years.length >= 2 ? `${last.revenue >= first.revenue ? "Up" : "Down"} from ${fmt(first.revenue)} in FY ${fyLabel(first.fy)}` : "Only year on file"));
      if (last.profit !== null) {
        const m = margin(last);
        tiles.push(tile(`${last.profit < 0 ? "Loss" : "Profit"}, FY ${fyLabel(last.fy)}`, fmt(Math.abs(last.profit)),
          m !== null ? `${m.toFixed(1)}% of revenue` : "", last.profit < 0 ? "is-loss" : ""));
      }
    }
    if (years.length >= 2) {
      const span = last.fy - first.fy;
      const cagr = (Math.pow(last.revenue / first.revenue, 1 / span) - 1) * 100;
      if (Number.isFinite(cagr)) tiles.push(tile("Average yearly growth", `${cagr >= 0 ? "" : "\u2212"}${pct(Math.abs(cagr))}`, `Revenue, over ${plural(span, "year")}`));
    }
    const judged = issues.filter((i) => i.status === "assumed").length;
    tiles.push(h("a", { class: "tile tile--check", href: "#data-check" },
      h("span", { class: "tile__label" }, "Data check"),
      h("span", { class: "tile__value" }, issues.length ? plural(issues.length, "issue") : "No issues"),
      h("span", { class: "tile__note" }, issues.length ? `${judged ? plural(judged, "judgement call") + " · " : ""}all shown below \u2193` : "The filings were consistent")));

    return h("section", { class: "hero", "aria-labelledby": "company-name" },
      h("p", { class: "eyebrow" }, "Company story · from MCA filings"),
      h("h1", { id: "company-name" }, data.company),
      h("p", { class: "lede" }, sentences.join(" ")),
      h("div", { class: "tiles" }, tiles));
  }

  function tile(label, value, note, extra) {
    return h("div", { class: `tile ${extra || ""}`.trim() },
      h("span", { class: "tile__label" }, label),
      h("span", { class: "tile__value" }, value),
      note ? h("span", { class: "tile__note" }, note) : null);
  }

  // ---------- 2. Charts ----------
  function chartSection(data) {
    const { years, missing } = data;
    if (years.length === 0) return null;
    const first = years[0].fy, last = years[years.length - 1].fy;
    const slots = [];
    for (let fy = first; fy <= last; fy++) slots.push({ fy, year: years.find((y) => y.fy === fy) || null });
    if (slots.length > 40) slots.splice(0, slots.length - 40); // very long histories: show the latest 40 years

    const hasAssumed = years.some((y) => y.flags.includes("unit-assumed"));
    const hasProfit = years.some((y) => y.profit !== null);

    const legend = h("ul", { class: "chart-key" },
      hasAssumed ? h("li", null, h("span", { class: "key key--assumed", "aria-hidden": "true" }), "Unit corrected by us") : null,
      missing.length ? h("li", null, h("span", { class: "key key--missing", "aria-hidden": "true" }), "No accounts filed") : null,
      hasProfit ? h("li", null, h("span", { class: "key key--loss", "aria-hidden": "true" }), "Loss") : null);

    const charts = h("div", { class: "charts" },
      chartCard("Revenue", "revenue", slots),
      hasProfit ? chartCard("Profit after tax", "profit", slots) : null);

    return h("section", { class: "section", "aria-labelledby": "charts-h" },
      h("div", { class: "section__head" },
        h("h2", { id: "charts-h" }, "Revenue and profit"),
        h("p", { class: "section__sub" }, "Each bar is one financial year (April to March). All figures in ₹, converted to the same unit. Hover or tap a bar for details.")),
      charts, legend, tableView(slots));
  }

  function chartCard(title, key, slots) {
    const holder = h("div", { class: "chart", role: "group", "aria-label": `${title} by financial year` });
    const card = h("figure", { class: "card chart-card" }, h("figcaption", { class: "chart-card__title" }, title), holder);
    // Draw at the real pixel width so text stays crisp; redraw when the width changes.
    let lastW = 0;
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0 && Math.abs(w - lastW) > 4) { lastW = w; holder.replaceChildren(drawBars(slots, key, w)); }
    });
    ro.observe(holder);
    return card;
  }

  function niceTicks(min, max, count) {
    const span = max - min || Math.abs(max) || 1;
    const raw = span / count;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => st >= raw);
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
    return ticks;
  }

  function drawBars(slots, key, width) {
    const H = width < 420 ? 200 : 240;
    const pad = { top: 22, right: 8, bottom: 26, left: width < 420 ? 50 : 60 };
    const values = slots.filter((sl) => sl.year && sl.year[key] !== null).map((sl) => sl.year[key]);
    const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), width < 420 ? 3 : 4);
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const inCrore = Math.max(Math.abs(lo), Math.abs(hi)) >= 100;
    const plotW = width - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const y = (v) => pad.top + ((hi - v) / (hi - lo)) * plotH;
    const band = plotW / slots.length;
    const barW = Math.max(4, Math.min(36, band * 0.62));
    const labelEvery = band < 30 ? Math.ceil(30 / band) : 1;

    const svg = s("svg", { width, height: H, viewBox: `0 0 ${width} ${H}`, class: "bars", "aria-hidden": "false" });
    svg.append(s("defs", null,
      s("pattern", { id: `hatch-${key}`, width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 6, height: 6, class: "hatch-bg" }),
        s("line", { x1: 0, y1: 0, x2: 0, y2: 6, class: "hatch-line" }))));

    for (const t of ticks) {
      svg.append(s("line", { x1: pad.left, x2: width - pad.right, y1: y(t), y2: y(t), class: t === 0 ? "axis-zero" : "grid" }));
      svg.append(s("text", { x: pad.left - 8, y: y(t), class: "tick", "text-anchor": "end", "dominant-baseline": "middle" }, axisMoney(t, inCrore)));
    }

    const lastWithValue = [...slots].reverse().find((sl) => sl.year && sl.year[key] !== null);
    slots.forEach((sl, i) => {
      const cx = pad.left + band * i + band / 2;
      if (i % labelEvery === 0 || i === slots.length - 1) {
        svg.append(s("text", { x: cx, y: H - 8, class: "tick", "text-anchor": "middle" }, shortFY(sl.fy)));
      }
      const g = s("g", { class: "bar-g", tabindex: 0, role: "img", "aria-label": barLabel(sl, key) });
      if (!sl.year || sl.year[key] === null) {
        g.append(s("rect", { x: cx - barW / 2, y: pad.top, width: barW, height: plotH, rx: 3, class: "bar-missing" }));
        g.append(s("text", { x: cx, y: y(0) - 6, class: "tick tick--missing", "text-anchor": "middle" }, "—"));
      } else {
        const v = sl.year[key];
        const loss = v < 0;
        const y0 = y(0), y1 = y(v);
        const top = Math.min(y0, y1), hgt = Math.max(1.5, Math.abs(y1 - y0));
        const cls = ["bar", loss ? "bar--loss" : ""].join(" ");
        // Inline style, not the fill attribute: the stylesheet's .bar rule would override an attribute.
        const style = sl.year.flags.includes("unit-assumed") ? `fill:url(#hatch-${key})` : null;
        g.append(s("path", { d: roundedBar(cx - barW / 2, top, barW, hgt, Math.min(4, barW / 2), !loss), class: cls, style }));
        if (sl === lastWithValue || loss) {
          const ly = loss ? y1 + 14 : y1 - 7;
          g.append(s("text", { x: cx, y: ly, class: "bar-label", "text-anchor": "middle" }, axisMoney(v, inCrore && !loss)));
        }
      }
      // Generous invisible hit area: the full column, not just the bar.
      g.append(s("rect", { x: pad.left + band * i, y: pad.top, width: band, height: plotH, class: "hit" }));
      const show = () => Tip.show(g, tipContent(sl));
      g.addEventListener("pointerenter", show);
      g.addEventListener("focus", show);
      g.addEventListener("click", show);
      g.addEventListener("pointerleave", Tip.hide);
      g.addEventListener("blur", Tip.hide);
      svg.append(g);
    });
    return svg;
  }

  /** Bar with rounded corners only at the data end (top for gains, bottom for losses). */
  function roundedBar(x, y, w, hgt, r, roundTop) {
    r = Math.min(r, hgt);
    if (roundTop) {
      return `M${x},${y + hgt} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + hgt} Z`;
    }
    return `M${x},${y} V${y + hgt - r} Q${x},${y + hgt} ${x + r},${y + hgt} H${x + w - r} Q${x + w},${y + hgt} ${x + w},${y + hgt - r} V${y} Z`;
  }

  function barLabel(sl, key) {
    if (!sl.year) return `FY ${fyLabel(sl.fy)}: no accounts filed`;
    const v = sl.year[key];
    if (v === null) return `FY ${fyLabel(sl.fy)}: not given`;
    return `FY ${fyLabel(sl.fy)}: ${key === "profit" && v < 0 ? "loss of " + fmt(-v) : fmt(v)}`;
  }

  function tipContent(sl) {
    const y = sl.year;
    if (!y) return [h("strong", null, `FY ${fyLabel(sl.fy)}`), h("span", null, "No accounts on record for this year.")];
    const m = margin(y);
    return [
      h("strong", null, `FY ${fyLabel(y.fy)}`),
      h("span", null, `Revenue ${fmt(y.revenue)}`),
      y.profit !== null ? h("span", null, `${y.profit < 0 ? "Loss" : "Profit"} ${fmt(Math.abs(y.profit))}${m !== null ? ` (${m.toFixed(1).replace("-", "\u2212")}% margin)` : ""}`) : null,
      y.flags.includes("unit-assumed") ? h("em", null, `Filed as ${y.assumedUnit.labelled}; read as ${y.assumedUnit.assumed}`) : null,
      y.flags.includes("revised") ? h("em", null, "Revised accounts used") : null,
    ];
  }

  // Shared tooltip
  const Tip = {
    el: null,
    show(target, content) {
      if (!this.el) { this.el = h("div", { class: "tip", role: "status" }); document.body.append(this.el); }
      this.el.replaceChildren(...content.filter(Boolean));
      this.el.hidden = false;
      const r = target.getBoundingClientRect();
      const tw = this.el.offsetWidth, th = this.el.offsetHeight;
      let left = r.left + r.width / 2 - tw / 2 + window.scrollX;
      left = Math.max(8 + window.scrollX, Math.min(left, window.scrollX + document.documentElement.clientWidth - tw - 8));
      let top = r.top + window.scrollY - th - 8;
      if (top < window.scrollY + 8) top = r.bottom + window.scrollY + 8;
      this.el.style.left = `${left}px`;
      this.el.style.top = `${top}px`;
    },
    hide() { if (Tip.el) Tip.el.hidden = true; },
  };
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest || !e.target.closest(".bar-g")) Tip.hide(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") Tip.hide(); });

  function tableView(slots) {
    const rows = slots.map((sl) => {
      const y = sl.year;
      if (!y) return h("tr", { class: "row-missing" }, h("th", { scope: "row" }, `FY ${fyLabel(sl.fy)}`), h("td", { colspan: 4 }, "No accounts filed"));
      const m = margin(y);
      return h("tr", null,
        h("th", { scope: "row" }, `FY ${fyLabel(y.fy)}`),
        h("td", { class: "num" }, fmt(y.revenue)),
        h("td", { class: `num ${y.profit < 0 ? "is-loss" : ""}` }, y.profit === null ? "—" : fmt(y.profit)),
        h("td", { class: "num" }, m === null ? "—" : `${m.toFixed(1)}%`),
        h("td", { class: "asfiled" }, asFiled(y), y.flags.includes("unit-assumed") ? " *" : ""));
    });
    return h("details", { class: "table-view" },
      h("summary", null, "Show the figures as a table"),
      h("div", { class: "table-scroll" },
        h("table", null,
          h("thead", null, h("tr", null, h("th", { scope: "col" }, "Year"), h("th", { scope: "col", class: "num" }, "Revenue"),
            h("th", { scope: "col", class: "num" }, "Profit"), h("th", { scope: "col", class: "num" }, "Margin"), h("th", { scope: "col" }, "As filed (revenue / profit)"))),
          h("tbody", null, rows))));
  }

  // ---------- 3. Year by year ----------
  function timeline(data) {
    const { years, events } = data;
    const fys = new Set([...years.map((y) => y.fy), ...events.filter((e) => e.fy !== null).map((e) => e.fy)]);
    if (fys.size === 0) return null;
    const all = [...fys].sort((a, b) => a - b);
    const firstFY = all[0], lastFY = all[all.length - 1];
    const items = [];
    for (let fy = firstFY; fy <= lastFY; fy++) {
      const y = years.find((x) => x.fy === fy) || null;
      const evs = events.filter((e) => e.fy === fy);
      if (!y && evs.length === 0 && !(fy > years[0]?.fy && fy < years[years.length - 1]?.fy)) continue;
      const prev = [...years].reverse().find((x) => x.fy < fy) || null;
      items.push(yearCard(fy, y, prev, evs, y === years[0]));
    }
    const undated = events.filter((e) => e.fy === null);
    if (undated.length) items.push(h("li", { class: "year card" }, h("h3", { class: "year__title" }, "Date unknown"), eventList(undated)));

    return h("section", { class: "section", "aria-labelledby": "timeline-h" },
      h("div", { class: "section__head" },
        h("h2", { id: "timeline-h" }, "What happened, year by year"),
        h("p", { class: "section__sub" }, "Financial years run from 1 April to 31 March. Events are placed in the year they were filed.")),
      h("ol", { class: "years" }, items));
  }

  function yearCard(fy, y, prev, evs, isFirst) {
    const head = h("div", { class: "year__head" },
      h("h3", { class: "year__title" }, `FY ${fyLabel(fy)}`),
      y ? h("div", { class: "year__figs" },
        fig("Revenue", fmt(y.revenue)),
        y.profit !== null ? fig(y.profit < 0 ? "Loss" : "Profit", fmt(Math.abs(y.profit)), y.profit < 0 ? "is-loss" : "") : null)
        : h("span", { class: "pill pill--missing" }, "No accounts on record"));

    let line = null;
    if (y) {
      let rev;
      if (isFirst || !prev) rev = `First accounts on record: revenue of ${fmt(y.revenue)}`;
      else {
        const r = y.revenue / prev.revenue;
        const vs = prev.fy !== fy - 1 ? ` (compared with FY ${fyLabel(prev.fy)}, as the year between is missing)` : "";
        rev = r >= 2 ? `Revenue grew ${r.toFixed(1)}× to ${fmt(y.revenue)}${vs}`
          : r >= 1 ? `Revenue grew ${pct((r - 1) * 100)} to ${fmt(y.revenue)}${vs}`
          : `Revenue fell ${pct((1 - r) * 100)} to ${fmt(y.revenue)}${vs}`;
      }
      const m = margin(y);
      const prof = y.profit === null ? "" : y.profit < 0 ? `, with a loss of ${fmt(-y.profit)}` : `, with a profit of ${fmt(y.profit)}${m !== null ? ` (${m.toFixed(1)}% of revenue)` : ""}`;
      line = h("p", { class: "year__line" }, rev + prof + ".");
    }

    const notes = [];
    if (y && y.flags.includes("unit-assumed")) notes.push(note("assumed", `Filed as ${asFiled(y)}. We read it as ${y.assumedUnit.assumed} — see the data check.`));
    if (y && y.flags.includes("revised")) {
      const o = y.supersedes[0];
      notes.push(note("fixed", `Revised accounts used. The original filing (${o.id}) said revenue ${fmt(o.revenue)}, profit ${fmt(o.profit)}.`));
    }
    if (y && y.unit !== "lakhs" && !y.flags.includes("unit-assumed")) notes.push(note("fixed", `Filed in ${y.unit} (${asFiled(y)}); converted.`));

    return h("li", { class: `year card ${y ? "" : "year--missing"}`.trim() },
      head, line, evs.length ? eventList(evs) : null, notes.length ? h("ul", { class: "year__notes" }, notes) : null);
  }

  function fig(label, value, extra) {
    return h("div", { class: `fig ${extra || ""}`.trim() }, h("span", { class: "fig__label" }, label), h("span", { class: "fig__value" }, value));
  }
  function note(status, text) {
    return h("li", { class: `note note--${status}` }, statusPill(status), h("span", null, text));
  }

  function eventList(evs) {
    return h("ul", { class: "events" }, evs.map((e) => {
      const d = describeEvent(e);
      return h("li", { class: "event" },
        h("span", { class: `tag tag--${d.kind}` }, d.tag),
        h("div", { class: "event__body" },
          h("span", null, d.text),
          h("span", { class: "event__meta" }, e.date ? `${e.estimated ? "Estimated " : ""}${longDate(e.date)} · ${e.id}` : e.id),
          e.flags.includes("date-wrong") ? h("span", { class: "event__warn" }, statusPill("assumed"), ` Filed with the date ${longDate(e.statedDate)}, before the loan existed.`) : null));
    }));
  }

  function describeEvent(e) {
    const r = e.raw;
    const f = e.form;
    const name = typeof r.name === "string" ? r.name : "A director";
    if (/incorporat/i.test(f)) {
      const cap = fmtINR(r.capital_inr);
      const dirs = Array.isArray(r.directors) ? r.directors.filter((x) => typeof x === "string") : [];
      return { kind: "company", tag: "Company", text: `Company incorporated${cap ? ` with ${cap} share capital` : ""}.${dirs.length ? ` Directors: ${dirs.join(" and ")}.` : ""}` };
    }
    if (/share allot/i.test(f)) {
      const raised = fmtINR(r.raised_inr);
      const per = r.shares > 0 && r.raised_inr > 0 ? ` (₹${(r.raised_inr / r.shares).toLocaleString("en-IN", { maximumFractionDigits: 2 })} a share)` : "";
      return { kind: "capital", tag: "Capital", text: `Issued ${typeof r.shares === "number" ? r.shares.toLocaleString("en-IN") + " " : ""}new shares${raised ? `, raising ${raised}${per}` : ""}.` };
    }
    if (/loan.*regist/i.test(f)) return { kind: "loan", tag: "Loan", text: `Took a loan of ${fmtINR(r.amount_inr) || "an unstated amount"}${r.lender ? ` from ${r.lender}` : ""}.` };
    if (/loan.*repaid/i.test(f)) return { kind: "loan", tag: "Loan", text: `Repaid the ${fmtINR(r.amount_inr) || ""} loan${r.lender ? ` from ${r.lender}` : ""}.`.replace("  ", " ") };
    if (/director (left|resigned)/i.test(f)) return { kind: "board", tag: "Board", text: `${name} stepped down as a director.` };
    if (/director (joined|appointed)/i.test(f)) return { kind: "board", tag: "Board", text: `${name} joined as a director.` };
    if (/annual return/i.test(f)) {
      const n = typeof r.shareholders === "number" ? `: ${plural(r.shareholders, "shareholder")}` : "";
      return { kind: "return", tag: "Return", text: `Annual return${r.financial_year ? ` for FY ${r.financial_year}` : ""}${n}.` };
    }
    return { kind: "other", tag: "Filing", text: `${f} filed.` };
  }

  // ---------- 4. Data check ----------
  const STATUS = {
    assumed: { label: "Our judgement", icon: "!" },
    fixed: { label: "Fixed", icon: "\u2713" },
    flag: { label: "Noted", icon: "i" },
  };
  function statusPill(status) {
    const st = STATUS[status];
    return h("span", { class: `pill pill--${status}` }, h("span", { class: "pill__icon", "aria-hidden": "true" }, st.icon), st.label);
  }

  function dataCheck(data) {
    const { issues } = data;
    const count = (st) => issues.filter((i) => i.status === st).length;
    const body = issues.length === 0
      ? h("p", { class: "card empty" }, "We didn't find any problems in these filings.")
      : h("ol", { class: "issues" }, issues.map((i, n) =>
        h("li", { class: `issue card issue--${i.status}` },
          h("div", { class: "issue__head" },
            h("span", { class: "issue__num" }, String(n + 1)),
            h("h3", { class: "issue__title" }, i.title),
            statusPill(i.status)),
          h("dl", { class: "issue__body" },
            h("dt", null, "What we found"), h("dd", null, i.found),
            h("dt", null, "What we did"), h("dd", null, i.did)),
          i.ids.length ? h("p", { class: "issue__ids" }, "Filings: ", i.ids.map((id) => h("code", null, id))) : null)));

    return h("section", { class: "section", id: "data-check", "aria-labelledby": "check-h", tabindex: "-1" },
      h("div", { class: "section__head" },
        h("h2", { id: "check-h" }, "What we found in the data"),
        h("p", { class: "section__sub" },
          issues.length
            ? `Filings often contain mistakes. We checked these before drawing anything: ${[
              count("fixed") && `${count("fixed")} fixed`,
              count("assumed") && `${plural(count("assumed"), "judgement call")} we made (and why)`,
              count("flag") && `${count("flag")} noted for you to check`].filter(Boolean).join(", ")}. The original file is never changed.`
            : "We ran every check and the filings were consistent.")),
      body);
  }

  function render(root, data) {
    root.replaceChildren(...[summary(data), chartSection(data), timeline(data), dataCheck(data)].filter(Boolean));
  }

  window.Render = { render, h };
})();
