import { describe,expect,it } from "vitest";
import { streakSubmissions, weeklyStreak } from "@/domain/engagement/badges";

// 2026-11-19 is a Thursday; its week runs Mon 16 Nov to Sun 22 Nov.
const asOf="2026-11-19T12:00:00Z";
describe("weekly streak",()=>{
  it("counts consecutive completed Monday-to-Sunday weeks with a submitted measurement",()=>{
    expect(weeklyStreak({submittedAt:["2026-11-02T09:00:00Z","2026-11-15T20:00:00Z","2026-10-27T08:00:00Z"],timeZone:"UTC",asOf})).toBe(3);
  });
  it("adds the current week once it has a submission but never breaks the streak while it is unfinished",()=>{
    const done=["2026-11-10T09:00:00Z","2026-11-03T09:00:00Z"];
    expect(weeklyStreak({submittedAt:done,timeZone:"UTC",asOf})).toBe(2);
    expect(weeklyStreak({submittedAt:[...done,"2026-11-16T07:00:00Z"],timeZone:"UTC",asOf})).toBe(3);
    expect(weeklyStreak({submittedAt:["2026-11-16T07:00:00Z"],timeZone:"UTC",asOf})).toBe(1);
  });
  it("is broken by a completed week without a submission",()=>{
    expect(weeklyStreak({submittedAt:["2026-11-12T09:00:00Z","2026-10-28T09:00:00Z","2026-10-21T09:00:00Z"],timeZone:"UTC",asOf})).toBe(1);
    expect(weeklyStreak({submittedAt:["2026-11-04T09:00:00Z"],timeZone:"UTC",asOf})).toBe(0);
    expect(weeklyStreak({submittedAt:[],timeZone:"UTC",asOf})).toBe(0);
  });
  it("places weeks in the participant's time zone",()=>{
    // 23:30 UTC on Sunday 15 Nov is already Monday 16 Nov in Berlin.
    expect(weeklyStreak({submittedAt:["2026-11-15T23:30:00Z"],timeZone:"UTC",asOf:"2026-11-17T12:00:00Z"})).toBe(1);
    expect(weeklyStreak({submittedAt:["2026-11-15T23:30:00Z"],timeZone:"Europe/Berlin",asOf:"2026-11-17T12:00:00Z"})).toBe(1);
    expect(weeklyStreak({submittedAt:["2026-11-15T23:30:00Z","2026-11-08T12:00:00Z"],timeZone:"Europe/Berlin",asOf:"2026-11-17T12:00:00Z"})).toBe(1);
    expect(weeklyStreak({submittedAt:["2026-11-15T23:30:00Z","2026-11-08T12:00:00Z"],timeZone:"UTC",asOf:"2026-11-17T12:00:00Z"})).toBe(2);
  });
});

describe("which submissions count towards the streak",()=>{
  it("counts every submitted reading except rejected ones, including ones still waiting for review",()=>{
    expect(streakSubmissions([
      {submittedAt:"2026-11-02T09:00:00Z",reviewDecision:null},
      {submittedAt:"2026-11-03T09:00:00Z",reviewDecision:"eligible"},
      {submittedAt:"2026-11-04T09:00:00Z",reviewDecision:"rejected"},
    ])).toEqual(["2026-11-02T09:00:00Z","2026-11-03T09:00:00Z"]);
  });
  it("keeps a corrected reading's week: the superseded original counts when it was submitted and the correction in its own week",()=>{
    const submittedAt=streakSubmissions([
      {submittedAt:"2026-11-03T09:00:00Z",reviewDecision:null},
      {submittedAt:"2026-11-12T09:00:00Z",reviewDecision:null},
    ]);
    expect(submittedAt).toEqual(["2026-11-03T09:00:00Z","2026-11-12T09:00:00Z"]);
    expect(weeklyStreak({submittedAt,timeZone:"UTC",asOf})).toBe(2);
  });
  it("so a week whose only reading was rejected breaks the streak",()=>{
    const submittedAt=streakSubmissions([{submittedAt:"2026-11-10T09:00:00Z",reviewDecision:"rejected"},{submittedAt:"2026-11-03T09:00:00Z",reviewDecision:null}]);
    expect(weeklyStreak({submittedAt,timeZone:"UTC",asOf})).toBe(0);
  });
});
