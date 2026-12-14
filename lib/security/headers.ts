// OWASP Secure Headers baseline. Restrict embedding, base URLs and plugins first.
// Resource/script restrictions remain report-only pending compatibility review.
const baseline = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=()" },
];

const enforcedPolicy = [
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const reportOnlyPolicy = [
  "default-src 'self'",
  "script-src 'self' https://js.stripe.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https: wss:",
  "frame-src https://js.stripe.com https://hooks.stripe.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
].join("; ");

export function getSecurityHeaders(production: boolean) {
  return [
    ...baseline,
    { key: "Content-Security-Policy-Report-Only", value: reportOnlyPolicy },
    ...(production ? [
      { key: "Content-Security-Policy", value: enforcedPolicy },
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
    ] : []),
  ];
}
