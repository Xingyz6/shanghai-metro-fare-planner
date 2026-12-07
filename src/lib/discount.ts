import { monthKey } from "./dates.ts"

export const DISCOUNT_THRESHOLD_YUAN = 90
export const DISCOUNT_RATE = 0.9

export type DiscountRide = {
  date: string
  fareYuan: number
}

export type DiscountItem = {
  date: string
  fareFen: number
  paidFen: number
  discounted: boolean
  month: string
}

/**
 * 满额优惠, effective 2026-12-01.
 * In one calendar month, once spending on qualifying media reaches 90 yuan,
 * later rides are 9折 until the month ends. The ride that reaches 90 yuan is
 * still full fare ("累计满 90 元，给予后续票价 9 折").
 *
 * Rounding to 角 is an assumption: the notices do not publish a rounding rule.
 */
export function discountFen(fareYuan: number): number {
  return Math.round(fareYuan * DISCOUNT_RATE * 10) * 10
}

export function applyMonthlyDiscount(
  rides: DiscountRide[],
  options: { qualifies: boolean; priorYuan?: number; priorMonth?: string },
): { totalFen: number; items: DiscountItem[] } {
  const ordered = [...rides].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const spent = new Map<string, number>()
  const priorMonth = options.priorMonth
  if (priorMonth && options.priorYuan && options.priorYuan > 0) {
    spent.set(priorMonth, Math.round(options.priorYuan * 100))
  }
  const items: DiscountItem[] = []
  for (const ride of ordered) {
    const month = monthKey(ride.date)
    const fareFen = Math.round(ride.fareYuan * 100)
    const before = spent.get(month) ?? 0
    const discounted = options.qualifies && before >= DISCOUNT_THRESHOLD_YUAN * 100
    const paidFen = discounted ? discountFen(ride.fareYuan) : fareFen
    spent.set(month, before + paidFen)
    items.push({ date: ride.date, fareFen, paidFen, discounted, month })
  }
  const totalFen = items.reduce((sum, item) => sum + item.paidFen, 0)
  return { totalFen, items }
}
