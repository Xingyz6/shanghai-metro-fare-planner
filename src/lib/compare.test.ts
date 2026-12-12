import { describe, expect, it } from "vitest"
import { breakfastsFrom, evaluateTrips, type TripInput } from "./compare.ts"

function commute(over: Partial<TripInput> = {}): TripInput {
  return {
    id: "t1",
    fromId: "人民广场",
    toId: "上海体育馆",
    direction: "round",
    repeat: { kind: "official_workday" },
    rideOnHolidays: false,
    paused: false,
    ...over,
  }
}

describe("plan comparison", () => {
  it("sorts by money spent and does not rank a missing product", () => {
    const result = evaluateTrips([commute()], "2026-12-07", "2026-12-11", {
      qualifies: true,
      priorYuan: 0,
    })
    const priced = result.plans.filter((plan) => plan.status === "priced")
    const totals = priced.map((plan) => plan.totalFen)
    expect(totals).toEqual([...totals].sort((a, b) => a - b))
    expect(result.bestId).toBe(priced[0]?.id)
    const missing = result.plans.find((plan) => plan.id === "period-30")
    expect(missing?.status).toBe("unavailable")
    expect(missing?.unavailableLabel).toBe("不存在")
    expect(result.plans.find((plan) => plan.id === "count-10")?.unavailableLabel).toBe("不存在")
    expect(result.plans.find((plan) => plan.id === "suishenxing-day")?.unavailableLabel).toBe("无法核实")
  })

  it("does not apply the discount when the rider does not qualify", () => {
    const result = evaluateTrips([commute()], "2026-12-07", "2026-12-18", {
      qualifies: false,
      priorYuan: 0,
    })
    const discount = result.plans.find((plan) => plan.id === "discount")
    expect(discount?.status).toBe("unavailable")
    expect(discount?.unavailableLabel).toBe("不适用")
  })

  it("prices a package at its own price when buying it is not worth it", () => {
    const result = evaluateTrips(
      [commute({ direction: "oneway", repeat: { kind: "dates", dates: ["2026-12-07"] } })],
      "2026-12-07",
      "2026-12-07",
      { qualifies: true, priorYuan: 0 },
    )
    const pack = result.plans.find((plan) => plan.id === "count-35")
    // 一趟 4 元，35 次票 190 元：金额按买票算（190），不能退化成单程的 4 元。
    expect(pack?.verdict).toBe("skip")
    expect(pack?.purchaseFen).toBe(19000)
    expect(pack?.totalFen).toBe(19000)
    expect(pack?.ridesCovered).toBe(1)
    expect(pack?.unusedRides).toBe(34)
    expect(pack?.savingFen).toBeLessThan(0)
    expect(result.bestId).toBe("single")
  })

  it("buys a 35-ride package when it is cheaper and still leaves rides unused", () => {
    const result = evaluateTrips(
      [
        commute({
          fromId: "虹桥火车站",
          toId: "浦东1号2号航站楼",
          direction: "oneway",
          repeat: { kind: "official_workday" },
        }),
      ],
      "2026-12-07",
      "2027-01-05",
      { qualifies: true, priorYuan: 0 },
    )
    const pack = result.plans.find((plan) => plan.id === "count-35")
    const single = result.plans.find((plan) => plan.id === "single")
    expect(pack?.status).toBe("priced")
    expect(pack?.purchaseFen).toBe(19000)
    expect(pack?.ridesCovered).toBeGreaterThan(15)
    expect(pack?.unusedRides).toBeGreaterThan(0)
    expect(pack?.wasteRisk === "medium" || pack?.wasteRisk === "high").toBe(true)
    expect((pack?.totalFen ?? 0) < (single?.totalFen ?? 0)).toBe(true)
    expect((pack?.unusedValueFen ?? 0) > 0).toBe(true)
  })

  it("buys a day pass only when that day costs more than the pass", () => {
    const trips: TripInput[] = Array.from({ length: 8 }, (_, index) =>
      commute({
        id: `t${index}`,
        direction: "oneway",
        repeat: { kind: "dates", dates: ["2026-12-12"] },
      }),
    )
    const result = evaluateTrips(trips, "2026-12-12", "2026-12-12", { qualifies: false, priorYuan: 0 })
    const day = result.plans.find((plan) => plan.id === "day-1")
    const single = result.plans.find((plan) => plan.id === "single")
    expect(single?.totalFen).toBe(8 * 400)
    expect(day?.purchaseFen).toBe(2400)
    expect(day?.totalFen).toBe(2400)
    expect(day?.ridesCovered).toBe(8)
    expect((day?.totalFen ?? 0) < (single?.totalFen ?? 0)).toBe(true)
  })

  it("flags a weekend day that costs more than 20 yuan", () => {
    // 2026-12-12 是周六；花桥 → 龙阳路 单程约 11 元，往返 22 元
    const weekend = evaluateTrips(
      [commute({ fromId: "花桥", toId: "龙阳路", repeat: { kind: "dates", dates: ["2026-12-12"] } })],
      "2026-12-12",
      "2026-12-12",
      { qualifies: true, priorYuan: 0 },
    )
    expect(weekend.weekendSpree?.fareYuan).toBe(22)
    expect(breakfastsFrom(22)).toBe("1.2")

    // 同样的行程放在周一，不算周末
    const weekdayTrip = evaluateTrips(
      [commute({ fromId: "花桥", toId: "龙阳路", repeat: { kind: "dates", dates: ["2026-12-14"] } })],
      "2026-12-14",
      "2026-12-14",
      { qualifies: true, priorYuan: 0 },
    )
    expect(weekdayTrip.weekendSpree).toBeNull()

    // 周末但没超过 20 元
    const cheap = evaluateTrips(
      [commute({ repeat: { kind: "dates", dates: ["2026-12-12"] } })],
      "2026-12-12",
      "2026-12-12",
      { qualifies: true, priorYuan: 0 },
    )
    expect(cheap.weekendSpree).toBeNull()
  })

  it("resets the discount across the month boundary inside a range", () => {
    const result = evaluateTrips(
      [
        commute({
          direction: "oneway",
          repeat: { kind: "dates", dates: ["2026-12-31", "2027-01-01"] },
        }),
      ],
      "2026-12-31",
      "2027-01-01",
      { qualifies: true, priorYuan: 90 },
    )
    const discount = result.plans.find((plan) => plan.id === "discount")
    expect(discount?.basis.some((line) => line.includes("2026-12") && line.includes("9 折 1"))).toBe(true)
    expect(discount?.basis.some((line) => line.includes("2027-01") && line.includes("原价 1"))).toBe(true)
  })
})
