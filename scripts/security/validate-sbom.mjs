import fs from "node:fs";
import assert from "node:assert/strict";
const cdx = JSON.parse(fs.readFileSync("sbom.cdx.json", "utf8"));
const spdx = JSON.parse(fs.readFileSync("sbom.spdx.json", "utf8"));
assert.equal(cdx.bomFormat, "CycloneDX");
assert(/^1\.\d+$/.test(cdx.specVersion ?? ""), "Unexpected CycloneDX version");
assert(Number.isInteger(cdx.version) && cdx.version > 0, "Invalid BOM version");
assert(cdx.metadata?.component?.name === "reson-music", "Wrong CycloneDX root component");
assert(Array.isArray(cdx.components) && cdx.components.length > 0, "Missing components");
for (const c of cdx.components) {
  assert(typeof c.name === "string" && c.name.length > 0, "Missing component name");
  assert(typeof c.type === "string" && c.type.length > 0, "Missing component type");
}
assert(/^SPDX-2\.\d+$/.test(spdx.spdxVersion ?? ""), "Unexpected SPDX version");
assert.equal(spdx.SPDXID, "SPDXRef-DOCUMENT");
assert.equal(spdx.dataLicense, "CC0-1.0");
assert(Array.isArray(spdx.packages) && spdx.packages.length > 0, "Missing packages");
for (const p of spdx.packages) {
  assert(typeof p.name === "string" && p.name.length > 0, "Missing package name");
  assert(typeof p.SPDXID === "string" && p.SPDXID.startsWith("SPDXRef-"), "Invalid SPDX package ID");
}
assert(spdx.packages.some(p => p.name === "reson-music"), "Wrong SPDX root package");
console.log("CycloneDX components:", cdx.components.length, "SPDX packages:", spdx.packages.length);
console.log("Structural checks passed (not full specification schema validation).");
