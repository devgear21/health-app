# Source this in the Render Shell before running one-off commands (owner:bootstrap, launch:audit):
#   . scripts/render-env.sh
# It derives the database URLs from RENDER_DATABASE_URL the same way scripts/render-start.mjs does.
eval "$(node -e '
const raw = process.env.RENDER_DATABASE_URL;
if (!raw) { console.error("RENDER_DATABASE_URL is not set"); process.exit(1); }
const url = new URL(raw);
if (!url.searchParams.has("sslmode")) { url.searchParams.set("sslmode", "require"); url.searchParams.set("uselibpqcompat", "true"); }
const value = JSON.stringify(url.toString());
if (!process.env.DATABASE_URL) console.log(`export DATABASE_URL=${value}`);
if (!process.env.MIGRATION_DATABASE_URL) console.log(`export MIGRATION_DATABASE_URL=${value}`);
')"
export NODE_ENV=production
