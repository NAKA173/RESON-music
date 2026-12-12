import createNextIntlPlugin from "next-intl/plugin";
import path from "node:path";
import type { NextConfig } from "next";
import { getSecurityHeaders } from "./lib/security/headers";

const isStaticPreview = process.env.STATIC_PREVIEW === "true";
const i18nRequestPath =
  path.basename(process.cwd()) === "storybook"
    ? "../i18n/request.ts"
    : "./i18n/request.ts";

const withNextIntl = createNextIntlPlugin(i18nRequestPath);

const securityHeaders = getSecurityHeaders(process.env.NODE_ENV === "production");

const headers: NextConfig["headers"] = async () => [
  { source: "/:path*", headers: securityHeaders },
];

const nextConfig: NextConfig = isStaticPreview
  ? {
      poweredByHeader: false,
      output: "export",
      basePath: "/RESON-music",
      trailingSlash: true,
      images: { unoptimized: true },
      headers,
    }
  : {
      poweredByHeader: false,
      serverExternalPackages: ["stripe"],
      headers,
    };

export default withNextIntl(nextConfig);
