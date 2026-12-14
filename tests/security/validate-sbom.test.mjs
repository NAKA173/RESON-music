import test from "node:test";
import assert from "node:assert/strict";
import { validateSbom } from "../../scripts/security/validate-sbom.mjs";

function fixture() {
  const manifest = { name: "reson-music", version: "0.1.0" };
  const lock = { packages: { "": { ...manifest } } };
  const purl = "pkg:npm/reson-music@0.1.0";
  const rootID = "SPDXRef-Package-reson-music-0.1.0";
  const cdx = {
    bomFormat: "CycloneDX", specVersion: "1.5", version: 1,
    metadata: { component: { name: "RESON-music", type: "application", version: manifest.version, purl } },
    components: [{ name: "fixture-library", type: "library" }]
  };
  const spdx = {
    spdxVersion: "SPDX-2.3", SPDXID: "SPDXRef-DOCUMENT", dataLicense: "CC0-1.0",
    packages: [{
      name: manifest.name, versionInfo: manifest.version, packageFileName: "", SPDXID: rootID,
      externalRefs: [{ referenceType: "purl", referenceLocator: purl }]
    }],
    relationships: [{ spdxElementId: "SPDXRef-DOCUMENT", relationshipType: "DESCRIBES", relatedSpdxElement: rootID }]
  };
  return { cdx, spdx, manifest, lock };
}

const check = ({ cdx, spdx, manifest, lock }) => validateSbom(cdx, spdx, manifest, lock);

test("accepts npm checkout-directory display name when PURL matches", () => {
  assert.deepEqual(check(fixture()), { components: 1, packages: 1 });
});

test("rejects mismatched CycloneDX package identity", () => {
  const data = fixture();
  data.cdx.metadata.component.purl = "pkg:npm/another-project@0.1.0";
  assert.throws(() => check(data), /root PURL/);
});

test("rejects a missing SPDX document-to-root relationship", () => {
  const data = fixture();
  data.spdx.relationships = [];
  assert.throws(() => check(data), /root relationship/);
});

test("rejects inconsistent lockfile identity", () => {
  const data = fixture();
  data.lock.packages[""].version = "0.0.0";
  assert.throws(() => check(data), /Lockfile root version/);
});
