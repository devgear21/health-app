import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const script = resolve("scripts/start-e2e-server.mjs");
const builtAt = new Date("2026-11-20T12:00:00Z");
const editedBefore = new Date("2026-11-19T12:00:00Z");
const editedAfter = new Date("2026-11-21T12:00:00Z");

let project: string;

function file(path: string, contents = "", modified = builtAt) {
  const full = join(project, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, contents);
  utimesSync(full, modified, modified);
}

/** Dates every folder under `path`, since creating their files just stamped them with today. */
function dateFolders(path: string, modified: Date) {
  const full = join(project, path);
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    if (entry.isDirectory()) dateFolders(join(path, entry.name), modified);
  }
  utimesSync(full, modified, modified);
}

/** A stand-in production build whose server only says it started. */
function build() {
  file(".next/standalone/server.js", 'console.log("server started");');
  mkdirSync(join(project, ".next/static"), { recursive: true });
}

function startServer() {
  return spawnSync(process.execPath, [script], { cwd: project, encoding: "utf8" });
}

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), "e2e-server-"));
  file("src/app/page.tsx", "", editedBefore);
  file("src/app/layout.tsx", "", editedBefore);
  file("public/sw.js", "", editedBefore);
  file("next.config.ts", "", editedBefore);
  dateFolders("src", editedBefore);
  dateFolders("public", editedBefore);
});

afterEach(() => rmSync(project, { recursive: true, force: true }));

describe("the e2e server", () => {
  it("serves a build newer than every source file", () => {
    build();

    const run = startServer();

    expect(run.status).toBe(0);
    expect(run.stdout).toContain("server started");
  });

  it.each(["src/app/page.tsx", "public/sw.js", "next.config.ts"])("refuses a build older than %s", (changed) => {
    build();
    file(changed, "", editedAfter);

    const run = startServer();

    expect(run.status).not.toBe(0);
    expect(run.stdout).not.toContain("server started");
    expect(run.stderr).toContain("run `npm run build` first");
    expect(run.stderr).toContain(changed);
  });

  it("refuses a build made before a source file was deleted", () => {
    build();
    rmSync(join(project, "src/app/page.tsx"));

    const run = startServer();

    expect(run.status).not.toBe(0);
    expect(run.stdout).not.toContain("server started");
    expect(run.stderr).toContain("older than src/app;");
  });

  it("refuses to start when there is no build", () => {
    const run = startServer();

    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("run `npm run build` first");
    expect(run.stderr).not.toMatch(/ERR_MODULE_NOT_FOUND|Cannot find module/);
  });

  it("refuses to start when the build's static files are missing", () => {
    build();
    rmSync(join(project, ".next/static"), { recursive: true });

    const run = startServer();

    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("There is no production build; run `npm run build` first.");
    expect(run.stderr).not.toContain("ENOENT");
  });
});
