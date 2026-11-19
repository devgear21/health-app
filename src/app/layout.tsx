import type { Metadata, Viewport } from "next";
import { Urbanist } from "next/font/google";
import { ServiceWorkerRegistrar } from "@/ui/service-worker-registrar";
import { SessionKeepAlive } from "@/ui/session-keep-alive";
import "./globals.css";

const urbanist = Urbanist({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Health Leaderboard",
  description: "Private research-informed competition scoring",
  // iOS ignores most of the manifest; these make "Add to Home Screen" open full-screen with the short label.
  appleWebApp: { capable: true, title: "Leaderboard", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#f5f5f5" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={urbanist.variable}><body>{children}<ServiceWorkerRegistrar /><SessionKeepAlive /></body></html>;
}
