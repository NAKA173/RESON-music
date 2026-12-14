# Threat Dragon model (draft)

Open `reson.json` in OWASP Threat Dragon v2. The model uses the v2.0 file format; the official schema is pinned to the v2.6.2 application release commit `8c0edb2295a1587684324646c8507fd56ba9a197`.

The browser, application and each external provider have explicit logical trust-domain boxes. All flows and risks remain provisional; the diagram is not a deployment or security assessment. Review actual request direction, transport, data classification and permissions in the GUI before sign-off. Open risks are review tasks, not confirmed vulnerabilities.

Run `python3 scripts/security/check-threat-model.py` for structural and reference integrity checks. The governance workflow additionally runs the pinned official JSON Schema check in a temporary Python environment. `--release` requires a recorded reviewer and resolved High risks. Neither automated check validates GUI rendering, deployment boundaries or control effectiveness. Do not record private data, secret values or detailed vulnerability evidence in this public model. See #14 and #15.
