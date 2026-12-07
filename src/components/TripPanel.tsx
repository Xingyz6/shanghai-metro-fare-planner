import { CalendarDays, Copy, MapPinned, Pause, Pencil, Plus, Trash2 } from "lucide-react"
import { useMemo, useState, type ReactNode } from "react"
import type { Evaluation } from "../lib/compare.ts"
import { formatYuanFromFen } from "../lib/dates.ts"
import { kmLabel as km } from "../lib/fare.ts"
import { stationName } from "../lib/network.ts"
import { searchStations } from "../lib/search.ts"
import { describeRule, type RepeatRule } from "../lib/schedule.ts"
import { usePlanner, type Trip } from "../store/planner.ts"
import { Badge, Button, Card, Input, Modal, Toggle } from "./ui.tsx"

type Draft = {
  id?: string
  fromId: string
  toId: string
  direction: "oneway" | "round"
  repeat: RepeatRule
  rideOnHolidays: boolean
  note: string
}

const WEEKDAYS = [
  [1, "一"],
  [2, "二"],
  [3, "三"],
  [4, "四"],
  [5, "五"],
  [6, "六"],
  [0, "日"],
] as const

function presetDraft(kind: "commute" | "class" | "weekend" | "custom", fromId = "", toId = ""): Draft {
  if (kind === "commute") {
    return { fromId, toId, direction: "round", repeat: { kind: "official_workday" }, rideOnHolidays: false, note: "" }
  }
  if (kind === "class") {
    return { fromId, toId, direction: "round", repeat: { kind: "weekly", weekdays: [1, 2, 3, 4, 5] }, rideOnHolidays: false, note: "" }
  }
  if (kind === "weekend") {
    return { fromId, toId, direction: "oneway", repeat: { kind: "weekends" }, rideOnHolidays: true, note: "" }
  }
  return { fromId, toId, direction: "oneway", repeat: { kind: "custom", weekdays: [1, 2, 3, 4, 5], includeMakeup: false }, rideOnHolidays: false, note: "" }
}

export function TripPanel({ evaluation }: { evaluation: Evaluation }) {
  const trips = usePlanner((state) => state.trips)
  const addTrip = usePlanner((state) => state.addTrip)
  const updateTrip = usePlanner((state) => state.updateTrip)
  const removeTrip = usePlanner((state) => state.removeTrip)
  const duplicateTrip = usePlanner((state) => state.duplicateTrip)
  const clearTrips = usePlanner((state) => state.clearTrips)
  const replaceTrips = usePlanner((state) => state.replaceTrips)
  const showTrip = usePlanner((state) => state.showTrip)
  const compose = usePlanner((state) => state.compose)
  const clearCompose = usePlanner((state) => state.clearCompose)
  const [manual, setManual] = useState<Draft | null>(null)
  const [error, setError] = useState("")
  const draft = manual ?? (compose ? presetDraft("commute", compose.fromId, compose.toId) : null)

  const closeDraft = () => {
    setManual(null)
    clearCompose()
  }
  const editDraft = (next: Draft) => setManual(next)

  const save = () => {
    if (!draft?.fromId || !draft.toId) {
      setError("请选择出发站和到达站。")
      return
    }
    if (draft.fromId === draft.toId) {
      setError("出发站和到达站需要是两个不同的站。")
      return
    }
    const payload = {
      fromId: draft.fromId,
      toId: draft.toId,
      direction: draft.direction,
      repeat: draft.repeat,
      rideOnHolidays: draft.rideOnHolidays,
      note: draft.note,
      paused: false,
    }
    if (draft.id) updateTrip(draft.id, payload)
    else addTrip(payload)
    closeDraft()
  }

  const exportJson = () => download("出行计划.json", JSON.stringify({ exportedAt: new Date().toISOString(), trips }, null, 2), "application/json")
  const exportCsv = () => {
    const header = ["出发", "到达", "方向", "重复", "节假日乘车", "暂停", "备注"]
    const rows = trips.map((trip) => [
      stationName(trip.fromId),
      stationName(trip.toId),
      trip.direction === "round" ? "往返" : "单程",
      describeRule(trip.repeat),
      trip.rideOnHolidays ? "是" : "否",
      trip.paused ? "是" : "否",
      trip.note,
    ])
    const planHeader = ["方案", "状态", "实际支出", "购入", "额外单程", "比单程省"]
    const planRows = evaluation.plans.map((plan) => [
      plan.name,
      plan.status === "priced" ? "可比较" : (plan.unavailableLabel ?? ""),
      plan.status === "priced" ? formatYuanFromFen(plan.totalFen) : "",
      plan.status === "priced" ? formatYuanFromFen(plan.purchaseFen) : "",
      plan.status === "priced" ? formatYuanFromFen(plan.extraFen) : "",
      plan.status === "priced" ? formatYuanFromFen(plan.savingFen) : "",
    ])
    const csv = [header, ...rows, [], planHeader, ...planRows].map((row) => row.map(csvCell).join(",")).join("\n")
    download("出行计划.csv", `\uFEFF${csv}`, "text/csv")
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-lg font-semibold">
            <CalendarDays className="h-5 w-5 text-blue-600" />
            规律出行需求
          </div>
          <p className="mt-1 text-sm text-slate-500">添加你的出行计划，系统将自动计算最优方案</p>
        </div>
        <Button size="sm" variant="quiet" className="shrink-0 whitespace-nowrap" onClick={() => { setError(""); editDraft(presetDraft("custom")) }}>
          <Plus className="h-4 w-4" /> 添加行程
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => { setError(""); editDraft(presetDraft("commute")) }}>工作日通勤</Button>
        <Button size="sm" variant="outline" onClick={() => { setError(""); editDraft(presetDraft("class")) }}>每周上课</Button>
        <Button size="sm" variant="outline" onClick={() => { setError(""); editDraft(presetDraft("weekend")) }}>周末出行</Button>
        <Button size="sm" variant="outline" onClick={() => { setError(""); editDraft(presetDraft("custom")) }}>自定义</Button>
      </div>

      <div className="mt-4 space-y-2">
        {trips.length === 0 && (
          <div className="rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
            还没有行程。在地图上点两个站，或从上面的快捷方式开始。
          </div>
        )}
        {trips.map((trip) => (
          <article key={trip.id} className={`rounded-2xl border px-3 py-3 ${trip.paused ? "border-slate-100 bg-slate-50 opacity-70" : "border-slate-100 bg-white"}`}>
            <div className="flex items-start justify-between gap-2 max-md:flex-col">
              <div className="min-w-0 max-md:w-full">
                <div className="flex flex-wrap items-baseline gap-x-2 font-medium text-slate-900">
                  <span className="whitespace-nowrap">{stationName(trip.fromId)} →</span>
                  <span className="whitespace-nowrap">{stationName(trip.toId)}</span>
                  <span className="text-sm font-normal text-slate-500">{trip.direction === "round" ? "往返" : "单程"}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Badge>{describeRule(trip.repeat)}</Badge>
                  <Badge>{trip.rideOnHolidays ? "节假日也坐" : "节假日不坐"}</Badge>
                  {trip.paused && <Badge>已暂停</Badge>}
                </div>
                {trip.note && <p className="mt-1 text-xs text-slate-500">{trip.note}</p>}
              </div>
              <div className="flex shrink-0 gap-1 max-md:mt-2 max-md:w-full max-md:justify-end">
                <IconButton label="在地图上显示" onClick={() => showTrip(trip.fromId, trip.toId)}><MapPinned className="h-4 w-4" /></IconButton>
                <IconButton label="编辑" onClick={() => { setError(""); editDraft(tripToDraft(trip)) }}><Pencil className="h-4 w-4" /></IconButton>
                <IconButton label="复制" onClick={() => duplicateTrip(trip.id)}><Copy className="h-4 w-4" /></IconButton>
                <IconButton label={trip.paused ? "恢复" : "暂停"} onClick={() => updateTrip(trip.id, { paused: !trip.paused })}><Pause className="h-4 w-4" /></IconButton>
                <IconButton label="删除" onClick={() => removeTrip(trip.id)}><Trash2 className="h-4 w-4" /></IconButton>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
        <p>
          已添加 {trips.filter((trip) => !trip.paused).length} 条行程，预计覆盖 {evaluation.dayCount} 天，{evaluation.rideCount} 乘次
          {evaluation.distanceKnown ? `，估算总里程 ${km(evaluation.distanceMeters)} 公里` : "，部分行程没有可靠里程"}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={exportJson}>导出 JSON</Button>
          <Button size="sm" variant="ghost" onClick={exportCsv}>导出 CSV</Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (trips.length === 0 || window.confirm("清空全部行程？此操作只影响这台浏览器里的计划。")) clearTrips()
            }}
          >
            清空
          </Button>
          <label className="inline-flex cursor-pointer items-center">
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (!file) return
                void file.text().then((text) => {
                  const parsed = JSON.parse(text) as { trips?: Trip[] }
                  if (Array.isArray(parsed.trips)) replaceTrips(parsed.trips)
                }).catch(() => window.alert("这个 JSON 读不出来。"))
                event.target.value = ""
              }}
            />
            <span className="rounded-full px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">导入 JSON</span>
          </label>
        </div>
      </div>
      {evaluation.warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs text-amber-700">
          {evaluation.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      )}

      <Modal open={draft != null} onOpenChange={(open) => !open && closeDraft()} title={draft?.id ? "编辑行程" : "添加行程"}>
        {draft && (
          <div className="space-y-3">
            <StationField label="出发" value={draft.fromId} onChange={(fromId) => editDraft({ ...draft, fromId })} />
            <StationField label="到达" value={draft.toId} onChange={(toId) => editDraft({ ...draft, toId })} />
            <div className="flex gap-2">
              <Button size="sm" variant={draft.direction === "oneway" ? "default" : "outline"} onClick={() => editDraft({ ...draft, direction: "oneway" })}>单程</Button>
              <Button size="sm" variant={draft.direction === "round" ? "default" : "outline"} onClick={() => editDraft({ ...draft, direction: "round" })}>往返</Button>
            </div>
            <label className="block text-sm text-slate-600">
              重复
              <select
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3"
                value={draft.repeat.kind}
                onChange={(event) => editDraft({ ...draft, repeat: ruleFromKind(event.target.value, draft.repeat) })}
              >
                <option value="daily">每天</option>
                <option value="weekdays">周一至周五</option>
                <option value="official_workday">法定工作日（含调休）</option>
                <option value="weekly">每周指定日期</option>
                <option value="weekends">周末</option>
                <option value="dates">指定日期</option>
                <option value="custom">自定义</option>
              </select>
            </label>
            {(draft.repeat.kind === "weekly" || draft.repeat.kind === "custom") && (
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map(([day, label]) => {
                  const selected = draft.repeat.kind === "weekly" || draft.repeat.kind === "custom" ? draft.repeat.weekdays.includes(day) : false
                  return (
                    <button
                      key={day}
                      className={`press-spring h-8 w-8 rounded-full text-sm ${selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}
                      onClick={() => editDraft({ ...draft, repeat: toggleWeekday(draft.repeat, day) })}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            )}
            {draft.repeat.kind === "custom" && (
              <Toggle
                label="把调休上班日也算进来"
                checked={draft.repeat.includeMakeup}
                onCheckedChange={(includeMakeup) =>
                  editDraft({ ...draft, repeat: { ...draft.repeat, kind: "custom", includeMakeup } as RepeatRule })
                }
              />
            )}
            {draft.repeat.kind === "dates" && (
              <DateList dates={draft.repeat.dates} onChange={(dates) => editDraft({ ...draft, repeat: { kind: "dates", dates } })} />
            )}
            {draft.repeat.kind !== "dates" && (
              <Toggle label="法定节假日也乘车" checked={draft.rideOnHolidays} onCheckedChange={(rideOnHolidays) => editDraft({ ...draft, rideOnHolidays })} />
            )}
            <Input placeholder="备注，可选" value={draft.note} onChange={(event) => editDraft({ ...draft, note: event.target.value })} />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="quiet" onClick={() => closeDraft()}>取消</Button>
              <Button onClick={save}>保存</Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  )
}

function StationField({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) {
  const [text, setText] = useState("")
  const [open, setOpen] = useState(false)
  const hits = useMemo(() => (text ? searchStations(text, 8).filter((station) => station.fareScope).slice(0, 6) : []), [text])
  const inputId = `station-${label}`
  return (
    <div className="block text-sm text-slate-600">
      <label htmlFor={inputId}>{label}</label>
      <input
        id={inputId}
        autoComplete="off"
        className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3"
        value={text || (value ? stationName(value) : "")}
        placeholder="搜索站名或拼音"
        onChange={(event) => {
          setText(event.target.value)
          setOpen(true)
          onChange("")
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
      />
      {open && text.length > 0 && (
        <div className="mt-1 overflow-hidden rounded-xl border border-slate-100 bg-white">
          {hits.length === 0 && <p className="px-3 py-1.5 text-xs text-slate-400">没有匹配的站</p>}
          {hits.map((station) => (
            <button
              key={station.id}
              className="press-spring block w-full px-3 py-1.5 text-left hover:bg-slate-50"
              onMouseDown={(event) => {
                event.preventDefault()
                onChange(station.id)
                setText("")
                setOpen(false)
              }}
              onClick={(event) => event.preventDefault()}
            >
              {station.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function DateList({ dates, onChange }: { dates: string[]; onChange: (dates: string[]) => void }) {
  const [value, setValue] = useState("")
  return (
    <div>
      <div className="flex gap-2">
        <Input type="date" value={value} onChange={(event) => setValue(event.target.value)} />
        <Button
          variant="quiet"
          onClick={() => {
            if (!value || dates.includes(value)) return
            onChange([...dates, value].sort())
            setValue("")
          }}
        >
          加入
        </Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {dates.map((date) => (
          <button key={date} className="press-spring rounded-full bg-slate-100 px-2 py-1 text-xs" onClick={() => onChange(dates.filter((item) => item !== date))}>
            {date} ×
          </button>
        ))}
      </div>
    </div>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button aria-label={label} title={label} className="press-spring grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-slate-100" onClick={onClick}>
      {children}
    </button>
  )
}

function tripToDraft(trip: Trip): Draft {
  return {
    id: trip.id,
    fromId: trip.fromId,
    toId: trip.toId,
    direction: trip.direction,
    repeat: trip.repeat,
    rideOnHolidays: trip.rideOnHolidays,
    note: trip.note,
  }
}

function ruleFromKind(kind: string, current: RepeatRule): RepeatRule {
  const weekdays = "weekdays" in current ? current.weekdays : [1, 2, 3, 4, 5]
  if (kind === "daily") return { kind: "daily" }
  if (kind === "weekdays") return { kind: "weekdays" }
  if (kind === "official_workday") return { kind: "official_workday" }
  if (kind === "weekends") return { kind: "weekends" }
  if (kind === "weekly") return { kind: "weekly", weekdays }
  if (kind === "dates") return { kind: "dates", dates: "dates" in current ? current.dates : [] }
  return { kind: "custom", weekdays, includeMakeup: false }
}

function toggleWeekday(rule: RepeatRule, day: number): RepeatRule {
  if (rule.kind !== "weekly" && rule.kind !== "custom") return rule
  const weekdays = rule.weekdays.includes(day) ? rule.weekdays.filter((item) => item !== day) : [...rule.weekdays, day].sort()
  return { ...rule, weekdays }
}

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`
}

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
