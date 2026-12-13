# Security verification — Issue #49

Initial implementation; not ASVS certification or release approval.

| Control | Implementation |
| --- | --- |
| ZAP passive DAST | security/zap/baseline.yaml; anonymous public pages only |
| SBOM | Existing npm run sbom and SBOM workflow; structural validation |
| Secure Headers | lib/security/headers.ts; unit and HTTP response checks |

CSP is Report-Only without a reporting endpoint. Review inline scripts and external media, Stripe, R2, localization, sign-in and playback in a browser before enforcing. HSTS is production-only, with no includeSubDomains or preload until all subdomains are reviewed. Static GitHub Pages must configure headers independently.

The CI DAST environment has no real credentials or production data. No third-party or production diagnosis is permitted. Only aggregate rule counts are published. Warnings require review; scanner infrastructure failures fail CI. Do not infer authenticated API, RLS, payment or AI assurance from anonymous DAST. Existing Jest, SQL and Playwright tests remain authoritative. Expand those tests using isolated synthetic accounts and mocks.

Related tasks: NAKA173/RESON-music#49 and CRA issues #7–#24. Mandatory release checks (#20) require reviewed evidence, confirmed findings resolved, and explicit exception approval.

References: https://owasp.org/www-project-secure-headers/ ; https://owasp.org/www-project-api-security/ ; https://cheatsheetseries.owasp.org/ ; https://owasp.org/www-project-web-security-testing-guide/ ; https://genai.owasp.org/.

## CI execution policy

To reduce pull request latency, Security DAST, SBOM and Security governance run on pushes to the current integration/default branch (`claude/new-session-b6um0m`) or a future `main` branch, weekly on the default branch, and on explicit manual dispatch. The weekly schedules (JST) are Monday 03:17 for DAST, 03:37 for SBOM, and 03:47 for governance; actual start times depend on GitHub Actions. They are not pull request triggers. Scheduled workflows must be enabled on the repository and present on its default branch. Review #20 before a production release and do not rely on these post-merge checks as a pre-merge approval. Existing CI, dependency review, E2E, and Storybook checks continue independently. Do not configure the post-merge-only workflows as mandatory PR status checks.

## Official SBOM schema verification

The SBOM workflow first verifies the package identity and root relationships,
then validates the complete generated JSON documents against the official
CycloneDX 1.5 and SPDX 2.3 JSON schemas. Schema sources use immutable upstream
release commits, and their Git blob identities are checked before validation.
All external schema references must resolve from this pinned local registry.
Unknown document versions or missing/changed schemas fail validation rather
than silently falling back. The Python validator is installed in an isolated
CI environment (direct dependency pinned); it is not an application dependency.

Only after both checks succeed does CI upload the SBOMs together with
`sbom-validation.json` containing SHA-256 hashes and the source commit.
This is unsigned validation evidence, not a provenance attestation, dependency
completeness proof, or vulnerability scan. Review the pinned schemas and
validator when upgrading the SBOM generator. This workflow still runs only
on main/default-branch pushes, its weekly schedule, or manual dispatch.
