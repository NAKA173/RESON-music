export type DemoAccess = "local" | "shared" | "none";
export type DemoScope = { mode: DemoAccess; workspace?: string; allRoles?: boolean };
export const workspaceCookie = "reson_demo_workspace";
export const workspaceDuration = 24 * 60 * 60;

const loopback = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const quickTunnel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.trycloudflare\.com$/i;

export function requestAccess(headers: Headers): { mode: DemoAccess; host: string } {
  const host = headers.get("host")?.toLowerCase() || "";
  const proxy = headers.has("cf-ray") || headers.has("cf-connecting-ip");
  const forwarded = headers.get("x-forwarded-host")?.toLowerCase() || host;
  if (quickTunnel.test(host)) return { mode: "shared", host };
  if (proxy && quickTunnel.test(forwarded)) return { mode: "shared", host: forwarded };
  if (loopback.test(host) && !proxy && loopback.test(forwarded)) return { mode: "local", host };
  return { mode: "none", host };
}

export function sameSite(headers: Headers, access: ReturnType<typeof requestAccess>) {
  if (headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = headers.get("origin");
  if (!origin) return access.mode === "local";
  try {
    const url = new URL(origin);
    return url.host === access.host && (url.protocol === "https:" || (access.mode === "local" && url.protocol === "http:"));
  } catch {
    return false;
  }
}

export function demoScope(access: ReturnType<typeof requestAccess>, workspace?: string): DemoScope {
  if (access.mode !== "shared") return { mode: access.mode };
  return {
    mode: "shared",
    workspace: workspace && /^[0-9a-f]{64}$/.test(workspace) ? workspace : undefined,
    allRoles: process.env.RESON_FULL_DEMO_HOST?.toLowerCase() === access.host,
  };
}
