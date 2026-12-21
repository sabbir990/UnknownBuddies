import type { NextConfig } from "next";
// STATIC_EXPORT=1 builds the Firebase Hosting front-end (scripts/build-firebase.sh);
// the normal build is the full Next.js app on Vercel.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.STATIC_EXPORT === "1"
    ? { output: "export" as const, images: { unoptimized: true } }
    : {}),
};
export default nextConfig;
