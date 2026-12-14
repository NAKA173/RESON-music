import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("validate_sbom_schema", ROOT / "scripts/security/validate-sbom-schema.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)

META = "http://json-schema.org/draft-07/schema#"
PARENT = "https://example.invalid/schema/parent.json"
CHILD = "https://example.invalid/schema/child.json"


def schemas():
    return {
        PARENT: {"$id": PARENT, "$schema": META, "type": "object",
                 "required": ["fixture"], "properties": {"fixture": {"$ref": "child.json"}}},
        CHILD: {"$id": CHILD, "$schema": META, "type": "string"},
    }


class SbomSchemaTests(unittest.TestCase):
    def test_verified_blob_and_id(self):
        schema = schemas()[PARENT]
        raw = json.dumps(schema).encode("utf-8")
        blob = MODULE.git_blob_id(raw)
        self.assertEqual(MODULE.load_schema(raw, blob, PARENT), schema)
        with self.assertRaises(ValueError):
            MODULE.load_schema(raw + b" ", blob, PARENT)
        with self.assertRaises(ValueError):
            MODULE.load_schema(raw, blob, CHILD)

    def test_valid_and_invalid_documents(self):
        data = schemas()
        registry = MODULE.registry_for(data)
        self.assertEqual(MODULE.validate_document({"fixture": "ok"}, data[PARENT], registry), [])
        self.assertEqual(MODULE.validate_document({"fixture": 3}, data[PARENT], registry),
                         [{"path": ["fixture"], "keyword": "type"}])
        self.assertTrue(MODULE.validate_document({}, data[PARENT], registry))

    def test_unknown_reference_fails_without_network(self):
        data = schemas()
        del data[CHILD]
        with self.assertRaises(Exception):
            MODULE.validate_document({"fixture": "ok"}, data[PARENT], MODULE.registry_for(data))

    def test_versions_are_explicit(self):
        cdx = {"specVersion": "1.5", "bomFormat": "CycloneDX"}
        spdx = {"spdxVersion": "SPDX-2.3"}
        MODULE.require_versions(cdx, spdx)
        with self.assertRaises(ValueError):
            MODULE.require_versions({**cdx, "specVersion": "1.6"}, spdx)
        with self.assertRaises(ValueError):
            MODULE.require_versions(cdx, {"spdxVersion": "SPDX-3.0"})


if __name__ == "__main__":
    unittest.main()
