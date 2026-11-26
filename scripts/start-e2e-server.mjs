import { cpSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Serves the production build for the browser tests. It refuses a missing or out-of-date build
// rather than building, so a slow build never hides inside a test run.

const builtServer = ".next/standalone/server.js";
const sources = ["src", "public", "next.config.ts"];

// Folders count as well as files: deleting or renaming a file only changes its folder's time.
function newestChange(paths) {
  let newest;
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const stats = statSync(path);
    const inside = stats.isDirectory() ? newestChange(readdirSync(path).map((entry) => join(path, entry))) : undefined;
    for (const candidate of [{ path, modified: stats.mtimeMs }, inside]) {
      if (candidate && (!newest || candidate.modified > newest.modified)) newest = candidate;
    }
  }
  return newest;
}

function refuse(reason) {
  console.error(`${reason}; run \`npm run build\` first.`);
  process.exit(1);
}

if (!existsSync(builtServer) || !existsSync(".next/static")) refuse("There is no production build");
const builtAt = statSync(builtServer).mtimeMs;
const newest = newestChange(sources);
if (newest && newest.modified > builtAt) {
  refuse(`The production build is older than ${newest.path.replaceAll("\\", "/")}`);
}

cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
if (existsSync("public")) cpSync("public", ".next/standalone/public", { recursive: true });

await import(pathToFileURL(resolve(builtServer)).href);
