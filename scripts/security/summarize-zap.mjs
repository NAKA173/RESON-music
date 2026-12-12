import fs from "node:fs";
import assert from "node:assert/strict";

const [input, output] = process.argv.slice(2);
assert(input && output, "Expected input and output paths");
const report = JSON.parse(fs.readFileSync(input, "utf8"));
assert(Array.isArray(report.site) && report.site.length > 0, "Missing report site");
const counts = { informational: 0, low: 0, medium: 0, high: 0 };
const names = ["informational", "low", "medium", "high"];
for (const site of report.site) {
  assert.equal(new URL(site["@name"]).origin, "http://reson-dast-app:3000", "Unexpected report origin");
  assert(Array.isArray(site.alerts), "Missing alert array");
  for (const alert of site.alerts) {
    const risk = String(alert.riskcode ?? "");
    assert(/^[0-3]$/.test(risk), "Unexpected risk code");
    counts[names[Number(risk)]]++;
  }
}
fs.writeFileSync(output, JSON.stringify({
  schemaVersion: 1,
  scope: "anonymous disposable local application",
  mode: "report-only",
  sites: report.site.length,
  alertRuleCounts: counts,
  commit: process.env.GITHUB_SHA ?? "local",
  note: "Counts of reported alert rules, not verified vulnerability counts."
}, null, 2) + "\n");
