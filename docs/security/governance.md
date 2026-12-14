# Security governance — Issue #49

- ASVS 5.0.0: 345 requirement IDs/levels recorded, first scoped assessments record candidate implementation and remaining work; no requirements are verified. Structural validation and tests run in Security governance workflow.
- Threat Dragon: logical STRIDE model with explicit trust domains, a pinned official v2 schema check and graph regression tests; GUI import and review remain pending.
- Exceptions: empty register, review policy documented; no automatic waivers.
- ZAP: local anonymous passive baseline only; aggregate findings and infrastructure errors have distinct treatment.
- SBOM: existing CycloneDX/SPDX workflow, structural checks and pinned official JSON Schema verification; CI execution must be confirmed.
- HTTP headers: baseline protections, narrow production CSP enforcement, report-only resource directives and production-mode HSTS; expanded compatibility and deployment coverage remain unverified.

Next acceptance work: confirm all CI and build runs, review ASVS applicability and evidence, validate the threat model in Threat Dragon, add authenticated/role-separated RLS regression coverage, review synthetic payment and AI tests, verify successful execution of official SBOM schema validation, pin container digests, and approve release-gate behavior under #20. No production scan or release approval is implied.

## Additional security regression coverage

- Governance validates exception fields, unique IDs, approval dates and expiry; a manual release_review option runs strict ASVS assessment without weakening the normal checks.
- The local Supabase regression checks owner-only privacy settings and requests, consent defaults and audit records, and restricted client permissions. It uses only disposable CI data and rolls back all fixtures.
- Jest covers fail-closed administrator authorization and explicit consent before optional Explore personalization.
- New governance jobs follow the main/default branch, weekly schedule and manual dispatch only. They do not run on pull requests. The lightweight application unit tests stay in the existing normal CI.
- Do not enable production release approval until the new tests have run successfully and remaining controls have been reviewed. No live payment, AI, or Redis credentials are required by these new checks.

The governance workflow now validates Threat Dragon structure and official schema in addition to ASVS and exceptions. The optional release review also requires a reviewer and resolved High model risks. The model remains a draft and is not evidence of actual control effectiveness.

## Release preflight

The new manually dispatched Security release preflight checks the candidate default-branch SHA against completed required workflows, verifies same-commit SBOM and ZAP evidence, and requires strict ASVS, threat-model and exception checks. See [release-review.md](release-review.md). This is a read-only evidence gate, not an enforced production deployment rule or signed provenance. It remains intentionally blocked while the security assessment is incomplete.

## External service regression

Stripe SDK signature fixtures, whole-batch JPY validation and optional Redis deployment/user key isolation have dedicated offline tests. See [external-services.md](external-services.md). A valid `RESON_CACHE_NAMESPACE` is now required to enable Redis caching; old unprefixed keys are no longer read. Live Stripe test-mode, actual AI callers, cache call-site review and a dedicated rate-limiting design remain unverified. No new external network call is introduced by these unit tests.

## Scoped ASVS assessment

The first requirement-level review maps business logic, browser headers, authorization and data protection to candidate repository evidence. Selected financial and privacy Level 3 requirements are prioritized; others still require scope decisions. See [assessment.md](assessment.md). An implemented row is not a verified row. Maintainers must assign owners, review evidence and actual deployment behavior before changing any row to verified.

## Staged request quotas

Authenticated search and student verification mail endpoints use an opt-in
Redis quota control with explicit failure handling. The governance workflow
tests atomic counter behavior using disposable Redis; lightweight route and
adapter tests use the existing Jest CI. No additional PR workflow or live
credentials are required. Enable and verify the mode in staging before relying
on it in production; see [external-services.md](external-services.md).
