import holidayFile from "../data/holidays.json" with { type: "json" }
import { addDays, compareIso, eachDate, weekday } from "./dates.ts"

export type RepeatRule =
  | { kind: "daily" }
  | { kind: "weekdays" }
  | { kind: "official_workday" }
  | { kind: "weekends" }
  | { kind: "weekly"; weekdays: number[] }
  | { kind: "dates"; dates: string[] }
  | { kind: "custom"; weekdays: number[]; includeMakeup: boolean }

const holidaySet = new Set(holidayFile.holidays)
const makeupSet = new Set(holidayFile.makeupWorkdays)
const publishedYears = new Set(Object.keys(holidayFile.sources))

export function isHoliday(iso: string): boolean {
  return holidaySet.has(iso)
}

export function isMakeupWorkday(iso: string): boolean {
  return makeupSet.has(iso)
}

export function yearPublished(year: number): boolean {
  return publishedYears.has(String(year))
}

export function expandDates(
  rule: RepeatRule,
  start: string,
  end: string,
  rideOnHolidays: boolean,
): { dates: string[]; warnings: string[] } {
  const warnings: string[] = []
  const seenYears = new Set<number>()
  const dates: string[] = []
  for (const iso of eachDate(start, end)) {
    const year = Number(iso.slice(0, 4))
    if (!yearPublished(year) && !seenYears.has(year) && rule.kind !== "dates") {
      seenYears.add(year)
      warnings.push(`${year} 年放假调休尚未公布，这一年只按星期判断，没有扣除法定节假日，也没有计入调休。`)
    }
    if (matches(rule, iso, rideOnHolidays)) dates.push(iso)
  }
  return { dates, warnings }
}

function matches(rule: RepeatRule, iso: string, rideOnHolidays: boolean): boolean {
  const holiday = isHoliday(iso)
  const makeup = isMakeupWorkday(iso)
  const day = weekday(iso)
  const isMonFri = day >= 1 && day <= 5
  const isWeekend = day === 0 || day === 6

  switch (rule.kind) {
    case "daily":
      return rideOnHolidays || !holiday
    case "weekdays":
      if (!isMonFri) return false
      return rideOnHolidays || !holiday
    case "official_workday":
      if (holiday) return rideOnHolidays
      if (makeup) return true
      return isMonFri
    case "weekends":
      if (!isWeekend || makeup) return false
      return rideOnHolidays || !holiday
    case "weekly":
      if (!rule.weekdays.includes(day)) return false
      return rideOnHolidays || !holiday
    case "custom":
      if (!(rule.weekdays.includes(day) || (rule.includeMakeup && makeup))) return false
      return rideOnHolidays || !holiday
    case "dates":
      return rule.dates.includes(iso)
    default:
      return false
  }
}

export function rangeForPreset(kind: "7" | "30" | "90", today: string): { start: string; end: string } {
  const days = kind === "7" ? 6 : kind === "30" ? 29 : 89
  return { start: today, end: addDays(today, days) }
}

export function inclusiveDays(start: string, end: string): number {
  if (compareIso(start, end) > 0) return 0
  return eachDate(start, end).length
}

const DAY = ["日", "一", "二", "三", "四", "五", "六"]

export function describeRule(rule: RepeatRule): string {
  switch (rule.kind) {
    case "daily":
      return "每天"
    case "weekdays":
      return "周一至周五"
    case "official_workday":
      return "法定工作日（含调休）"
    case "weekends":
      return "周末"
    case "weekly":
      return `每周${rule.weekdays.map((day) => DAY[day] ?? "").join("、")}`
    case "dates":
      return `指定 ${rule.dates.length} 天`
    case "custom":
      return `自定义${rule.includeMakeup ? "，含调休" : ""}`
    default:
      return "自定义"
  }
}
