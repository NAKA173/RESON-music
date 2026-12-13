# Security exceptions and release review

The empty register intentionally grants no exceptions. Every proposed exception must identify the requirement or finding, affected scope, justification, risk owner, compensating control, approval and expiration, and restricted evidence reference. This file does not automatically suppress scanner results or bypass ASVS review.

Before release, the accountable maintainer reviews the ASVS register, DAST results, existing CI and regression tests, and exceptions. Confirmed severe findings, missing mandatory tests, missing scope decisions or expired exceptions block approval. Review and record false positives privately. This initial governance workflow validates record structure; it does not change branch protection or enforce release approval. See #8 and #20.

## Exception record format

The version-1 JSON register uses an array named `exceptions`. Each entry contains
`id` (EXC- prefix), `reference`, `scope`, `severity` (informational/low/medium/high/critical),
`justification`, `riskOwner`, `compensatingControl`, `approvedBy`,
`approvedOn`, `expiresOn`, and `evidenceRef`. Dates use YYYY-MM-DD in UTC;
an exception is expired on its expiresOn date. Keep evidence references opaque
and restrict actual sensitive evidence separately. Do not insert placeholder approvals.

The scheduled/main-push/manual governance workflow checks the schema, duplicate
IDs, approval dates and expiry. Its manual release_review option also invokes
the strict ASVS release assessment. An exception record never bypasses an ASVS
requirement or makes a High/Critical finding acceptable automatically.
