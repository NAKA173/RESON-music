import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export function validateSbom(cdx, spdx, manifest, lock) {
  assert(typeof manifest.name === "string" && typeof manifest.version === "string", "Missing project identity");
  assert.equal(lock.packages?.[""]?.name, manifest.name, "Lockfile root name mismatch");
  assert.equal(lock.packages?.[""]?.version, manifest.version, "Lockfile root version mismatch");
  const expectedPurl = `pkg:npm/${manifest.name}@${manifest.version}`;
  assert.equal(cdx.bomFormat, "CycloneDX");
  assert(/^1\.\d+$/.test(cdx.specVersion ?? ""), "Unexpected CycloneDX version");
  assert(Number.isInteger(cdx.version) && cdx.version > 0, "Invalid BOM version");
  const root = cdx.metadata?.component;
  // npm may use the checkout directory (RESON-music) as the display name.
  // The root PURL and version, not that directory spelling, identify the package.
  assert(typeof root?.name === "string" && root.name.length > 0, "Missing CycloneDX root name");
  assert.equal(root.type, "application", "Wrong CycloneDX root type");
  assert.equal(root.purl, expectedPurl, "Wrong CycloneDX root PURL");
  assert.equal(root.version, manifest.version, "Wrong CycloneDX root version");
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
  const spdxRoots = spdx.packages.filter(p =>
    p.name === manifest.name && p.versionInfo === manifest.version &&
    p.packageFileName === "" &&
    p.externalRefs?.some(ref => ref.referenceType === "purl" && ref.referenceLocator === expectedPurl)
  );
  assert.equal(spdxRoots.length, 1, "Wrong or ambiguous SPDX root package");
  assert(spdx.relationships?.some(r => r.spdxElementId === spdx.SPDXID &&
    r.relationshipType === "DESCRIBES" &&
    r.relatedSpdxElement === spdxRoots[0].SPDXID), "Missing SPDX root relationship");
  return { components: cdx.components.length, packages: spdx.packages.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const read = path => JSON.parse(fs.readFileSync(path, "utf8"));
  const counts = validateSbom(read("sbom.cdx.json"), read("sbom.spdx.json"), read("package.json"), read("package-lock.json"));
  console.log("CycloneDX components:", counts.components, "SPDX packages:", counts.packages);
  console.log("Structural checks passed (not full specification schema validation).");
}
