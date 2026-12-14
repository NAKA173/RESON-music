"""Check a versioned Threat Dragon draft without asserting security approval."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
UPSTREAM_COMMIT = "8c0edb2295a1587684324646c8507fd56ba9a197"
SCHEMA_BLOB = "c8fab1c855bf8e08da24892b8cb153695a19c17c"
SCHEMA_URL = f"https://raw.githubusercontent.com/OWASP/threat-dragon/{UPSTREAM_COMMIT}/td.vue/src/assets/schema/threat-dragon-v2.schema.json"
SCHEMA_ID = "https://github.com/OWASP/threat-dragon/tree/main/td.vue/src/assets/schema/threat-dragon-v2.schema.json"
NODE_TYPES = {"actor": "tm.Actor", "process": "tm.Process", "store": "tm.Store"}
STRIDE = {
    "Spoofing", "Tampering", "Repudiation", "Information disclosure",
    "Denial of service", "Elevation of privilege",
}
SEVERITIES = {"Low", "Medium", "High"}
STATUSES = {"NA", "Open", "Mitigated", "Accepted", "Transferred", "Avoided", "Eliminated"}


def check_graph(model, release=False):
    errors = []
    if model.get("version") != "2.0":
        errors.append("Expected Threat Dragon v2 model format")
    detail = model["detail"]
    diagrams = detail["diagrams"]
    if not isinstance(diagrams, list) or not diagrams:
        return errors + ["Missing diagram"]
    diagram_ids, cell_ids, threat_ids, numbers = set(), set(), set(), set()
    for diagram in diagrams:
        did = diagram["id"]
        if type(did) is not int or did < 0 or did in diagram_ids:
            errors.append("Invalid or duplicate diagram ID")
        diagram_ids.add(did)
        if diagram.get("version") != "2.0" or diagram.get("diagramType") != "STRIDE":
            errors.append("Diagram format or methodology mismatch")
        cells = diagram["cells"]
        nodes = {c["id"] for c in cells if c.get("shape") in NODE_TYPES}
        boundaries = [c for c in cells if c.get("shape") == "trust-boundary-box"]
        if not nodes or not boundaries:
            errors.append("Diagram requires nodes and explicit trust boundaries")
        for cell in cells:
            cid = cell["id"]
            if not isinstance(cid, str) or not cid or cid in cell_ids:
                errors.append("Invalid or duplicate cell ID")
            cell_ids.add(cid)
            data, shape = cell["data"], cell["shape"]
            if shape in NODE_TYPES:
                if data.get("type") != NODE_TYPES[shape] or data.get("isTrustBoundary") is not False:
                    errors.append("Node type mismatch")
                # Require every logical node to be wholly inside exactly one boundary.
                x, y = cell["position"]["x"], cell["position"]["y"]
                w, h = cell["size"]["width"], cell["size"]["height"]
                containing = [
                    b for b in boundaries
                    if b["position"]["x"] <= x and b["position"]["y"] <= y
                    and b["position"]["x"] + b["size"]["width"] >= x + w
                    and b["position"]["y"] + b["size"]["height"] >= y + h
                ]
                if len(containing) != 1:
                    errors.append("Logical node must have one enclosing trust domain")
            elif shape == "flow":
                source, target = cell["source"].get("cell"), cell["target"].get("cell")
                if source not in nodes or target not in nodes or source == target:
                    errors.append("Invalid flow endpoints")
                if data.get("type") != "tm.Flow" or data.get("isTrustBoundary") is not False:
                    errors.append("Flow type mismatch")
            elif shape == "trust-boundary-box":
                if data.get("type") != "tm.BoundaryBox" or data.get("isTrustBoundary") is not True:
                    errors.append("Boundary type mismatch")
            else:
                errors.append("Unsupported shape in RESON model")
            threats = data["threats"]
            if not isinstance(threats, list):
                errors.append("Invalid threat list")
                continue
            if data.get("hasOpenThreats") is not any(t.get("status") == "Open" for t in threats):
                errors.append("Open threat flag mismatch")
            for threat in threats:
                tid, number = threat["id"], threat["number"]
                if not isinstance(tid, str) or not tid or tid in threat_ids or threat.get("threatId") != tid:
                    errors.append("Invalid or duplicate threat ID")
                threat_ids.add(tid)
                if type(number) is not int or number < 1 or number in numbers:
                    errors.append("Invalid or duplicate threat number")
                numbers.add(number)
                if threat.get("modelType") != "STRIDE" or threat.get("type") not in STRIDE:
                    errors.append("Invalid STRIDE classification")
                if threat.get("severity") not in SEVERITIES or threat.get("status") not in STATUSES:
                    errors.append("Invalid threat severity or state")
                for field in ("title", "description", "mitigation"):
                    if not isinstance(threat.get(field), str) or not threat[field].strip():
                        errors.append("Missing threat review information")
                if release and threat.get("severity") == "High" and threat.get("status") not in {"Mitigated", "Avoided", "Eliminated"}:
                    errors.append("Unresolved high-impact threat requires review")
    if type(detail.get("diagramTop")) is not int or detail["diagramTop"] <= max(diagram_ids):
        errors.append("Invalid diagram counter")
    if type(detail.get("threatTop")) is not int or detail["threatTop"] < max(numbers, default=0):
        errors.append("Invalid threat counter")
    if release and not str(detail.get("reviewer", "")).strip():
        errors.append("Missing threat-model reviewer")
    return errors


def official_schema_errors(model):
    # This optional check runs in an isolated CI venv.
    from jsonschema import Draft7Validator
    with urlopen(SCHEMA_URL, timeout=30) as response:
        raw = response.read(2_000_001)
    if len(raw) > 2_000_000:
        raise ValueError("Schema exceeds size bound")
    blob = hashlib.sha1(f"blob {len(raw)}\0".encode("ascii") + raw, usedforsecurity=False).hexdigest()
    if blob != SCHEMA_BLOB:
        raise ValueError("Unexpected official schema blob")
    schema = json.loads(raw)
    if schema.get("$id") != SCHEMA_ID:
        raise ValueError("Unexpected official schema ID")
    Draft7Validator.check_schema(schema)
    return [
        "Official schema: " + "/".join(map(str, error.absolute_path)) + " (" + str(error.validator) + ")"
        for error in Draft7Validator(schema).iter_errors(model)
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, default=ROOT / "security/threat-models/reson.json")
    parser.add_argument("--official-schema", action="store_true")
    parser.add_argument("--release", action="store_true")
    args = parser.parse_args()
    try:
        model = json.loads(args.file.read_text(encoding="utf-8"))
        errors = check_graph(model, args.release)
        if args.official_schema:
            errors.extend(official_schema_errors(model))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, ImportError) as error:
        print(f"Threat model could not be validated ({type(error).__name__})", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print("Threat model structure checks passed; GUI import and actual control verification remain separate.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
