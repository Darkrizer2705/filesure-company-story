// Edge-case checks for js/clean.js. Run: node tests/edge-cases.js
// No test framework: each check prints PASS/FAIL and the process exits 1 on any failure.
const fs = require("fs"), path = require("path"), vm = require("vm");
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/clean.js"), "utf8"), ctx);
const { analyse, InputError } = ctx.window.Clean;

let failed = 0;
function check(name, fn) {
  try { fn(); console.log("PASS", name); }
  catch (e) { failed++; console.log("FAIL", name, "\n    ", e.message); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function throwsInputError(raw) {
  try { analyse(raw); } catch (e) { assert(e instanceof InputError, "threw a crash instead of a friendly message: " + e.message); return e.message; }
  throw new Error("expected a friendly error, got a result");
}
const acc = (id, fy, rev, extra = {}) => ({ id, form: "Accounts", filed: `${+fy.slice(0, 4) + 1}-10-15`, financial_year: fy, unit: "lakhs", revenue: rev, profit: rev / 10, ...extra });
const titles = (r) => r.issues.map((i) => i.title);

// --- The sample file: every planted problem is found ---
const sample = analyse(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/filings.json"), "utf8")));
check("sample: 9 issues found", () => assert(sample.issues.length === 9, `got ${sample.issues.length}: ${titles(sample)}`));
check("sample: FY 2020-21 missing", () => assert(sample.missing.join() === "2020", sample.missing.join()));
check("sample: duplicate S1081 counted once", () => assert(sample.years.filter((y) => y.fy === 2018).length === 1));
check("sample: FY 2021-22 uses revised figures", () => assert(sample.years.find((y) => y.fy === 2021).revenue === 412.9));
check("sample: FY 2016-17 rupees → 18.4 lakh", () => assert(Math.abs(sample.years[0].revenue - 18.4) < 1e-9));
check("sample: FY 2022-23 crores → 638 lakh", () => assert(Math.abs(sample.years.find((y) => y.fy === 2022).revenue - 638) < 1e-9));
check("sample: FY 2023-24 read as crores", () => assert(Math.abs(sample.years.find((y) => y.fy === 2023).revenue - 891) < 1e-9));
check("sample: loan repayment estimated 30 Jun 2023", () => {
  const e = sample.events.find((x) => x.id === "S1190");
  assert(e.date.toISOString().startsWith("2023-06-30") && e.statedDate.toISOString().startsWith("2019-06-30"));
});

// --- Empty and wrong input: friendly messages, never crashes ---
check("null", () => throwsInputError(null));
check("array instead of object", () => throwsInputError([1, 2]));
check("no filings key", () => throwsInputError({ company: "X" }));
check("filings is not a list", () => throwsInputError({ company: "X", filings: "lots" }));
check("empty filings", () => throwsInputError({ company: "X", filings: [] }));
check("only junk rows", () => throwsInputError({ company: "X", filings: [1, "a", null] }));
check("over 5,000 filings", () => throwsInputError({ company: "X", filings: Array(5001).fill({}) }));

// --- Messy but readable input: handled and reported ---
check("missing company name", () => assert(analyse({ filings: [acc("A", "2023-24", 10)] }).company === "Unnamed company"));
check("very long company name is shortened", () => assert(analyse({ company: "x".repeat(1000), filings: [acc("A", "2023-24", 10)] }).company.length <= 201));
check("impossible date 31/02/2021 is flagged", () => assert(titles(analyse({ company: "X", filings: [acc("A", "2020-21", 10, { filed: "31/02/2021" })] })).includes("Date we couldn't read")));
check("numbers written as text are read", () => {
  const r = analyse({ company: "X", filings: [acc("A", "2023-24", "1,20,000", { unit: "rupees" })] });
  assert(Math.abs(r.years[0].revenue - 1.2) < 1e-9 && titles(r).includes("Numbers written as text"));
});
check("unknown unit is left out, not guessed", () => {
  const r = analyse({ company: "X", filings: [acc("A", "2023-24", 10, { unit: "bananas" })] });
  assert(r.years.length === 0 && titles(r).includes("Accounts we couldn't use"));
});
check("normal growth is NOT flagged as a unit error", () => {
  const r = analyse({ company: "X", filings: [acc("A", "2020-21", 10), acc("B", "2021-22", 40), acc("C", "2022-23", 90)] });
  assert(!titles(r).includes("A year's unit looks mislabelled"), titles(r).join());
});
check("many revisions grouped into one card", () => {
  const f = []; for (let y = 2000; y < 2010; y++) { const fy = `${y}-${String((y + 1) % 100).padStart(2, "0")}`; f.push(acc(`O${y}`, fy, 10), acc(`R${y}`, fy, 11, { note: "Revised", filed: `${y + 1}-12-01` })); }
  const r = analyse({ company: "X", filings: f });
  assert(r.issues.filter((i) => /more than once|twice/.test(i.title)).length === 1);
});
check("clean file has no issues", () => assert(analyse({ company: "X", filings: [acc("A", "2022-23", 10), acc("B", "2023-24", 12)] }).issues.length === 0));

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
