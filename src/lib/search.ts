import { pinyin } from "pinyin-pro"
import { stations, type Station } from "./network.ts"

const index = stations.map((station) => ({
  station,
  hay: [
    station.name,
    station.shortName,
    pinyin(station.shortName, { toneType: "none", separator: "" }),
    pinyin(station.shortName, { pattern: "first", toneType: "none", separator: "" }),
  ]
    .join(" ")
    .toLowerCase(),
}))

export function searchStations(query: string, limit = 8): Station[] {
  const text = query.trim().toLowerCase().replace(/\s+/g, "")
  if (!text) return []
  const hits: Station[] = []
  for (const item of index) {
    if (item.hay.includes(text)) hits.push(item.station)
    if (hits.length >= limit) break
  }
  return hits
}
