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
