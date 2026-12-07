import { describe, expect, it } from "vitest"
import { applyMonthlyDiscount, discountFen } from "./discount.ts"

describe("monthly discount", () => {
  it("rounds 9折 to the nearest jiao", () => {
    expect(discountFen(3)).toBe(270)
    expect(discountFen(4)).toBe(360)
    expect(discountFen(5)).toBe(450)
    expect(discountFen(10)).toBe(900)
  })

  it("keeps the ride that reaches 90 yuan at full fare", () => {
    const rides = [
      { date: "2026-12-07", fareYuan: 30 },
      { date: "2026-12-08", fareYuan: 30 },
      { date: "2026-12-09", fareYuan: 30 },
      { date: "2026-12-10", fareYuan: 10 },
    ]
    const result = applyMonthlyDiscount(rides, { qualifies: true })
    expect(result.items.map((item) => item.paidFen)).toEqual([3000, 3000, 3000, 900])
    expect(result.items[3]?.discounted).toBe(true)
    expect(result.totalFen).toBe(9900)
  })

  it("discounts immediately when prior spend is already 90", () => {
    const result = applyMonthlyDiscount([{ date: "2026-12-20", fareYuan: 5 }], {
      qualifies: true,
      priorYuan: 90,
      priorMonth: "2026-12",
    })
    expect(result.items[0]?.paidFen).toBe(450)
  })

  it("resets on the next calendar month", () => {
    const rides = [
      { date: "2026-12-31", fareYuan: 90 },
      { date: "2027-01-01", fareYuan: 5 },
    ]
    const result = applyMonthlyDiscount(rides, { qualifies: true })
    expect(result.items[0]?.discounted).toBe(false)
    expect(result.items[1]?.discounted).toBe(false)
    expect(result.items[1]?.paidFen).toBe(500)
  })

  it("does not discount when the payment medium does not qualify", () => {
    const result = applyMonthlyDiscount(
      [
        { date: "2026-12-01", fareYuan: 90 },
        { date: "2026-12-02", fareYuan: 5 },
      ],
      { qualifies: false },
    )
    expect(result.totalFen).toBe(9500)
    expect(result.items.every((item) => !item.discounted)).toBe(true)
  })
})
