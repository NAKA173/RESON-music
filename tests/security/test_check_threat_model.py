import copy
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location("check_threat_model", ROOT / "scripts/security/check-threat-model.py")
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)
MODEL = json.loads((ROOT / "security/threat-models/reson.json").read_text(encoding="utf-8"))


class ThreatModelTests(unittest.TestCase):
    def setUp(self):
        self.model = copy.deepcopy(MODEL)
        self.cells = self.model["detail"]["diagrams"][0]["cells"]

    def test_draft_structure(self):
        self.assertEqual(MODULE.check_graph(self.model), [])

    def test_unresolved_high_threat_blocks_release(self):
        self.assertIn("Unresolved high-impact threat requires review", MODULE.check_graph(self.model, release=True))

    def test_duplicate_cell(self):
        self.cells.append(copy.deepcopy(self.cells[-1]))
        self.assertIn("Invalid or duplicate cell ID", MODULE.check_graph(self.model))

    def test_invalid_endpoint(self):
        flow = next(c for c in self.cells if c["shape"] == "flow")
        flow["target"]["cell"] = "missing-fixture"
        self.assertIn("Invalid flow endpoints", MODULE.check_graph(self.model))

    def test_node_requires_boundary(self):
        boundary = next(c for c in self.cells if c["shape"] == "trust-boundary-box")
        self.cells.remove(boundary)
        self.assertIn("Logical node must have one enclosing trust domain", MODULE.check_graph(self.model))

    def test_threat_counter(self):
        self.model["detail"]["threatTop"] = 0
        self.assertIn("Invalid threat counter", MODULE.check_graph(self.model))


if __name__ == "__main__":
    unittest.main()
