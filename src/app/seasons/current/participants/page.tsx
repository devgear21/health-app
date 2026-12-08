import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { auth } from "@/server/auth/auth";
import { activeMemberScope } from "@/server/db/active-member";
import { currentStandings } from "@/server/services/standings";
import { currentSeasonOf } from "@/server/services/season-roster";

/** The Season Participants view of the current season, for links that have no season id to hand. */
export default async function CurrentSeasonParticipantsPage() {
  const session = await auth.api.getSession({ headers: await headers() }); if (!session) redirect("/sign-in");
  const scope = await activeMemberScope(session.user.id);
  if (!scope) notFound();
  const published = await currentStandings(scope.groupId);
  const season = await currentSeasonOf(scope.groupId, published?.seasonId ?? null);
  if (!season) notFound();
  redirect(`/seasons/${season.id}/participants`);
}
