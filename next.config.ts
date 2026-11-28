import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* FocusOS: type errors fail the build — Correctness first. */
  typescript: {
    ignoreBuildErrors: false,
  },
  reactStrictMode: false,
  /* The platform preview gateway 301s "/dashboard" -> "/dashboard/" while
     Next 308s "/dashboard/" -> "/dashboard" — an infinite redirect loop that
     kills every login (ERR_TOO_MANY_REDIRECTS). Serving both forms breaks the
     loop; canonical links stay slash-less. */
  skipTrailingSlashRedirect: true,
  /* Optional isolated dist dir for building while a dev server owns `.next`:
     NEXT_PROD_BUILD=1 bunx next build  ->  writes to .next-prod instead. */
  ...(process.env.NEXT_PROD_BUILD ? { distDir: ".next-prod" } : {}),
};

export default nextConfig;

