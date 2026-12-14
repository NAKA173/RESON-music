# Local passive DAST

The ZAP Automation Framework plan implements an anonymous Baseline-equivalent passive scan on a disposable Next.js container. It does not run active scanning, submit forms, use authentication, or crawl API routes. The workflow uses an internal-only Docker network with no published ports or arbitrary target URL. Runtime credentials are placeholders only.

The public repository receives only aggregate alert-rule counts. Raw HTTP evidence and ZAP logs are ephemeral and removed at cleanup. Findings initially require human review rather than automatically blocking releases; infrastructure failures still fail CI. Before enabling mandatory release checks, review the scope and pin container image digests. Test authentication, backend authorization, payment and storage separately with isolated synthetic data.

References: https://www.zaproxy.org/docs/docker/baseline-scan/ and https://www.zaproxy.org/docs/automate/automation-framework/.
