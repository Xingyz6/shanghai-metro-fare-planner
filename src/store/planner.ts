import { create } from "zustand"
import { persist } from "zustand/middleware"
import { addDays, todayIso } from "../lib/dates.ts"
import type { BasemapId } from "../lib/geo.ts"
import type { RepeatRule } from "../lib/schedule.ts"

export type Trip = {
  id: string
  fromId: string
  toId: string
  direction: "oneway" | "round"
  repeat: RepeatRule
  rideOnHolidays: boolean
  note: string
  paused: boolean
}

export type RangeKind = "7" | "30" | "90" | "custom"

type PlannerState = {
  trips: Trip[]
  rangeKind: RangeKind
  customStart: string
  customEnd: string
  qualifies: boolean
  priorSpendYuan: number
  basemap: BasemapId
  showLines: boolean
  showStations: boolean
  originId: string | null
  destId: string | null
  compose: { fromId: string; toId: string } | null
  addTrip: (trip: Omit<Trip, "id">) => void
  updateTrip: (id: string, patch: Partial<Omit<Trip, "id">>) => void
  removeTrip: (id: string) => void
  duplicateTrip: (id: string) => void
  clearTrips: () => void
  replaceTrips: (trips: Trip[]) => void
  setRangeKind: (kind: RangeKind) => void
  setCustomRange: (start: string, end: string) => void
  setQualifies: (value: boolean) => void
  setPriorSpend: (yuan: number) => void
  setBasemap: (basemap: BasemapId) => void
  setShowLines: (value: boolean) => void
  setShowStations: (value: boolean) => void
  pickStation: (id: string) => void
  showTrip: (fromId: string, toId: string) => void
  clearSelection: () => void
  requestCompose: (fromId: string, toId: string) => void
  clearCompose: () => void
}

const today = todayIso()

export const usePlanner = create<PlannerState>()(
  persist(
    (set) => ({
      trips: [],
      rangeKind: "30",
      customStart: today,
      customEnd: addDays(today, 29),
      qualifies: true,
      priorSpendYuan: 0,
      basemap: "amap",
      showLines: true,
      showStations: true,
      originId: null,
      destId: null,
      compose: null,
      addTrip: (trip) => set((state) => ({ trips: [...state.trips, { ...trip, id: crypto.randomUUID() }] })),
      updateTrip: (id, patch) =>
        set((state) => ({
          trips: state.trips.map((trip) => (trip.id === id ? { ...trip, ...patch } : trip)),
        })),
      removeTrip: (id) => set((state) => ({ trips: state.trips.filter((trip) => trip.id !== id) })),
      duplicateTrip: (id) =>
        set((state) => {
          const trip = state.trips.find((item) => item.id === id)
          if (!trip) return state
          return { trips: [...state.trips, { ...trip, id: crypto.randomUUID(), note: trip.note }] }
        }),
      clearTrips: () => set({ trips: [] }),
      replaceTrips: (trips) => set({ trips }),
      setRangeKind: (rangeKind) => set({ rangeKind }),
      setCustomRange: (customStart, customEnd) => set({ customStart, customEnd, rangeKind: "custom" }),
      setQualifies: (qualifies) => set({ qualifies }),
      setPriorSpend: (priorSpendYuan) => set({ priorSpendYuan }),
      setBasemap: (basemap) => set({ basemap }),
      setShowLines: (showLines) => set({ showLines }),
      setShowStations: (showStations) => set({ showStations }),
      pickStation: (id) =>
        set((state) => {
          if (!state.originId || (state.originId && state.destId)) return { originId: id, destId: null }
          if (id === state.originId) return state
          return { destId: id }
        }),
      showTrip: (originId, destId) => set({ originId, destId }),
      clearSelection: () => set({ originId: null, destId: null }),
      requestCompose: (fromId, toId) => set({ compose: { fromId, toId } }),
      clearCompose: () => set({ compose: null }),
    }),
    {
      name: "shmetro-fare-planner-v1",
      partialize: (state) => ({
        trips: state.trips,
        rangeKind: state.rangeKind,
        customStart: state.customStart,
        customEnd: state.customEnd,
        qualifies: state.qualifies,
        priorSpendYuan: state.priorSpendYuan,
        basemap: state.basemap,
        showLines: state.showLines,
        showStations: state.showStations,
      }),
    },
  ),
)

export function activeRange(kind: RangeKind, customStart: string, customEnd: string, now = todayIso()) {
  if (kind === "7") return { start: now, end: addDays(now, 6) }
  if (kind === "30") return { start: now, end: addDays(now, 29) }
  if (kind === "90") return { start: now, end: addDays(now, 89) }
  return { start: customStart, end: customEnd }
}
