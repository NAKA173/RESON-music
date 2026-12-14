import csv
import importlib.util
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("check_asvs", ROOT / "scripts/security/check-asvs.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
CAT = ROOT / "security/asvs/catalogue.json"
CSV = ROOT / "security/asvs/requirements.csv"


class CheckAsvsTests(unittest.TestCase):
    def test_inventory_and_unassessed_release(self):
        self.assertEqual(MODULE.validate(CAT, CSV), [])
        self.assertEqual(len(MODULE.validate(CAT, CSV, release=True)), 345)

    def modified(self, change):
        with CSV.open(encoding="utf-8", newline="") as source:
            rows = list(csv.DictReader(source))
        change(rows)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "modified.csv"
            with path.open("w", encoding="utf-8", newline="") as output:
                writer = csv.DictWriter(output, fieldnames=MODULE.FIELDS)
                writer.writeheader()
                writer.writerows(rows)
            return MODULE.validate(CAT, path)

    def test_duplicate_and_missing(self):
        self.assertTrue(self.modified(lambda rows: rows.__setitem__(1, rows[0].copy())))

    def test_unsubstantiated_verification(self):
        self.assertTrue(self.modified(lambda rows: rows[0].update(status="verified", applicability="applicable")))

    def test_level_mismatch(self):
        self.assertTrue(self.modified(lambda rows: rows[0].update(level="9")))

    def test_documented_evidence(self):
        self.assertEqual(self.modified(lambda rows: rows[0].update(status="verified", applicability="applicable", owner="reviewer", evidence="test evidence reference")), [])

    def test_non_applicability_requires_rationale(self):
        self.assertTrue(self.modified(lambda rows: rows[0].update(status="not_applicable", applicability="not_applicable")))


if __name__ == "__main__":
    unittest.main()
