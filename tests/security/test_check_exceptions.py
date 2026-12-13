import copy
from datetime import date
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("check_exceptions", ROOT / "scripts/security/check-exceptions.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
TODAY = date(2026, 12, 13)


def valid_entry():
    return {
        "id": "EXC-FIXTURE-1",
        "reference": "fixture-control",
        "scope": "synthetic test",
        "severity": "low",
        "justification": "fixture justification",
        "riskOwner": "fixture owner",
        "compensatingControl": "fixture control",
        "approvedBy": "fixture reviewer",
        "approvedOn": "2026-12-01",
        "expiresOn": "2026-12-31",
        "evidenceRef": "restricted-evidence-fixture",
    }


class ExceptionTests(unittest.TestCase):
    def check(self, entries):
        return MODULE.validate({"schemaVersion": 1, "exceptions": entries}, TODAY)

    def test_empty_register(self):
        self.assertEqual(self.check([]), [])

    def test_valid_record(self):
        self.assertEqual(self.check([valid_entry()]), [])

    def test_expired_on_expiry_date(self):
        entry = valid_entry()
        entry["expiresOn"] = "2026-12-13"
        self.assertTrue(any("expired" in error for error in self.check([entry])))

    def test_duplicate_id(self):
        entry = valid_entry()
        self.assertTrue(self.check([entry, copy.deepcopy(entry)]))

    def test_unapproved_and_missing_fields(self):
        entry = valid_entry()
        entry["approvedBy"] = ""
        self.assertTrue(self.check([entry]))
        del entry["approvedBy"]
        self.assertTrue(self.check([entry]))

    def test_invalid_dates_and_future_approval(self):
        for approval, expiry in [("2026-02-30", "2026-12-31"), ("2026-12-14", "2026-12-31"), ("2026-12-01", "2026-11-30")]:
            with self.subTest(approval=approval, expiry=expiry):
                entry = valid_entry()
                entry.update(approvedOn=approval, expiresOn=expiry)
                self.assertTrue(self.check([entry]))

    def test_invalid_version_and_severity(self):
        self.assertTrue(MODULE.validate({"schemaVersion": True, "exceptions": []}, TODAY))
        entry = valid_entry()
        entry["severity"] = "unknown"
        self.assertTrue(self.check([entry]))

    def test_duplicate_json_key(self):
        with self.assertRaises(ValueError):
            MODULE.unique_keys([("id", "a"), ("id", "b")])


if __name__ == "__main__":
    unittest.main()
