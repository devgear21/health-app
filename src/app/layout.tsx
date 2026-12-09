import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { ServiceWorkerRegistrar } from "@/ui/service-worker-registrar";
import { SessionKeepAlive } from "@/ui/session-keep-alive";
import { Splash, splashBootScript } from "@/ui/splash";
import { ThemeToggle, themeBootScript } from "@/ui/theme-toggle";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: "Health Leaderboard",
  description: "Private research-informed competition scoring",
  // iOS ignores most of the manifest; these make "Add to Home Screen" open full-screen with the short label.
  appleWebApp: { capable: true, title: "Leaderboard", statusBarStyle: "black" },
};

// viewportFit "cover" lets the page (and its copper glow) draw behind the iOS status bar and Safari toolbar; shells pad with env(safe-area-inset-*).
export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f2ec" }, { media: "(prefers-color-scheme: dark)", color: "#0c0b0a" }],
  colorScheme: "light dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // suppressHydrationWarning: the boot script sets data-theme on <html> before React hydrates.
  // The floating toggle covers screens without their own top bar; CSS hides it where the bar carries one.
  return <html lang="en" className={manrope.variable} suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: themeBootScript }} /><script dangerouslySetInnerHTML={{ __html: splashBootScript }} /></head>
    <body><Splash />{children}<ThemeToggle className="is-floating" /><ServiceWorkerRegistrar /><SessionKeepAlive /></body>
  </html>;
}
