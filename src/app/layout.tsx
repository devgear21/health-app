import type { Metadata, Viewport } from "next";
import { DM_Sans } from "next/font/google";
import { ServiceWorkerRegistrar } from "@/ui/service-worker-registrar";
import { SessionKeepAlive } from "@/ui/session-keep-alive";
import "./globals.css";

const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Health Leaderboard",
  description: "Private research-informed competition scoring",
  // iOS ignores most of the manifest; these make "Add to Home Screen" open full-screen with the short label.
  appleWebApp: { capable: true, title: "Leaderboard", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f6f6f3" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={dmSans.variable}><body>{children}<ServiceWorkerRegistrar /><SessionKeepAlive /></body></html>;
}
