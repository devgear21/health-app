/**
 * The expiry warning email. Like the publication email it is privacy-safe: it names no marker and carries no score
 * or value, so no health data sits in the participant's inbox. The app shows which reading it is.
 */
export function expiryWarningNotification() {
  return {
    subject: "A reading will stop counting soon",
    textBody: "One of your readings will stop counting towards the leaderboard within a week. Sign in to the private Health Leaderboard to see which one and add a new reading.",
  };
}
