import { randomUUID } from "node:crypto";
import { access, cp, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";

import { withVerifiedBundle, run } from "./recovery-common";

async function main() {
  const encrypted = process.argv[2] ? path.resolve(process.argv[2]) : null;
  const databaseUrl = process.env.TARGET_DATABASE_URL;
  const storageTarget = process.env.TARGET_PRIVATE_STORAGE_ROOT ? path.resolve(process.env.TARGET_PRIVATE_STORAGE_ROOT) : null;
  if (process.env.RESTORE_TARGET !== "staging" || process.env.RESTORE_CONFIRM !== "RESTORE_STAGING_DATABASE_AND_PRIVATE_STORAGE") throw new Error("staging_restore_confirmation_required");
  if (!encrypted || !databaseUrl || !storageTarget || storageTarget === "/" || storageTarget.startsWith("/tmp/")) throw new Error("staging_restore_targets_required");
  await access(storageTarget).then(() => { throw new Error("restore_storage_target_must_not_exist"); }).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; });

  await withVerifiedBundle(encrypted, async (root, manifest) => {
    const parent = path.dirname(storageTarget);
    await mkdir(parent, { recursive: true, mode: 0o700 });
    // cp with errorOnExist refuses an existing destination directory, so stage into a fresh path it creates itself.
    const stagedStorage = path.join(parent, `.health-restore-${randomUUID()}`);
    try {
      await cp(path.join(root, "private-storage"), stagedStorage, { recursive: true, force: false, errorOnExist: true });
      await run("pg_restore", ["--clean", "--if-exists", "--no-owner", "--no-privileges", "--dbname", databaseUrl, path.join(root, manifest.database.path)]);
      await rename(stagedStorage, storageTarget);
      console.log(JSON.stringify({ status: "restored_to_staging", formatVersion: manifest.formatVersion, privateFileCount: manifest.privateStorage.length }));
    } catch (error) {
      await rm(stagedStorage, { recursive: true, force: true });
      throw error;
    }
  });
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "backup_restore_failed"); process.exitCode = 1; });
