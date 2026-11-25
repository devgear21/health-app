/** Who did something: a signed-in person, or a named service acting with no person behind it. */
export type Initiator = { actorId: string } | { serviceIdentity: string };

/** The service identity recorded on everything the scheduled daily update does. */
export const DAILY_UPDATE_SERVICE = "daily-update";
