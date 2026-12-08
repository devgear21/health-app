import { z } from "zod";

import { providers, syncedMarkers } from "@/domain/integrations/marker-source";

export const providerInput = z.enum(providers);

/** How a WHOOP connect round trip ended; the callback route puts it in `?whoop=` for the Devices card. */
export const whoopConnectOutcomes = ["connected", "denied", "expired", "in_use", "failed"] as const;
export type WhoopConnectOutcome = (typeof whoopConnectOutcomes)[number];
export const whoopConnectOutcome = z.enum(whoopConnectOutcomes);

export const setMarkerSourceInput = z.object({
  marker: z.enum(syncedMarkers),
  provider: providerInput,
});
