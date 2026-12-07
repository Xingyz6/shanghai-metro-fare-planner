/**
 * Shanghai rail fare from charged kilometres.
 *
 * Brackets effective 2026-12-01, 沪发改价调〔2026〕58号:
 * 起乘价 3 元，0–4 公里；之后每 4、4、4、7、7、10、10 公里加 1 元，
 * 50 公里以上每 15 公里加 1 元。
 *
 * Intervals are right-closed. China Daily (2026-11-25) says the starting fare
 * covers trips of up to 4 km, and a trip of more than 50 km and up to 65 km
 * costs 11 yuan. Exactly 4.000 km stays in the 3-yuan band; 4.001 km is 4 yuan.
 *
 * The yuan amount depends only on distance. It does not depend on which path
 * the rider is shown, or on how many times they transfer.
 */

export type FareQuote = {
  meters: number
  yuan: number
  /** Human description of the bracket that was applied. */
  bracket: string
}

const STEPS: { upTo: number; yuan: number; label: string }[] = [
  { upTo: 4_000, yuan: 3, label: "0–4 公里" },
  { upTo: 8_000, yuan: 4, label: "4–8 公里" },
  { upTo: 12_000, yuan: 5, label: "8–12 公里" },
  { upTo: 16_000, yuan: 6, label: "12–16 公里" },
  { upTo: 23_000, yuan: 7, label: "16–23 公里" },
  { upTo: 30_000, yuan: 8, label: "23–30 公里" },
  { upTo: 40_000, yuan: 9, label: "30–40 公里" },
  { upTo: 50_000, yuan: 10, label: "40–50 公里" },
]

export function fareFromMeters(meters: number): FareQuote {
  const safe = Math.max(0, Math.round(meters))
  if (safe === 0) {
    return { meters: 0, yuan: 0, bracket: "同站，不计费" }
  }
  for (const step of STEPS) {
    if (safe <= step.upTo) {
      return { meters: safe, yuan: step.yuan, bracket: step.label }
    }
  }
  const extra = safe - 50_000
  const blocks = Math.ceil(extra / 15_000)
  const upper = 50 + blocks * 15
  const lower = upper - 15
  return {
    meters: safe,
    yuan: 10 + blocks,
    bracket: `${lower}–${upper} 公里`,
  }
}

export function kmLabel(meters: number): string {
  return (meters / 1000).toFixed(2)
}
