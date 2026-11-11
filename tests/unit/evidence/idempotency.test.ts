import { describe, expect, it } from "vitest";
import { classifyReplay, type SourceEvent } from "@/domain/evidence/idempotency";

const event: SourceEvent = { groupId: "g1", ownerId: "p1", source: "manual", sourceEventId: "event-1", payloadHash: "hash-a" };

describe("DAT-05 source-event idempotency", () => {
  it("classifies exact replay without creating another scoring input", () => expect(classifyReplay(event, { ...event })).toBe("replay"));
  it("flags a reused identity carrying a different payload", () => expect(classifyReplay(event, { ...event, payloadHash: "hash-b" })).toBe("conflict"));
  it("does not deduplicate equal values under a distinct source-event identity", () => expect(classifyReplay(event, { ...event, sourceEventId: "event-2" })).toBe("new"));
});
