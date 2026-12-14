# ASVS 5.0.0 scoped assessment — Issue #49

This initial code-based assessment uses the official [ASVS v5.0.0 English requirements](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en). Requirement wording is not reproduced. It covers the repository application and identifies deployment, operational and independent verification work separately.

- 32 requirements have preliminary status and evidence references in the CSV (3 implemented, 29 planned).
- 26 of the reviewed rows are provisionally applicable; 6 need an applicability decision. 12 reviewed rows are Level 3.
- 313 requirements remain unassessed. No row is marked verified; reviewer ownership has not been assigned.

| Area | Candidate evidence | Remaining review |
| --- | --- | --- |
| V2.3 business logic | Offline payment regression and SQL ledger tests | Complete payment/payout flow coverage, concurrent operations and independent approval thresholds |
| V3.4 browser security | Header implementation, unit tests, staged CSP compatibility project | Confirm HTTPS, all response paths and CDN/static hosting, stronger CSP, and selected L3 browser controls |
| V8 authorization | Server administrator checks, database policies and privacy RLS fixtures | Complete permission inventory and verify authorization across resource types and service boundaries |
| V14.2 data protection | Privacy settings, consent regression, optional cache policy | Classify sensitive fields, verify cache and provider boundaries, retention and uploaded metadata |

The deployed service, live provider settings, actual browser CSP findings and the complete release candidate have not been independently evaluated. Candidate test paths do not constitute execution evidence. Do not infer ASVS Level 1, 2 or 3 compliance from these rows.

Maintain the existing push/schedule/manual security CI policy. Use the strict release preflight only after applicability decisions, evidence and reviewer ownership are resolved.
