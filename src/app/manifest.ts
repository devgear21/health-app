import type { MetadataRoute } from "next";

// Installable PWA. Opens on the dashboard, which sends signed-out friends to sign-in first.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Health Leaderboard",
    short_name: "Leaderboard",
    description: "A private health competition for a small group of friends",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f5f5f5",
    theme_color: "#f5f5f5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
