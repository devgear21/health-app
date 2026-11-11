export type SourceEvent = { groupId: string; ownerId: string; source: string; sourceEventId: string; payloadHash: string };
export function classifyReplay(existing: SourceEvent | undefined, incoming: SourceEvent): "new" | "replay" | "conflict" {
  if (!existing) return "new";
  const sameIdentity = existing.groupId === incoming.groupId && existing.ownerId === incoming.ownerId && existing.source === incoming.source && existing.sourceEventId === incoming.sourceEventId;
  if (!sameIdentity) return "new";
  return existing.payloadHash === incoming.payloadHash ? "replay" : "conflict";
}
