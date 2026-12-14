# ASVS 5.0.0 assessment inventory

The catalogue records 345 requirement identifiers and their levels from the English [v5.0.0 release tag](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en), not the requirement text. Read the official text when assessing each row. The catalogue and CSV are checked against each other. This is not ASVS certification.

Review all Level 1 and 2 requirements for applicability. Assess the additional Level 3 scope for payment, accounting, payout, authorization and sensitive data. The inventory started entirely unassessed. The first scoped review records preliminary applicability, implementation candidates and remaining work for business logic, browser security, authorization and data protection. No requirement has been marked verified by this review.

- applicability: review_required, applicable, not_applicable
- status: unassessed, planned, implemented, verified, accepted_risk, not_applicable
- owner: accountable reviewer; evidence: repository path, test result or restricted evidence reference; notes: scope or rationale.
- verified requires applicability, owner and evidence. Non-applicability requires owner and rationale. Do not mark implemented work verified until reviewed and tested.
- Do not place secrets, personal data, or detailed vulnerability evidence in this public repository.

Run the inventory validator with `python3 scripts/security/check-asvs.py`. This normal CI check validates the register, not compliance. The opt-in `--release` mode fails if any row remains unassessed, only implemented, or accepted risk. Complete scope decisions before using it as a release gate. Evidence links and approvals still require human review.

Related upstream issues: NAKA173/RESON-music#49, #14, #15, #20.

Evidence is a semicolon-separated list of repository-relative paths or approved restricted evidence references. A path is a candidate for review, not a successful test result. The owner column remains blank until an accountable maintainer accepts the assessment. Selected Level 3 rows that need operator scope decisions remain review_required. See [assessment notes](../../docs/security/assessment.md).
