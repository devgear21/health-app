import path from "node:path";

import { withVerifiedBundle } from "./recovery-common";

async function main() {
  const encrypted = process.argv[2] ? path.resolve(process.argv[2]) : null;
  if (!encrypted) throw new Error("Usage: pnpm backup:verify /absolute/backup.tar.gpg");
  await withVerifiedBundle(encrypted, async (_root, manifest) => {
    console.log(JSON.stringify({ status: "verified", formatVersion: manifest.formatVersion, createdAt: manifest.createdAt, databaseBytes: manifest.database.byteSize, privateFileCount: manifest.privateStorage.length }));
  });
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "backup_verify_failed"); process.exitCode = 1; });
