import {describe,expect,it} from "vitest";
import {publicationNotification} from "@/server/notifications/publication";
describe("privacy-safe publication notifications",()=>{it.each(["published","replaced","unpublished"] as const)("contains no score detail for %s",kind=>{const message=publicationNotification(kind,"Synthetic Season");expect(message.textBody).toContain("Sign in");expect(message.textBody).not.toMatch(/score|rank|measurement|HbA1c|VO₂/i);});});
