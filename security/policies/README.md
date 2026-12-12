# Security exceptions and release review

The empty register intentionally grants no exceptions. Every proposed exception must identify the requirement or finding, affected scope, justification, risk owner, compensating control, approval and expiration, and restricted evidence reference. This file does not automatically suppress scanner results or bypass ASVS review.

Before release, the accountable maintainer reviews the ASVS register, DAST results, existing CI and regression tests, and exceptions. Confirmed severe findings, missing mandatory tests, missing scope decisions or expired exceptions block approval. Review and record false positives privately. This initial governance workflow validates record structure; it does not change branch protection or enforce release approval. See #8 and #20.
