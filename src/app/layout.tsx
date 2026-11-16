import type { Metadata, Viewport } from "next";
import { Urbanist } from "next/font/google";
import "./globals.css";

const urbanist = Urbanist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Health Leaderboard",
  description: "Private research-informed competition scoring",
};

export const viewport: Viewport = { themeColor: "#f5f5f5" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={urbanist.variable}><body>{children}</body></html>;
}
