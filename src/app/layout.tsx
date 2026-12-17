import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "UnknownBuddy — Strangers helping strangers",
  description:
    "Anonymous 18+ one-to-one stranger help: Help Exchange, Study Together, Skill Swap, Mock Interview and more. No signup, temporary chats.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
