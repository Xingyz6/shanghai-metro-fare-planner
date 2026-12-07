import { describe, expect, it } from "vitest"
import type { NetEdge } from "./network.ts"
import { fareFromMeters } from "./fare.ts"
import { fareLinks, findRide, findRideIn, quoteFare, rideLinks, shortestMeters, shortestMetersIn } from "./route.ts"

function edge(from: string, to: string, line: string, meters: number): NetEdge {
  return { from, to, line, lines: [line], meters, sharedTrack: false }
}

describe("route finding on a fixture", () => {
  const edges = [
    edge("A", "B", "1", 5000),
    edge("B", "D", "1", 5000),
    edge("A", "C", "2", 1000),
    edge("C", "D", "3", 1000),
  ]

  it("prices the shortest distance and draws the fewest-transfer path", () => {
    const meters = shortestMetersIn(fareLinks(edges, false), "A", "D")
    const ride = findRideIn(rideLinks(edges), "A", "D")
    expect(meters).toBe(2000)
    expect(fareFromMeters(meters ?? 0).yuan).toBe(3)
    expect(ride?.transfers).toBe(0)
    expect(ride?.stations).toEqual(["A", "B", "D"])
    expect(ride?.rideMeters).toBe(10000)
    expect(ride?.rideMeters).not.toBe(meters)
  })

  it("does not count a shared-track line change as a transfer", () => {
    const shared: NetEdge = {
      from: "A",
      to: "B",
      line: "3/4",
      lines: ["3", "4"],
      meters: 1000,
      sharedTrack: true,
    }
    const onward = edge("B", "C", "4", 1000)
    const ride = findRideIn(rideLinks([shared, onward]), "A", "C")
    expect(ride?.transfers).toBe(0)
    expect(ride?.stations).toEqual(["A", "B", "C"])
  })
})

describe("Shanghai network", () => {
  it("charges 人民广场 to 上海体育馆 from the shortest mileage, not the direct ride", () => {
    const quote = quoteFare("人民广场", "上海体育馆")
    const ride = findRide("人民广场", "上海体育馆")
    expect(shortestMeters("人民广场", "上海体育馆")).toBe(7561)
    expect(quote?.yuan).toBe(4)
    expect(ride?.transfers).toBe(0)
    expect(ride?.stations[0]).toBe("人民广场")
    expect(ride?.stations.at(-1)).toBe("上海体育馆")
    expect(ride?.rideMeters).toBe(7811)
    expect(quote?.meters).not.toBe(ride?.rideMeters)
  })

  it("keeps 嘉定北 on the network", () => {
    expect(shortestMeters("嘉定北", "人民广场")).toBeGreaterThan(0)
  })
})
