import { describe, expect, it } from "vitest"
import { fareFromMeters } from "./fare.ts"

describe("fareFromMeters", () => {
  it("uses right-closed brackets from the 2026-12-01 rule", () => {
    expect(fareFromMeters(1).yuan).toBe(3)
    expect(fareFromMeters(4000).yuan).toBe(3)
    expect(fareFromMeters(4001).yuan).toBe(4)
    expect(fareFromMeters(8000).yuan).toBe(4)
    expect(fareFromMeters(8001).yuan).toBe(5)
    expect(fareFromMeters(12000).yuan).toBe(5)
    expect(fareFromMeters(16000).yuan).toBe(6)
    expect(fareFromMeters(16001).yuan).toBe(7)
    expect(fareFromMeters(23000).yuan).toBe(7)
    expect(fareFromMeters(23001).yuan).toBe(8)
    expect(fareFromMeters(30000).yuan).toBe(8)
    expect(fareFromMeters(40000).yuan).toBe(9)
    expect(fareFromMeters(50000).yuan).toBe(10)
    expect(fareFromMeters(50001).yuan).toBe(11)
    expect(fareFromMeters(65000).yuan).toBe(11)
    expect(fareFromMeters(65001).yuan).toBe(12)
    expect(fareFromMeters(80000).yuan).toBe(12)
    expect(fareFromMeters(80001).yuan).toBe(13)
  })

  it("does not charge a zero-length trip", () => {
    expect(fareFromMeters(0).yuan).toBe(0)
  })
})
