import { getSecurityHeaders } from "@/lib/security/headers";

describe("security headers", () => {
  const values = (production: boolean) =>
    Object.fromEntries(getSecurityHeaders(production).map(({ key, value }) => [key, value]));

  test("preserves baseline response protections", () => {
    const headers = values(true);
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
  });

  test("enforces only the reviewed baseline directives in production", () => {
    const headers = values(true);
    expect(headers["Content-Security-Policy"]).toBe("object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
    expect(values(false)["Content-Security-Policy"]).toBeUndefined();
  });

  test("keeps resource restrictions in the report-only policy", () => {
    const headers = values(true);
    expect(headers["Content-Security-Policy"]).not.toContain("script-src");
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("script-src");
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("connect-src");
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("frame-ancestors 'none'");
    expect(headers["Content-Security-Policy-Report-Only"]).toContain("object-src 'none'");
  });

  test("enables HSTS only for production without subdomain preload", () => {
    expect(values(false)["Strict-Transport-Security"]).toBeUndefined();
    expect(values(true)["Strict-Transport-Security"]).toBe("max-age=31536000");
  });
});
