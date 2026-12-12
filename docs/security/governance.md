# Security governance — Issue #49

- ASVS 5.0.0: 345 requirement IDs/levels recorded, initial assessments unverified. Candidate evidence is tracked separately. Structural validation and tests run in Security governance workflow.
- Threat Dragon: initial logical STRIDE JSON model, pending import and review.
- Exceptions: empty register, review policy documented; no automatic waivers.
- ZAP: local anonymous passive baseline only; aggregate findings and infrastructure errors have distinct treatment.
- SBOM: existing CycloneDX/SPDX workflow and structural checks.
- HTTP headers: baseline protections plus staged report-only CSP and production-mode HSTS; compatibility still requires browser review.

Next acceptance work: confirm all CI and build runs, review ASVS applicability and evidence, validate the threat model in Threat Dragon, add authenticated/role-separated RLS regression coverage, review synthetic payment and AI tests, validate SBOM against complete schemas, pin container digests, and approve release-gate behavior under #20. No production scan or release approval is implied.
