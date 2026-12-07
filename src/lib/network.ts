import raw from "../data/network.json" with { type: "json" }

export type LineInfo = {
  id: string
  name: string
  color: string
  fareScope: boolean
}

export type Station = {
  id: string
  name: string
  shortName: string
  lines: string[]
  fareScope: boolean
  kunshan: boolean
  split: boolean
  lat: number | null
  lng: number | null
  coordSource: string | null
}

export type NetEdge = {
  from: string
  to: string
  line: string
  lines: string[]
  meters: number
  sharedTrack: boolean
  meterVariants?: number[]
}

type NetworkFile = {
  meta: {
    notes: string[]
    distanceBasis: string
    distanceIsOfficialFareMileage: boolean
    fareDistanceRule: string
    coordinateSource: string
  }
  lines: LineInfo[]
  stations: Station[]
  edges: NetEdge[]
}

const data = raw as NetworkFile

export const networkMeta = data.meta
export const lines: LineInfo[] = data.lines
export const stations: Station[] = data.stations
export const edges: NetEdge[] = data.edges

export const lineById = new Map(lines.map((line) => [line.id, line]))
export const stationById = new Map(stations.map((station) => [station.id, station]))

export function stationName(id: string): string {
  return stationById.get(id)?.name ?? id
}

export function lineName(id: string): string {
  if (id === "3/4") return "3/4号线共线"
  return lineById.get(id)?.name ?? id
}

export function lineColor(id: string): string {
  if (id === "3/4") return "#5F259F"
  return lineById.get(id)?.color ?? "#64748b"
}
