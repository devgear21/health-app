import { Decimal } from "@/domain/scoring/decimal";

export type ReferenceCategory = "Male" | "Female";
export type FrozenSeasonProfile = { profileVersion: string; ageBand: string; referenceCategory: ReferenceCategory; verifiedHeightCm: string; heightVersion: string; referenceVersion: string };

const vo2: Record<ReferenceCategory, Record<string, string>> = {
  Male: { "20-29": "51.1", "30-39": "48.3", "40-49": "46.4", "50-59": "43.4", "60-69": "39.5", "70-79": "36.7" },
  Female: { "20-29": "43.9", "30-39": "42.4", "40-49": "39.7", "50-59": "36.7", "60-69": "33.0", "70-79": "30.9" },
};

/** [score-hold floor, full-score goalpost] by sex and age band. */
const bodyFat: Record<ReferenceCategory, Record<string, readonly [string, string]>> = {
  Male: { "20-39": ["8", "20"], "40-59": ["11", "22"], "60-79": ["13", "25"] },
  Female: { "20-39": ["21", "33"], "40-59": ["23", "34"], "60-79": ["24", "36"] },
};

export function resolveVo2Target(profile: FrozenSeasonProfile): { status: "supported"; target: string } | { status: "outside_scope"; reason: string } {
  const target = vo2[profile.referenceCategory][profile.ageBand];
  return target ? { status: "supported", target } : { status: "outside_scope", reason: "vo2_reference_not_found" };
}

/** The zero goalpost sits a fixed 12 percentage points above the full-score goalpost (ADR 0003). */
const bodyFatZeroGap = 12;

export function resolveBodyFatGoalposts(profile: FrozenSeasonProfile): { status: "supported"; floor: string; full: string; zero: string } | { status: "outside_scope"; reason: string } {
  const startAge = Number(profile.ageBand.split("-")[0]);
  const groupedBand = startAge >= 20 && startAge <= 39 ? "20-39" : startAge >= 40 && startAge <= 59 ? "40-59" : startAge >= 60 && startAge <= 79 ? "60-79" : undefined;
  const anchors = groupedBand ? bodyFat[profile.referenceCategory][groupedBand] : undefined;
  return anchors ? { status: "supported", floor: anchors[0], full: anchors[1], zero: new Decimal(anchors[1]).plus(bodyFatZeroGap).toString() } : { status: "outside_scope", reason: "body_fat_reference_not_found" };
}
