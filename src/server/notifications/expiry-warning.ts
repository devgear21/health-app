/**
 * The expiry warning email. Like the publication email it is privacy-safe: it names no marker and carries no score
 * or value, so no health data sits in the participant's inbox. The app shows which reading it is. A simulation season's
 * warning says so, as everything showing simulation results does.
 */
export function expiryWarningNotification(input: { simulation?: boolean } = {}) {
  const subject = "A reading will stop counting soon";
  const textBody = "One of your readings will stop counting towards the leaderboard within a week. Sign in to the private Health Leaderboard to see which one and add a new reading.";
  if (!input.simulation) return { subject, textBody };
  return { subject: `Simulation: ${subject}`, textBody: `This is a simulation season: its results are not official. ${textBody}` };
}
