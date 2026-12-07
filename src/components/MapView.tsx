import { LocateFixed, Minus, Plus, Search, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { AttributionControl, CircleMarker, MapContainer, Polyline, TileLayer, useMap } from "react-leaflet"
import type { BasemapId } from "../lib/geo.ts"
import { projectForBasemap } from "../lib/geo.ts"
import { edges, lineColor, stationById, stationName, stations } from "../lib/network.ts"
import { findRide, quoteFare } from "../lib/route.ts"
import { kmLabel } from "../lib/fare.ts"
import { searchStations } from "../lib/search.ts"
import { COMPACT_QUERY, useMediaQuery } from "../lib/useMediaQuery.ts"
import { usePlanner } from "../store/planner.ts"
import { Button } from "./ui.tsx"

const SHANGHAI = { lng: 121.4737, lat: 31.2304 }

const tiandituKey = import.meta.env.VITE_TIANDITU_TK

function point(id: string, basemap: BasemapId): [number, number] | null {
  const station = stationById.get(id)
  if (station?.lat == null || station.lng == null) return null
  const projected = projectForBasemap(station.lng, station.lat, basemap)
  return [projected.lat, projected.lng]
}

function MapActions({ onReady }: { onReady: (map: ReturnType<typeof useMap>) => void }) {
  const map = useMap()
  useEffect(() => {
    onReady(map)
  }, [map, onReady])
  return null
}

export function MapView() {
  const basemap = usePlanner((state) => state.basemap)
  const setBasemap = usePlanner((state) => state.setBasemap)
  const showLines = usePlanner((state) => state.showLines)
  const showStations = usePlanner((state) => state.showStations)
  const setShowLines = usePlanner((state) => state.setShowLines)
  const setShowStations = usePlanner((state) => state.setShowStations)
  const originId = usePlanner((state) => state.originId)
  const destId = usePlanner((state) => state.destId)
  const pickStation = usePlanner((state) => state.pickStation)
  const clearSelection = usePlanner((state) => state.clearSelection)
  const requestCompose = usePlanner((state) => state.requestCompose)
  const [map, setMap] = useState<ReturnType<typeof useMap> | null>(null)
  const [query, setQuery] = useState("")
  const [tileTrouble, setTileTrouble] = useState(false)
  const [zoom, setZoom] = useState(11)
  const compact = useMediaQuery(COMPACT_QUERY)

  // Stored plans may still hold a basemap id that no longer exists; fall back to AMap.
  const preferred: BasemapId = basemap === "tianditu" ? "tianditu" : "amap"
  const activeBasemap: BasemapId = preferred === "tianditu" && !tiandituKey ? "amap" : preferred
  const center = projectForBasemap(SHANGHAI.lng, SHANGHAI.lat, activeBasemap)
  const results = searchStations(query, 8)
  const quote = originId && destId ? quoteFare(originId, destId) : null
  const ride = originId && destId ? findRide(originId, destId) : null

  const routePositions = useMemo(() => {
    if (!ride) return []
    return ride.stations.map((id) => point(id, activeBasemap)).filter((item): item is [number, number] => item != null)
  }, [ride, activeBasemap])

  useEffect(() => {
    if (!map || routePositions.length < 2) return
    map.fitBounds(routePositions, { padding: [48, 48], maxZoom: 14 })
  }, [map, routePositions])

  // 站点圆点随缩放变化：全市视野时不糊成一坨，放大后仍可点。
  useEffect(() => {
    if (!map) return
    const update = () => setZoom(map.getZoom())
    update()
    map.on("zoomend", update)
    return () => {
      map.off("zoomend", update)
    }
  }, [map])

  const dotBase = zoom >= 10 ? (zoom >= 15 ? 5 : zoom >= 13 ? 4 : zoom >= 12 ? 3 : 2.2) : 2.2
  // 线宽同样跟缩放走：全市视野下细一点，才不会连成一片。
  const lineWeight = (shared: boolean) => {
    const base = zoom >= 16 ? 6 : zoom >= 14 ? 4.5 : zoom >= 12 ? 3 : 2.2
    return shared ? base + 1 : base
  }
  const routeWeight = () => (zoom >= 14 ? 7 : zoom >= 12 ? 5.5 : 4)
  const dotRadius = (selected: boolean, onRoute: boolean, fareScope: boolean) => {
    const scale = compact ? 0.9 : 1
    if (selected) return Math.round((dotBase + (zoom >= 13 ? 3 : 2)) * scale * 10) / 10
    if (!fareScope) return Math.round(dotBase * 0.7 * scale * 10) / 10
    if (onRoute) return Math.round((dotBase + 1) * scale * 10) / 10
    return Math.round(dotBase * scale * 10) / 10
  }

  const resetView = () => map?.setView([center.lat, center.lng], 11)

  return (
    <div className="relative h-full w-full">
      <MapContainer
        key={activeBasemap}
        center={[center.lat, center.lng]}
        zoom={11}
        zoomControl={false}
        attributionControl={false}
        className="h-full w-full bg-[#e7eef3]"
      >
        <AttributionControl position="bottomleft" />
        <MapActions onReady={setMap} />
        {activeBasemap === "amap" && (
          <TileLayer
            url="https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}"
            subdomains={["1", "2", "3", "4"]}
            maxZoom={18}
            attribution="© 高德 · 个人非商业使用"
            eventHandlers={{ tileerror: () => setTileTrouble(true) }}
          />
        )}
        {activeBasemap === "tianditu" && tiandituKey && (
          <>
            <TileLayer
              url={`https://t{s}.tianditu.gov.cn/vec_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=vec&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${tiandituKey}`}
              subdomains={["0", "1", "2", "3", "4", "5", "6", "7"]}
              maxZoom={18}
              attribution="© 天地图"
            />
            <TileLayer
              url={`https://t{s}.tianditu.gov.cn/cva_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=cva&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILECOL={x}&TILEROW={y}&TILEMATRIX={z}&tk=${tiandituKey}`}
              subdomains={["0", "1", "2", "3", "4", "5", "6", "7"]}
              maxZoom={18}
            />
          </>
        )}
        {showLines &&
          edges.map((edge) => {
            const from = point(edge.from, activeBasemap)
            const to = point(edge.to, activeBasemap)
            if (!from || !to) return null
            return (
              <Polyline
                key={`${edge.line}-${edge.from}-${edge.to}`}
                positions={[from, to]}
                pathOptions={{ color: lineColor(edge.lines[0] ?? edge.line), weight: lineWeight(edge.sharedTrack), opacity: 0.9 }}
              />
            )
          })}
        {routePositions.length > 1 && (
          <Polyline positions={routePositions} pathOptions={{ color: "#2563eb", weight: routeWeight(), opacity: 0.95 }} />
        )}
        {showStations &&
          stations.map((station) => {
            const at = point(station.id, activeBasemap)
            if (!at) return null
            const selected = station.id === originId || station.id === destId
            const onRoute = ride?.stations.includes(station.id)
            return (
              <CircleMarker
                key={station.id}
                center={at}
                radius={dotRadius(selected, !!onRoute, station.fareScope)}
                pathOptions={{
                  color: selected ? "#2563eb" : "#ffffff",
                  weight: selected ? 1.5 : zoom >= 15 ? 1.2 : 0.8,
                  fillColor: selected ? "#2563eb" : station.fareScope ? lineColor(station.lines[0] ?? "") : "#94a3b8",
                  fillOpacity: 1,
                }}
                eventHandlers={{ click: () => pickStation(station.id) }}
              />
            )
          })}
      </MapContainer>

      <div className="pointer-events-none absolute inset-0 z-[500]">
        <div className="pointer-events-auto absolute left-3 right-16 top-3 md:left-4 md:right-auto md:w-80">
          <div className="flex items-center gap-2 rounded-full bg-white px-3 shadow-lg">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索地铁站…"
              className="h-11 w-full bg-transparent text-sm outline-none"
            />
          </div>
          {results.length > 0 && (
            <ul className="mt-2 overflow-hidden rounded-2xl bg-white shadow-lg">
              {results.map((station) => (
                <li key={station.id}>
                  <button
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                    onClick={() => {
                      pickStation(station.id)
                      setQuery("")
                      const at = point(station.id, activeBasemap)
                      if (at) map?.setView(at, 14)
                    }}
                  >
                    <span>{station.name}</span>
                    <span className="text-xs text-slate-400">{station.fareScope ? "可估价" : "普通票价不适用"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="pointer-events-auto absolute right-3 top-3 flex flex-col gap-2">
          <button className="press-spring grid h-10 w-10 place-items-center rounded-xl bg-white shadow-lg" onClick={() => map?.zoomIn()} aria-label="放大">
            <Plus className="h-4 w-4" />
          </button>
          <button className="press-spring grid h-10 w-10 place-items-center rounded-xl bg-white shadow-lg" onClick={() => map?.zoomOut()} aria-label="缩小">
            <Minus className="h-4 w-4" />
          </button>
          <button className="press-spring grid h-10 w-10 place-items-center rounded-xl bg-white shadow-lg" onClick={resetView} aria-label="回到上海">
            <LocateFixed className="h-4 w-4" />
          </button>
        </div>

        <div className={`pointer-events-auto absolute left-3 flex max-w-[70%] flex-wrap gap-2 ${compact ? "top-16" : "bottom-10"}`}>
          <LayerButton active={showLines} onClick={() => setShowLines(!showLines)}>
            地铁线路
          </LayerButton>
          <LayerButton active={showStations} onClick={() => setShowStations(!showStations)}>
            地铁站点
          </LayerButton>
          <LayerButton active={activeBasemap === "amap"} onClick={() => { setTileTrouble(false); setBasemap("amap") }}>
            高德
          </LayerButton>
          {tiandituKey && (
            <LayerButton active={activeBasemap === "tianditu"} onClick={() => { setTileTrouble(false); setBasemap("tianditu") }}>
              天地图
            </LayerButton>
          )}
        </div>

        {(originId || destId) && (
          <div
            className={`pointer-events-auto absolute rounded-2xl bg-white/95 p-3 shadow-lg ${
              compact ? "bottom-8 left-3 right-3" : "bottom-4 right-4 w-96"
            }`}
          >
            {compact && originId && destId && quote && ride ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium text-slate-900">
                    {stationName(originId)} → {stationName(destId)}
                  </span>
                  <span className="shrink-0 text-lg font-semibold text-slate-900">¥ {quote.yuan}</span>
                  <button
                    aria-label="关闭"
                    onClick={clearSelection}
                    className="press-spring -mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-1 truncate text-xs text-slate-500">
                  {ride.legs.map((leg) => leg.lineLabel).join(" → ")} · 换乘 {ride.transfers} 次 · {ride.stops} 站 · 计费{" "}
                  {kmLabel(quote.meters)} 公里
                </div>
                <Button className="mt-2 w-full" size="sm" onClick={() => requestCompose(originId, destId)}>
                  添加到规律出行
                </Button>
                <p className="mt-1.5 text-[10px] leading-4 text-slate-400">票价按最短里程估算，不按蓝线；以闸机为准。</p>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-sm font-medium text-slate-900">
                    {originId ? stationName(originId) : "选择起点"}
                    <span className="px-1 text-slate-400">→</span>
                    {destId ? stationName(destId) : "再点一个站"}
                  </div>
                  <button
                    aria-label="关闭"
                    onClick={clearSelection}
                    className="press-spring -mr-1 -mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {originId && destId && quote && ride && (
                  <div className="mt-2 space-y-1 text-sm text-slate-600">
                    <div>
                      推荐乘车：{ride.legs.map((leg) => leg.lineLabel).join(" → ")} · 换乘 {ride.transfers} 次 · {ride.stops} 站
                    </div>
                    <div>
                      计费里程 {kmLabel(quote.meters)} 公里（最短路径，{quote.bracket}）·{" "}
                      <span className="whitespace-nowrap">估算票价 <span className="font-semibold text-slate-900">¥ {quote.yuan}</span></span>
                    </div>
                    {quote.meters !== ride.rideMeters && (
                      <div className="text-xs text-slate-500">推荐路径约 {kmLabel(ride.rideMeters)} 公里，票价不按这条路径计算。</div>
                    )}
                    <div className="text-xs text-slate-400">票价是估算，以闸机和官方票价查询为准。路径按少换乘、再少停站，没有实时时刻。</div>
                    <Button className="mt-2" size="sm" onClick={() => requestCompose(originId, destId)}>
                      添加到规律出行
                    </Button>
                  </div>
                )}
                {originId && destId && !quote && (
                  <p className="mt-2 text-sm text-slate-500">这两站不在普通票价范围内，或中间没有可达的普通线路。磁浮和市域机场线需要单独购票。</p>
                )}
              </>
            )}
          </div>
        )}

        {tileTrouble && (
          <div className={`pointer-events-auto absolute left-3 max-w-sm rounded-xl bg-white px-3 py-2 text-xs text-slate-600 shadow ${compact ? "top-28" : "top-16"}`}>
            底图没有加载出来。高德栅格从境内服务器取图，请检查网络后重试，或稍后再打开。
          </div>
        )}
      </div>
    </div>
  )
}

function LayerButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      onClick={onClick}
      className={`press-spring rounded-full px-3 py-1.5 text-xs shadow ${active ? "bg-blue-600 text-white" : "bg-white text-slate-600"}`}
    >
      {children}
    </button>
  )
}
