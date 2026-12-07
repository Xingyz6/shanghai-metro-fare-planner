import { fareFromMeters, type FareQuote } from "./fare.ts"
import { edges as networkEdges, lineName, stationById, type NetEdge } from "./network.ts"

export type RideLeg = {
  line: string
  lineLabel: string
  from: string
  to: string
  meters: number
}

export type RidePath = {
  stations: string[]
  legs: RideLeg[]
  transfers: number
  stops: number
  rideMeters: number
}

type FareLink = { to: string; meters: number }
type RideLink = { to: string; edge: NetEdge }

export function fareLinks(edgeList: NetEdge[], fareOnly = true): Map<string, FareLink[]> {
  const map = new Map<string, FareLink[]>()
  for (const edge of edgeList) {
    if (fareOnly) {
      const fromOk = stationById.get(edge.from)?.fareScope !== false
      const toOk = stationById.get(edge.to)?.fareScope !== false
      if (!fromOk || !toOk) continue
      if (stationById.has(edge.from) && !stationById.get(edge.from)?.fareScope) continue
      if (stationById.has(edge.to) && !stationById.get(edge.to)?.fareScope) continue
    }
    addFare(map, edge.from, edge.to, edge.meters)
    addFare(map, edge.to, edge.from, edge.meters)
  }
  return map
}

function addFare(map: Map<string, FareLink[]>, from: string, to: string, meters: number) {
  const list = map.get(from) ?? []
  const existing = list.find((item) => item.to === to)
  if (!existing) list.push({ to, meters })
  else if (meters < existing.meters) existing.meters = meters
  map.set(from, list)
}

export function rideLinks(edgeList: NetEdge[]): Map<string, RideLink[]> {
  const map = new Map<string, RideLink[]>()
  for (const edge of edgeList) {
    const from = stationById.get(edge.from)
    const to = stationById.get(edge.to)
    if (from && !from.fareScope) continue
    if (to && !to.fareScope) continue
    const left = map.get(edge.from) ?? []
    left.push({ to: edge.to, edge })
    map.set(edge.from, left)
    const right = map.get(edge.to) ?? []
    right.push({ to: edge.from, edge })
    map.set(edge.to, right)
  }
  return map
}

const fareAdj = fareLinks(networkEdges)
const rideAdj = rideLinks(networkEdges)

export function shortestMetersIn(adj: Map<string, FareLink[]>, fromId: string, toId: string): number | null {
  if (fromId === toId) return 0
  const dist = new Map<string, number>([[fromId, 0]])
  const heap: { d: number; id: string }[] = [{ d: 0, id: fromId }]
  while (heap.length) {
    let best = 0
    for (let i = 1; i < heap.length; i++) {
      const item = heap[i]
      const top = heap[best]
      if (item && top && item.d < top.d) best = i
    }
    const current = heap.splice(best, 1)[0]
    if (!current || current.d !== dist.get(current.id)) continue
    if (current.id === toId) return current.d
    for (const next of adj.get(current.id) ?? []) {
      const nd = current.d + next.meters
      if (nd < (dist.get(next.to) ?? Infinity)) {
        dist.set(next.to, nd)
        heap.push({ d: nd, id: next.to })
      }
    }
  }
  return null
}

export function shortestMeters(fromId: string, toId: string): number | null {
  if (!stationById.get(fromId)?.fareScope || !stationById.get(toId)?.fareScope) return null
  return shortestMetersIn(fareAdj, fromId, toId)
}

type SearchState = {
  transfers: number
  stops: number
  station: string
  linesKey: string
  lines: string[] | null
  prev: SearchState | null
  via: NetEdge | null
}

export function findRideIn(adj: Map<string, RideLink[]>, fromId: string, toId: string): RidePath | null {
  if (fromId === toId) return null
  const start: SearchState = {
    transfers: 0,
    stops: 0,
    station: fromId,
    linesKey: "",
    lines: null,
    prev: null,
    via: null,
  }
  const heap: SearchState[] = [start]
  const bestKnown = new Map<string, { transfers: number; stops: number }>()
  const seen = new Set<string>()

  while (heap.length) {
    let bi = 0
    for (let i = 1; i < heap.length; i++) {
      const item = heap[i]
      const top = heap[bi]
      if (item && top && prefer(item, top)) bi = i
    }
    const current = heap.splice(bi, 1)[0]
    if (!current) break
    const key = `${current.station}|${current.linesKey}`
    if (seen.has(key)) continue
    seen.add(key)
    if (current.station === toId && current.prev) return materialize(current)
    for (const step of adj.get(current.station) ?? []) {
      const edgeLines = step.edge.lines
      const stay = current.lines == null || current.lines.some((line) => edgeLines.includes(line))
      const next: SearchState = {
        transfers: current.transfers + (stay ? 0 : 1),
        stops: current.stops + 1,
        station: step.to,
        linesKey: [...edgeLines].sort().join("+"),
        lines: edgeLines,
        prev: current,
        via: step.edge,
      }
      const nextKey = `${next.station}|${next.linesKey}`
      const known = bestKnown.get(nextKey)
      if (known && !prefer(next, known)) continue
      bestKnown.set(nextKey, next)
      heap.push(next)
    }
  }
  return null
}

function prefer(a: { transfers: number; stops: number }, b: { transfers: number; stops: number }): boolean {
  return a.transfers < b.transfers || (a.transfers === b.transfers && a.stops < b.stops)
}

function materialize(end: SearchState): RidePath {
  const chain: SearchState[] = []
  let cursor: SearchState | null = end
  while (cursor) {
    chain.push(cursor)
    cursor = cursor.prev
  }
  chain.reverse()
  const stations = chain.map((item) => item.station)
  const legs: RideLeg[] = []
  let rideMeters = 0
  let transfers = 0
  let riding: string[] | null = null
  for (let i = 1; i < chain.length; i++) {
    const via = chain[i]?.via
    const from = stations[i - 1]
    const to = stations[i]
    if (!via || !from || !to) continue
    const stay = riding == null || riding.some((line) => via.lines.includes(line))
    if (!stay) transfers += 1
    riding = via.lines
    rideMeters += via.meters
    const prev = legs[legs.length - 1]
    if (prev && prev.line === via.line && prev.to === from) {
      prev.to = to
      prev.meters += via.meters
    } else {
      legs.push({
        line: via.line,
        lineLabel: lineName(via.line),
        from,
        to,
        meters: via.meters,
      })
    }
  }
  return {
    stations,
    legs,
    transfers,
    stops: Math.max(0, stations.length - 1),
    rideMeters,
  }
}

export function findRide(fromId: string, toId: string): RidePath | null {
  if (!stationById.get(fromId)?.fareScope || !stationById.get(toId)?.fareScope) return null
  return findRideIn(rideAdj, fromId, toId)
}

export function quoteFare(fromId: string, toId: string): FareQuote | null {
  const meters = shortestMeters(fromId, toId)
  if (meters == null) return null
  return fareFromMeters(meters)
}
