import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { latestReviewDecision, superseded } from "@/server/db/measurement-status";

const render = (fragment: Parameters<PgDialect["sqlToQuery"]>[0]) => new PgDialect().sqlToQuery(fragment);
const cutoff = new Date("2026-11-20T02:00:00Z");

describe("a reading's review and correction status", () => {
  it("reads the latest review decision on the reading", () => {
    const query = render(latestReviewDecision(sql`m.id`));
    expect(query.sql).toContain("er.measurement_id = m.id");
    expect(query.sql).toContain("order by er.created_at desc, er.id desc limit 1");
    expect(query.params).toEqual([]);
  });
  it("only considers reviews made at or before a cutoff when given one", () => {
    const query = render(latestReviewDecision(sql`m.id`, cutoff));
    expect(query.sql).toContain("er.created_at <= $1");
    expect(query.params).toEqual([cutoff]);
  });
  it("counts a reading as superseded once a correction of it exists", () => {
    const query = render(superseded(sql`m.id`));
    expect(query.sql).toContain("exists(select 1 from measurements successor where successor.supersedes_id = m.id");
    expect(query.params).toEqual([]);
  });
  it("only counts corrections made at or before a cutoff when given one", () => {
    const query = render(superseded(sql`m.id`, cutoff));
    expect(query.sql).toContain("successor.created_at <= $1");
    expect(query.params).toEqual([cutoff]);
  });
});
