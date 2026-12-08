/** The anonymised alias a participant keeps on past seasons once they are removed or their data is deleted. */
export function deletedParticipantAlias(participantId: string): string {
  return `Deleted participant ${participantId.slice(0, 8)}`;
}
