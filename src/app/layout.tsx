import type { Metadata } from "next";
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
  title: "UnknownBuddy — Strangers helping strangers",
  description:
    "Strangers helping strangers: Help Exchange, Study Together, Skill Swap, Mock Interview and a public Kindness Wall. 14+ public modes, 18+ private 1-to-1. No signup, temporary chats.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${hind.variable}`}>
      <body>{children}</body>
    </html>
  );
}
