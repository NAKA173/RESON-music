# External service verification — Issue #49

## Stripe

The adapter verifies webhooks using Stripe's SDK and a configured server-side
secret. The unit tests use the SDK's offline test-header facility with fictional
keys and payloads; no payment, remote Stripe account or real credential is used.
Monthly billing validates the whole batch's currency and positive safe integer
JPY amount before any provider operation. A failed validation does not start a
provider operation. The existing invoice recovery and SQL accounting regression
remain in place. Real Stripe test-mode integration and operator review of
payment lifecycle, refunds and reconciliation remain separate acceptance tasks.

## Optional Redis result cache

Set `RESON_CACHE_NAMESPACE` to a unique, stable identifier for each deployment
when enabling Upstash Redis (for example, separate development, test and
production namespaces). Missing or invalid namespace or connection settings
disable the optional cache. Existing unprefixed entries are not read; they
expire under their original TTL or can be removed by the operator. Use a
separate Redis database for each environment where feasible.

Shared cache helpers are for approved non-personal results only.
`withUserCache` additionally scopes a cache key by authenticated user, feature
and deployment; identity must be established by the server before calling it.
The tuple is hashed and TTL is bounded to one day. Do not cache raw prompts,
listening histories, secrets, authorization decisions or payment records;
consent, invalidation on permission changes, encryption/access controls and
retention must be evaluated for every caller. This optional result cache is
not a security rate limiter and must not be used as one. A runtime error
falls back to ordinary computation. Tests mock the Redis client.

## GenAI scope

The reviewed AI track-detection path uses local self-declaration and metadata
heuristics. The reviewed search module is empty; an actual Claude request
path was not established. Do not claim LLM control compliance based on this.
Before activating an external AI feature, define a narrow input contract,
data minimization and consent, model/output validation, independent quotas,
timeouts and redacted logging; verify these with offline mocks before live
integration. Review the OWASP GenAI Security Project guidance. No new AI
provider call is introduced by this change.

These are candidate controls and regression tests, not ASVS compliance or
an attestation. Keep the current post-merge/weekly/manual security workflow
policy. Lightweight unit tests use the existing normal CI.
