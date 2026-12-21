import type { Metadata, Viewport } from "next";
import { Hind_Siliguri, Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-outfit",
});
const hind = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hind",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://unknownbuddies.vercel.app"),
  title: "UnknownBuddy — Buddies helping buddies",
  description:
    "Buddies helping buddies: Help Exchange, Study Together, Skill Swap, Mock Interview and a public Kindness Wall. 14+ public modes, 18+ private 1-to-1. No signup, temporary chats.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    title: "UnknownBuddy — Buddies helping buddies",
    description: "One umbrella, two buddies: anonymous help exchange, study, skill swap and kindness.",
    images: [{ url: "https://unknownbuddies.vercel.app/opengraph-image", width: 1200, height: 630, alt: "UnknownBuddy Umbrella Shelter logo" }],
  },
};

export const viewport: Viewport = { themeColor: "#f97316" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${hind.variable}`}>
      <body>{children}</body>
    </html>
  );
}
