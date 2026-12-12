import productsFile from "../data/products.json" with { type: "json" }
import { addDays, eachDate, formatYuanFromFen, monthKey, weekday } from "./dates.ts"
import {
  applyMonthlyDiscount,
  DISCOUNT_RATE,
  DISCOUNT_THRESHOLD_YUAN,
  type DiscountRide,
} from "./discount.ts"
import { kmLabel } from "./fare.ts"
import { quoteFare } from "./route.ts"
import { expandDates, inclusiveDays, type RepeatRule } from "./schedule.ts"
import { stationName } from "./network.ts"

export type TripInput = {
  id: string
  fromId: string
  toId: string
  direction: "oneway" | "round"
  repeat: RepeatRule
  rideOnHolidays: boolean
  paused: boolean
  note?: string
}

export type WasteRisk = "none" | "low" | "medium" | "high"

/**
 * base = 计价方式本身（单程、满额优惠），不涉及买票。
 * buy  = 这个区间里买这份票确实更省，金额按买票算。
 * skip = 买这份票不省，金额按「最省的买法（至少买一份）」算，界面标不划算。
 */
export type PlanVerdict = "base" | "buy" | "skip"

export type PlanResult = {
  id: string
  name: string
  shortName: string
  status: "priced" | "unavailable"
  unavailableLabel?: string
  verdict: PlanVerdict
  /** 实际买了几份计次票 / 几张日票；单程和满额优惠为 0。 */
  units: number
  purchaseFen: number
  extraFen: number
  totalFen: number
  ridesTotal: number
  ridesCovered: number
  unusedRides: number | null
  unusedValueFen: number | null
  validity: string
  restrictions: string
  savingFen: number
  wasteRisk: WasteRisk
  basis: string[]
}

export type Evaluation = {
  start: string
  end: string
  activeTrips: number
  dayCount: number
  rideCount: number
  distanceMeters: number
  distanceKnown: boolean
  warnings: string[]
  rides: DiscountRide[]
  plans: PlanResult[]
  bestId: string | null
  /** 周末里花得最多的那一天；超过 20 元时界面上会出彩蛋。 */
  weekendSpree: { date: string; fareYuan: number } | null
}

type DayBucket = { date: string; fareFen: number; rideCount: number }

/** 周末单日花费最高的一天；彩蛋只在超过 20 元时触发。 */
export const WEEKEND_SPREE_YUAN = 20

/** 彩蛋里按一顿早饭 18 元折算能省几顿，保留一位小数。 */
export const BREAKFAST_YUAN = 18

export function breakfastsFrom(fareYuan: number): string {
  return (fareYuan / BREAKFAST_YUAN).toFixed(1)
}

function pickWeekendSpree(rides: DiscountRide[]): { date: string; fareYuan: number } | null {
  const byDate = new Map<string, number>()
  for (const ride of rides) byDate.set(ride.date, (byDate.get(ride.date) ?? 0) + ride.fareYuan)
  let top: { date: string; fareYuan: number } | null = null
  for (const [date, fareYuan] of byDate) {
    const day = weekday(date)
    if (day !== 0 && day !== 6) continue
    if (fareYuan <= WEEKEND_SPREE_YUAN) continue
    if (!top || fareYuan > top.fareYuan) top = { date, fareYuan }
  }
  return top
}

const priced = productsFile.priced
const unavailable = productsFile.unavailable

export function evaluateTrips(
  trips: TripInput[],
  start: string,
  end: string,
  options: { qualifies: boolean; priorYuan: number },
): Evaluation {
  const warnings: string[] = []
  const rides: DiscountRide[] = []
  let distanceMeters = 0
  let distanceKnown = true
  const active = trips.filter((trip) => !trip.paused)

  for (const trip of active) {
    const quote = quoteFare(trip.fromId, trip.toId)
    const expanded = expandDates(trip.repeat, start, end, trip.rideOnHolidays)
    for (const warning of expanded.warnings) {
      if (!warnings.includes(warning)) warnings.push(warning)
    }
    if (!quote || quote.yuan <= 0) {
      distanceKnown = false
      warnings.push(
        `${stationName(trip.fromId)} → ${stationName(trip.toId)} 不在普通票价范围内，或两站之间没有可达路径，未计入比较。`,
      )
      continue
    }
    const perDay = trip.direction === "round" ? 2 : 1
    for (const date of expanded.dates) {
      for (let i = 0; i < perDay; i++) rides.push({ date, fareYuan: quote.yuan })
      distanceMeters += quote.meters * perDay
    }
  }

  rides.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const dayCount = new Set(rides.map((ride) => ride.date)).size
  const singleFen = rides.reduce((sum, ride) => sum + ride.fareYuan * 100, 0)
  const plans: PlanResult[] = []

  plans.push(singlePlan(rides, singleFen))
  plans.push(discountPlan(rides, start, options, singleFen))
  for (const product of priced) {
    if (product.kind === "ride_package" && product.rides != null) {
      plans.push(packagePlan(rides, product, singleFen))
    } else if (product.kind === "day_pass" && product.spanDays) {
      plans.push(dayPassPlan(rides, product, singleFen))
    }
  }
  for (const item of unavailable) {
    plans.push({
      id: item.id,
      name: item.name,
      shortName: item.name,
      status: "unavailable",
      unavailableLabel: item.status,
      verdict: "base",
      units: 0,
      purchaseFen: 0,
      extraFen: 0,
      totalFen: 0,
      ridesTotal: rides.length,
      ridesCovered: 0,
      unusedRides: null,
      unusedValueFen: null,
      validity: "—",
      restrictions: item.note,
      savingFen: 0,
      wasteRisk: "none",
      basis: [item.note],
    })
  }

  const pricedPlans = plans.filter((plan) => plan.status === "priced")
  pricedPlans.sort((a, b) => a.totalFen - b.totalFen || a.name.localeCompare(b.name, "zh"))
  const unavailablePlans = plans.filter((plan) => plan.status === "unavailable")
  const ordered = [...pricedPlans, ...unavailablePlans]

  return {
    start,
    end,
    activeTrips: active.length,
    dayCount,
    rideCount: rides.length,
    distanceMeters,
    distanceKnown,
    warnings,
    rides,
    weekendSpree: pickWeekendSpree(rides),
    plans: ordered,
    bestId: pricedPlans[0]?.id ?? null,
  }
}

function singlePlan(rides: DiscountRide[], singleFen: number): PlanResult {
  return {
    id: "single",
    name: "单程票",
    shortName: "单程票",
    status: "priced",
    verdict: "base",
    units: 0,
    purchaseFen: 0,
    extraFen: singleFen,
    totalFen: singleFen,
    ridesTotal: rides.length,
    ridesCovered: rides.length,
    unusedRides: 0,
    unusedValueFen: 0,
    validity: "当日当次",
    restrictions: "纸质单程票不享受满额优惠。票价只看两站最短里程，与地图上的推荐乘车路径无关。",
    savingFen: 0,
    wasteRisk: "none",
    basis: [
      `共 ${rides.length} 乘次，按最短路径里程套用 2026-12-01 票价表，合计 ${formatYuanFromFen(singleFen)} 元。`,
      "这一栏是基准，其它方案的「比单程省」都相对它计算。",
      "里程来自站间距估算，不是申通公布的计费里程表，票价是估算。",
    ],
  }
}

function discountPlan(
  rides: DiscountRide[],
  start: string,
  options: { qualifies: boolean; priorYuan: number },
  singleFen: number,
): PlanResult {
  if (!options.qualifies) {
    return {
      id: "discount",
      name: "单程票 + 满额优惠",
      shortName: "满额优惠",
      status: "unavailable",
      unavailableLabel: "不适用",
      verdict: "base",
      units: 0,
      purchaseFen: 0,
      extraFen: 0,
      totalFen: 0,
      ridesTotal: rides.length,
      ridesCovered: 0,
      unusedRides: null,
      unusedValueFen: null,
      validity: "自然月",
      restrictions: "当前按「不符合优惠的支付方式」计算。纸质单程票不参加满额优惠。",
      savingFen: 0,
      wasteRisk: "none",
      basis: ["打开「使用交通卡或乘车码」后，才会按满额优惠计费。"],
    }
  }
  const applied = applyMonthlyDiscount(rides, {
    qualifies: true,
    priorYuan: options.priorYuan,
    priorMonth: monthKey(start),
  })
  const months = new Map<string, { full: number; cut: number; paid: number }>()
  for (const item of applied.items) {
    const row = months.get(item.month) ?? { full: 0, cut: 0, paid: 0 }
    if (item.discounted) row.cut += 1
    else row.full += 1
    row.paid += item.paidFen
    months.set(item.month, row)
  }
  const basis = [
    `同一支付渠道自然月累计满 ${DISCOUNT_THRESHOLD_YUAN} 元后，后续票价按 ${DISCOUNT_RATE * 10} 折。跨月清零。`,
    "累计满 90 元的那一乘仍按原价，之后才打折。9 折四舍五入到角，官方通稿没有写取整规则，这里是估算。",
    options.priorYuan > 0
      ? `区间开始当月另计已累计 ${options.priorYuan} 元。其它月份从 0 起算，且只统计本计划里的行程。`
      : "只统计本计划里的行程。开始当月如果还有别的地铁消费，填在「本月已累计」。",
  ]
  for (const [month, row] of months) {
    basis.push(`${month}：原价 ${row.full} 次，9 折 ${row.cut} 次，实付 ${formatYuanFromFen(row.paid)} 元。`)
  }
  return {
    id: "discount",
    name: "单程票 + 满额优惠",
    shortName: "满额优惠",
    status: "priced",
    verdict: "base",
    units: 0,
    purchaseFen: 0,
    extraFen: applied.totalFen,
    totalFen: applied.totalFen,
    ridesTotal: rides.length,
    ridesCovered: rides.length,
    unusedRides: 0,
    unusedValueFen: 0,
    validity: "自然月内，满额后至月底",
    restrictions:
      "同一支付渠道：交通卡、银行卡、数字人民币硬钱包，或大都会 / 公共交通 / 随申码。含市域线，不含磁浮和金山铁路。不与计次票同享。",
    savingFen: singleFen - applied.totalFen,
    wasteRisk: "none",
    basis,
  }
}

function packagePlan(
  rides: DiscountRide[],
  product: (typeof priced)[number] & { rides: number; priceYuan: number; validDays?: number },
  singleFen: number,
): PlanResult {
  const solved = solvePackage(
    rides.map((ride) => ({ date: ride.date, fareFen: ride.fareYuan * 100 })),
    product.rides,
    product.priceYuan * 100,
    product.validDays ?? 30,
  )
  const priceFen = product.priceYuan * 100
  if (solved.packages === 0 && rides.length > 0) {
    // 买票反而更贵：这一行按「最省的买法」报价（至少买一份），并标不划算。
    const forced = onePackCost(
      rides.map((ride) => ({ date: ride.date, fareFen: ride.fareYuan * 100 })),
      product.rides,
      priceFen,
      product.validDays ?? 30,
    )
    const unused = product.rides - forced.covered
    const unusedValue = Math.round((unused / product.rides) * priceFen)
    return {
      id: product.id,
      name: product.name,
      shortName: product.shortName,
      status: "priced",
      verdict: "skip",
      units: 1,
      purchaseFen: priceFen,
      extraFen: forced.totalFen - priceFen,
      totalFen: forced.totalFen,
      ridesTotal: rides.length,
      ridesCovered: forced.covered,
      unusedRides: unused,
      unusedValueFen: unusedValue,
      validity: product.validity,
      restrictions: product.restrictions,
      savingFen: singleFen - forced.totalFen,
      wasteRisk: wasteRatio(unused, product.rides),
      basis: [
        `售价 ${product.priceYuan} 元 / ${product.rides} 次，单次折合 ${(product.priceYuan / product.rides).toFixed(2)} 元。`,
        `你这 ${rides.length} 程按单程是 ${formatYuanFromFen(singleFen)} 元。最省的买法是买 1 份：覆盖 ${forced.covered} 次，剩下 ${rides.length - forced.covered} 程仍按单程原价。`,
        `买 1 份 + 剩余单程 = ${formatYuanFromFen(forced.totalFen)} 元，比不买贵 ${formatYuanFromFen(forced.totalFen - singleFen)} 元，所以这一栏不建议购买。`,
        "买更多份只会更贵：区间里坐得少，多买的次数用不掉，按售价分摊后也不能退。",
      ],
    }
  }
  const unusedValue = solved.packages === 0 ? 0 : Math.round((solved.unused / (solved.packages * product.rides)) * solved.packages * product.priceYuan * 100)
  const risk = wasteRatio(solved.unused, solved.packages * product.rides)
  return {
    id: product.id,
    name: product.name,
    shortName: product.shortName,
    status: "priced",
    verdict: "buy",
    units: solved.packages,
    purchaseFen: solved.packages * product.priceYuan * 100,
    extraFen: solved.extraFen,
    totalFen: solved.totalFen,
    ridesTotal: rides.length,
    ridesCovered: solved.covered,
    unusedRides: solved.unused,
    unusedValueFen: unusedValue,
    validity: product.validity,
    restrictions: product.restrictions,
    savingFen: singleFen - solved.totalFen,
    wasteRisk: risk,
    basis: [
      `售价 ${product.priceYuan} 元 / ${product.rides} 次，激活当日起 ${product.validDays ?? 30} 个自然日。用完可以马上再买；没用完则要到期才能再买。`,
      "按时间顺序抵扣，不挑贵的车次。未覆盖的车次按单程原价另付，不叠加满额优惠。",
      `购入 ${solved.packages} 份，覆盖 ${solved.covered} 次，未使用 ${solved.unused} 次。未使用额度 ${formatYuanFromFen(unusedValue)} 元是按售价分摊的，不能退、不能转让。`,
      `购入 ${formatYuanFromFen(solved.packages * product.priceYuan * 100)} 元 + 额外单程 ${formatYuanFromFen(solved.extraFen)} 元 = 实际支出 ${formatYuanFromFen(solved.totalFen)} 元。`,
      "假设在第一趟要抵扣的那天激活，并且能在购买后 7 日内完成激活。",
    ],
  }
}

function dayPassPlan(
  rides: DiscountRide[],
  product: (typeof priced)[number] & { priceYuan: number; spanDays?: number },
  singleFen: number,
): PlanResult {
  const span = product.spanDays ?? 1
  const solved = solveDayPass(
    rides.map((ride) => ({ date: ride.date, fareFen: ride.fareYuan * 100 })),
    product.priceYuan * 100,
    span,
  )
  const emptyRatio = solved.passDays === 0 ? 0 : solved.emptyDays / solved.passDays
  const priceFen = product.priceYuan * 100
  if (solved.passes === 0 && rides.length > 0) {
    // 这张票在区间里从来没划算过：按「买一张」的实际代价报价，并标不划算。
    const days = dayBuckets(rides.map((ride) => ({ date: ride.date, fareFen: ride.fareYuan * 100 })))
    const allFen = days.reduce((sum, day) => sum + day.fareFen, 0)
    const best = bestWindow(days, span)
    const totalFen = priceFen + allFen - best.fareFen
    return {
      id: product.id,
      name: product.name,
      shortName: product.shortName,
      status: "priced",
      verdict: "skip",
      units: 1,
      purchaseFen: priceFen,
      extraFen: allFen - best.fareFen,
      totalFen,
      ridesTotal: rides.length,
      ridesCovered: best.covered,
      unusedRides: null,
      unusedValueFen: null,
      validity: product.validity,
      restrictions: product.restrictions,
      savingFen: singleFen - totalFen,
      wasteRisk: "none",
      basis: [
        `售价 ${product.priceYuan} 元，覆盖连续 ${span} 个自然日。`,
        `行程里最贵的一段 ${span} 天合计 ${formatYuanFromFen(best.fareFen)} 元，还不够一张票钱。`,
        `买 1 张 + 其余日子单程 = ${formatYuanFromFen(totalFen)} 元，比不买贵 ${formatYuanFromFen(totalFen - singleFen)} 元，所以这一栏不建议购买。`,
      ],
    }
  }
  return {
    id: product.id,
    name: product.name,
    shortName: product.shortName,
    status: "priced",
    verdict: "buy",
    units: solved.passes,
    purchaseFen: solved.passes * product.priceYuan * 100,
    extraFen: solved.extraFen,
    totalFen: solved.totalFen,
    ridesTotal: rides.length,
    ridesCovered: solved.covered,
    unusedRides: null,
    unusedValueFen: null,
    validity: product.validity,
    restrictions: product.restrictions,
    savingFen: singleFen - solved.totalFen,
    wasteRisk: emptyRatio > 0.3 ? "medium" : "low",
    basis: [
      `售价 ${product.priceYuan} 元，覆盖连续 ${span} 个自然日。没有钟点，所以用自然日近似 24 / 72 小时。`,
      "只在比这几天的单程更便宜时才购买，其余日子按单程原价，不叠加满额优惠。",
      `购买 ${solved.passes} 张，覆盖 ${solved.covered} 乘次。票覆盖的日子里有 ${solved.emptyDays} 天没有行程。`,
      `购入 ${formatYuanFromFen(solved.passes * product.priceYuan * 100)} 元 + 额外单程 ${formatYuanFromFen(solved.extraFen)} 元 = 实际支出 ${formatYuanFromFen(solved.totalFen)} 元。`,
    ],
  }
}

type PackRide = { date: string; fareFen: number }

/** 每张计次票从第一趟要抵扣的那天起算，30 天窗口内最多覆盖 count 次，其余按单程。 */
function onePackCost(rides: PackRide[], count: number, priceFen: number, validDays: number) {
  const start = rides[0]?.date
  if (!start) return { totalFen: priceFen, covered: 0 }
  const end = addDays(start, validDays - 1)
  let covered = 0
  while (covered < rides.length && covered < count && (rides[covered]?.date ?? "") <= end) covered += 1
  const restFen = rides.slice(covered).reduce((sum, ride) => sum + ride.fareFen, 0)
  return { totalFen: priceFen + restFen, covered }
}

/** 连续的自然日，没有行程的日子也保留，日票按自然日覆盖。 */
function dayBuckets(rides: PackRide[]): DayBucket[] {
  if (rides.length === 0) return []
  const first = rides[0]?.date ?? ""
  const last = rides[rides.length - 1]?.date ?? first
  const fareByDay = new Map<string, DayBucket>()
  for (const ride of rides) {
    const row = fareByDay.get(ride.date) ?? { date: ride.date, fareFen: 0, rideCount: 0 }
    row.fareFen += ride.fareFen
    row.rideCount += 1
    fareByDay.set(ride.date, row)
  }
  return eachDate(first, last).map((date) => fareByDay.get(date) ?? { date, fareFen: 0, rideCount: 0 })
}

/** 买一张最划算的日票能覆盖哪一段：窗口内单程合计最大的一段。 */
function bestWindow(days: DayBucket[], span: number) {
  let best = { fareFen: 0, covered: 0 }
  for (let i = 0; i < days.length; i++) {
    let fareFen = 0
    let covered = 0
    for (let k = 0; k < span && i + k < days.length; k++) {
      fareFen += days[i + k]?.fareFen ?? 0
      covered += days[i + k]?.rideCount ?? 0
    }
    if (fareFen > best.fareFen) best = { fareFen, covered }
  }
  return best
}

function solvePackage(rides: PackRide[], count: number, priceFen: number, validDays: number) {
  const n = rides.length
  const memo = new Map<number, { cost: number; kind: "single" | "pack"; next: number; used: number }>()
  function dp(i: number): number {
    if (i >= n) return 0
    const cached = memo.get(i)
    if (cached) return cached.cost
    let cost = (rides[i]?.fareFen ?? 0) + dp(i + 1)
    let kind: "single" | "pack" = "single"
    let next = i + 1
    let used = 0
    const start = rides[i]?.date
    if (start) {
      const end = addDays(start, validDays - 1)
      let j = i
      while (j < n && used < count && (rides[j]?.date ?? "") <= end) {
        used += 1
        j += 1
      }
      const packCost = priceFen + dp(j)
      if (packCost < cost) {
        cost = packCost
        kind = "pack"
        next = j
      }
    }
    memo.set(i, { cost, kind, next, used })
    return cost
  }
  const totalFen = n === 0 ? 0 : dp(0)
  let packages = 0
  let covered = 0
  let unused = 0
  let cursor = 0
  while (cursor < n) {
    const choice = memo.get(cursor)
    if (!choice) break
    if (choice.kind === "pack") {
      packages += 1
      covered += choice.used
      unused += count - choice.used
      cursor = choice.next
    } else {
      cursor += 1
    }
  }
  const extraFen = totalFen - packages * priceFen
  return { totalFen, packages, covered, unused, extraFen }
}

function solveDayPass(rides: PackRide[], priceFen: number, span: number) {
  if (rides.length === 0) {
    return { totalFen: 0, passes: 0, covered: 0, extraFen: 0, emptyDays: 0, passDays: 0 }
  }
  const days = dayBuckets(rides)
  const memo = new Map<number, { cost: number; pass: boolean }>()
  function dp(i: number): number {
    if (i >= days.length) return 0
    const cached = memo.get(i)
    if (cached) return cached.cost
    const day = days[i]
    let cost = (day?.fareFen ?? 0) + dp(i + 1)
    let pass = false
    if (day && day.rideCount > 0) {
      const passCost = priceFen + dp(i + span)
      if (passCost < cost) {
        cost = passCost
        pass = true
      }
    }
    memo.set(i, { cost, pass })
    return cost
  }
  const totalFen = dp(0)
  let passes = 0
  let covered = 0
  let extraFen = 0
  let emptyDays = 0
  let passDays = 0
  let i = 0
  while (i < days.length) {
    const choice = memo.get(i)
    const day = days[i]
    if (choice?.pass) {
      passes += 1
      for (let k = 0; k < span && i + k < days.length; k++) {
        const coveredDay = days[i + k]
        passDays += 1
        if (!coveredDay || coveredDay.rideCount === 0) emptyDays += 1
        else covered += coveredDay.rideCount
      }
      i += span
    } else {
      extraFen += day?.fareFen ?? 0
      i += 1
    }
  }
  return { totalFen, passes, covered, extraFen, emptyDays, passDays }
}

function wasteRatio(unused: number, capacity: number): WasteRisk {
  if (capacity <= 0 || unused <= 0) return "none"
  const ratio = unused / capacity
  if (ratio <= 0.1) return "low"
  if (ratio <= 0.3) return "medium"
  return "high"
}

export function presetBest(
  trips: TripInput[],
  today: string,
  options: { qualifies: boolean; priorYuan: number },
): { label: string; days: number; bestName: string; totalFen: number }[] {
  return ([7, 30, 90] as const).map((days) => {
    const start = today
    const end = addDays(today, days - 1)
    const result = evaluateTrips(trips, start, end, options)
    const best = result.plans.find((plan) => plan.id === result.bestId)
    return {
      label: `未来${days}天`,
      days,
      bestName: best?.shortName ?? "—",
      totalFen: best?.totalFen ?? 0,
    }
  })
}

export function rangeLength(start: string, end: string): number {
  return inclusiveDays(start, end)
}

export { kmLabel }
