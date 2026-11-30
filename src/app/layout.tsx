import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { ServiceWorkerRegistrar } from "@/ui/service-worker-registrar";
import { SessionKeepAlive } from "@/ui/session-keep-alive";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Health Leaderboard",
  description: "Private research-informed competition scoring",
  // iOS ignores most of the manifest; these make "Add to Home Screen" open full-screen with the short label.
  appleWebApp: { capable: true, title: "Leaderboard", statusBarStyle: "black" },
};

export const viewport: Viewport = { themeColor: "#0c0b0a", colorScheme: "dark" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={manrope.variable}><body>{children}<ServiceWorkerRegistrar /><SessionKeepAlive /></body></html>;
}
