// Runs js/clean.js in Node against a filings file and prints what it found.
// Usage: node tests/run-clean.js data/filings.json
const fs = require("fs"), path = require("path"), vm = require("vm");
const ctx = { window: {}, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "../js/clean.js"), "utf8"), ctx);
const { analyse, fyLabel } = ctx.window.Clean;
const r = analyse(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
console.log(r.company, "| incorporated", r.incorporated && r.incorporated.toISOString().slice(0, 10));
for (const y of r.years) console.log(`  FY ${fyLabel(y.fy)}  rev ${y.revenue.toFixed(2)} L  profit ${y.profit.toFixed(2)} L  ${y.flags.join(",")}`);
console.log("missing:", r.missing.map(fyLabel));
for (const e of r.events) console.log(`  ${e.date ? e.date.toISOString().slice(0,10) : "?"} FY ${e.fy===null?"?":fyLabel(e.fy)} ${e.id} ${e.form} ${e.flags.join(",")}`);
console.log(`\n${r.issues.length} issues:`);
for (const i of r.issues) console.log(`- [${i.status}] ${i.title} (${i.ids.join(", ")})\n    found: ${i.found}\n    did:   ${i.did}`);
