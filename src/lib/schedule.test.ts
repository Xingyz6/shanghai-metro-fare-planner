import { describe, expect, it } from "vitest"
import { expandDates } from "./schedule.ts"

describe("schedule expansion", () => {
  it("includes both ends of the range", () => {
    const { dates } = expandDates({ kind: "daily" }, "2026-12-07", "2026-12-09", true)
    expect(dates).toEqual(["2026-12-07", "2026-12-08", "2026-12-09"])
  })

  it("skips a weekday holiday unless the rider opts in", () => {
    const off = expandDates({ kind: "weekdays" }, "2026-04-30", "2026-05-01", false)
    const on = expandDates({ kind: "weekdays" }, "2026-04-30", "2026-05-01", true)
    expect(off.dates).toEqual(["2026-04-30"])
    expect(on.dates).toEqual(["2026-04-30", "2026-05-01"])
  })

  it("treats a makeup Sunday as a workday and not as a weekend", () => {
    const work = expandDates({ kind: "official_workday" }, "2026-01-03", "2026-01-04", false)
    const weekend = expandDates({ kind: "weekends" }, "2026-01-04", "2026-01-04", true)
    const calendar = expandDates({ kind: "weekdays" }, "2026-01-03", "2026-01-04", true)
    expect(work.dates).toEqual(["2026-01-04"])
    expect(weekend.dates).toEqual([])
    expect(calendar.dates).toEqual([])
  })

  it("keeps Spring Festival off the commute and the makeup Saturday on it", () => {
    const dates = expandDates(
      { kind: "official_workday" },
      "2026-02-13",
      "2026-02-16",
      false,
    ).dates
    expect(dates).toEqual(["2026-02-13", "2026-02-14"])
    expect(dates).not.toContain("2026-02-15")
  })

  it("honours an explicit date even when it is a holiday", () => {
    const { dates } = expandDates({ kind: "dates", dates: ["2026-10-01"] }, "2026-10-01", "2026-10-03", false)
    expect(dates).toEqual(["2026-10-01"])
  })

  it("drops dates outside the range", () => {
    const { dates } = expandDates(
      { kind: "dates", dates: ["2026-12-01", "2026-12-07", "2026-12-20"] },
      "2026-12-07",
      "2026-12-07",
      true,
    )
    expect(dates).toEqual(["2026-12-07"])
  })

  it("warns when the year has no published holiday notice", () => {
    const { dates, warnings } = expandDates({ kind: "weekdays" }, "2028-01-03", "2028-01-03", false)
    expect(dates).toEqual(["2028-01-03"])
    expect(warnings[0]).toContain("2028")
    expect(warnings[0]).toContain("尚未公布")
  })

  it("can add makeup days on top of chosen weekdays", () => {
    const { dates } = expandDates(
      { kind: "custom", weekdays: [1, 2, 3, 4, 5], includeMakeup: true },
      "2026-02-14",
      "2026-02-16",
      false,
    )
    expect(dates).toEqual(["2026-02-14"])
  })
})
