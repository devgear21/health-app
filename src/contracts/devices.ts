import { z } from "zod";

import { providers, syncedMarkers } from "@/domain/integrations/marker-source";

export const providerInput = z.enum(providers);

export const setMarkerSourceInput = z.object({
  marker: z.enum(syncedMarkers),
  provider: providerInput,
});
