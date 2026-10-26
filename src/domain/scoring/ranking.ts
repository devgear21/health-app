export type RankInput = { participantId: string; score: string };
export type Ranked = RankInput & { rank: number };

import { Decimal } from "./decimal";

export function rankCompetition(rows: RankInput[]): Ranked[] {
  const sorted = [...rows].sort((a, b) => {
    const scoreOrder = new Decimal(b.score).cmp(new Decimal(a.score));
    return scoreOrder || a.participantId.localeCompare(b.participantId);
  });
  let previous: string | undefined;
  let rank = 0;
  return sorted.map((row, index) => {
    if (previous === undefined || !new Decimal(row.score).eq(previous)) rank = index + 1;
    previous = row.score;
    return { ...row, rank };
  });
}
