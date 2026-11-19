import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import manifest from "@/app/manifest";

describe("web app manifest", () => {
  const m = manifest();

  it("installs as Health Leaderboard with a home-screen label that fits on iOS", () => {
    expect(m.name).toBe("Health Leaderboard");
    expect(m.short_name).toBe("Leaderboard");
    expect(m.short_name!.length).toBeLessThanOrEqual(12);
  });

  it("opens full-screen on the dashboard", () => {
    expect(m.start_url).toBe("/dashboard");
    expect(m.display).toBe("standalone");
  });

  it("uses the off-white page ground for its colours and does not lock orientation", () => {
    expect(m.theme_color).toBe("#f5f5f5");
    expect(m.background_color).toBe("#f5f5f5");
    expect(m.orientation).toBeUndefined();
  });

  it("ships 192 and 512 icons plus a maskable icon, all present in public/", () => {
    const icons = m.icons ?? [];
    expect(icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
    for (const icon of icons) expect(existsSync(join(process.cwd(), "public", icon.src))).toBe(true);
  });
});
