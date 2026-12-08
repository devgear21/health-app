import "server-only";

import type { Provider } from "@/domain/integrations/marker-source";
import { deviceConnections } from "@/server/db/schema";
import { revokeWhoopAccess, whoopDepsFromEnv, type SealedWhoopTokens, type WhoopDeps } from "@/server/integrations/whoop/connection";

/** What revoking at a provider needs: WHOOP's app credentials, or null while WHOOP is switched off. */
export type RevokeDeps = { whoop: WhoopDeps | null };

export function revokeDepsFromEnv(): RevokeDeps {
  return { whoop: whoopDepsFromEnv() };
}

/** A connection's credentials as read just before they were cleared. Apple holds none: only its ingest token hash. */
export type ReleasedCredentials = { provider: Extract<Provider, "apple_hae"> } | ({ provider: Extract<Provider, "whoop"> } & SealedWhoopTokens);

/** The columns to select for ReleasedCredentials. */
export const releasedCredentialColumns = {
  provider: deviceConnections.provider,
  accessTokenCiphertext: deviceConnections.accessTokenCiphertext,
  refreshTokenCiphertext: deviceConnections.refreshTokenCiphertext,
  accessTokenExpiresAt: deviceConnections.accessTokenExpiresAt,
};

/**
 * `revoked`: the provider confirmed. `not_revoked`: it could not be asked or refused; the grant lapses on its own once
 * unused. `local_only`: the provider holds nothing to revoke (Apple: clearing the ingest token hash is the revocation).
 */
export type ProviderRevocation = "revoked" | "not_revoked" | "local_only";

/** Revokes cleared credentials at their provider, best effort. Call after the local clear has committed or is locked in. */
export async function revokeAtProvider(released: ReleasedCredentials, deps: RevokeDeps): Promise<ProviderRevocation> {
  if (released.provider === "apple_hae") return "local_only";
  if (!deps.whoop) return "not_revoked";
  return (await revokeWhoopAccess(released, deps.whoop)) ? "revoked" : "not_revoked";
}
