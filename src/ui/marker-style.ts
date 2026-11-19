import type { MarkerKey } from "@/domain/policies/config";

import type { LineArtKind } from "./line-art";

/** Each marker keeps one colour field and one drawing everywhere it appears, so it is recognisable before it is read. */
export const markerStyle: Record<MarkerKey, { field: string; art: LineArtKind }> = {
  vo2: { field: "field", art: "waves" },
  waist_height: { field: "field field-amber", art: "dome" },
  hba1c: { field: "field field-clay", art: "arcs" },
  resting_heart_rate: { field: "field field-olive", art: "orbit" },
  body_fat: { field: "field field-taupe", art: "rings" },
  sleep: { field: "field field-dusk", art: "fan" },
};
