# Security release preflight

This manual, read-only workflow contributes to Issue #49 and upstream CRA release Issue #20. It does not publish a release, deploy, change branch protection, create an attestation, or grant independent production approval.

## Procedure

1. On the repository's actual default branch, run the normal quality checks, Playwright, payment/accounting regression, static report, ZAP DAST, SBOM and governance workflows for the candidate commit. The payment workflow may require explicit manual dispatch; PR runs are intentionally not accepted as evidence for a merged commit. Use the existing schedule, main/default-branch push, or manual dispatch triggers as available. If the default branch is renamed, review existing CI push filters.
2. Inspect the results and restricted evidence. Review dependency changes, static-analysis findings (including njsscan reports), secret exposure, code scanning, remaining ASVS requirements, the threat model and exceptions. A successful scanner workflow does not mean it found no problems. For high ZAP alerts, resolve the finding before rerunning the candidate checks; this gate has no automatic waiver. Record the actual maintainer review in a suitable restricted system and use only an opaque non-sensitive reference in this workflow.
3. Manually run Security release preflight on the default branch with the review confirmation and reference. The workflow checks the latest eligible run for each required workflow against the exact candidate SHA, branch and repository; missing, incomplete, failed or cancelled runs block the check. It downloads the same-commit SBOM and ZAP artifacts, validates their source commit, formats, pinned schema identities, digests, scope and alert counts. Missing/expired artifacts also block it.
4. The strict ASVS register, exception expiry and high-risk threat-model checks must pass before unsigned preflight evidence is uploaded. The current draft deliberately cannot pass strict assessment. Do not mark requirements or risks verified merely to unblock the workflow.
5. Treat a successful preflight as a necessary evidence check, not a release authorization. The review reference and actor are recorded, not independently verified by the workflow. Actual production deployment enforcement, independent approvals, signed build provenance, long-term release artifact storage, CodeQL/secret scanning and dependency review integration remain work under #20 and related CRA issues.

## CI load

No pull request trigger and no extra scheduled scan are introduced. The workflow reuses existing same-commit runs and only runs when manually requested. All diagnostic operations remain in the existing isolated, non-production workflows.
