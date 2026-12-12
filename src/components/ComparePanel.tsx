import { BarChart3, Lightbulb } from "lucide-react"
import { useState } from "react"
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { Evaluation, PlanResult } from "../lib/compare.ts"
import { breakfastsFrom, presetBest } from "../lib/compare.ts"
import { formatYuanFromFen, todayIso } from "../lib/dates.ts"
import { inclusiveDays } from "../lib/schedule.ts"
import { usePlanner } from "../store/planner.ts"
import { Badge, Card, Input, Toggle } from "./ui.tsx"

const RISK: Record<string, string> = { none: "无", low: "低", medium: "中", high: "高" }

export function ComparePanel({ evaluation }: { evaluation: Evaluation }) {
  const rangeKind = usePlanner((state) => state.rangeKind)
  const customStart = usePlanner((state) => state.customStart)
  const customEnd = usePlanner((state) => state.customEnd)
  const setRangeKind = usePlanner((state) => state.setRangeKind)
  const setCustomRange = usePlanner((state) => state.setCustomRange)
  const qualifies = usePlanner((state) => state.qualifies)
  const setQualifies = usePlanner((state) => state.setQualifies)
  const priorSpendYuan = usePlanner((state) => state.priorSpendYuan)
  const setPriorSpend = usePlanner((state) => state.setPriorSpend)
  const trips = usePlanner((state) => state.trips)
  const [openId, setOpenId] = useState<string | null>(null)
  const today = todayIso()
  const presets = presetBest(trips, today, { qualifies, priorYuan: priorSpendYuan })
  const best = evaluation.plans.find((plan) => plan.id === evaluation.bestId)
  const days = Math.max(1, inclusiveDays(evaluation.start, evaluation.end))
  const chart = evaluation.plans
    .filter((plan) => plan.status === "priced")
    .map((plan) => ({
      name: plan.shortName,
      yuan: Math.round(plan.totalFen) / 100,
      best: plan.id === evaluation.bestId,
    }))

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-lg font-semibold">
            <BarChart3 className="h-5 w-5 text-blue-600" />
            票价方案对比
          </div>
          <p className="mt-1 text-sm text-slate-500">按实际支出排序。购入、使用和没用完的次数分开看。</p>
        </div>
        <Badge className="bg-emerald-50 text-emerald-700">推荐方案</Badge>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {(["7", "30", "90"] as const).map((kind) => (
          <button
            key={kind}
            className={`press-spring rounded-full px-3 py-1.5 text-sm ${rangeKind === kind ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}
            onClick={() => setRangeKind(kind)}
          >
            未来{kind}天
          </button>
        ))}
        <button
          className={`press-spring rounded-full px-3 py-1.5 text-sm ${rangeKind === "custom" ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}
          onClick={() => setRangeKind("custom")}
        >
          自定义
        </button>
      </div>
      {rangeKind === "custom" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Input type="date" value={customStart} onChange={(event) => setCustomRange(event.target.value, customEnd)} />
          <Input type="date" value={customEnd} onChange={(event) => setCustomRange(customStart, event.target.value)} />
        </div>
      )}
      <p className="mt-2 text-xs text-slate-400">{evaluation.start} 至 {evaluation.end}，含首尾两天</p>

      <div className="mt-3 space-y-3 rounded-2xl bg-slate-50 p-3">
        <Toggle label="使用交通卡或乘车码（可享满额优惠）" checked={qualifies} onCheckedChange={setQualifies} />
        <label className="block text-sm text-slate-600">
          区间开始当月、这些行程之外已累计的票款（元）
          <Input
            className="mt-1"
            type="number"
            min={0}
            step={1}
            value={priorSpendYuan}
            onChange={(event) => setPriorSpend(Math.max(0, Number(event.target.value) || 0))}
          />
        </label>
      </div>

      {evaluation.rideCount === 0 ? (
        <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
          这个区间里还没有要坐的车。加上行程后，这里会比较单程、满额优惠、计次票和日票。
        </div>
      ) : (
        <>
          {evaluation.weekendSpree && (
            <div className="mb-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="text-[15px] font-semibold text-amber-900">横辣屋里向，老适意个</p>
              <p className="mt-1 text-xs leading-5 text-amber-700">
                一天花 ¥{formatYuanFromFen(Math.round(evaluation.weekendSpree.fareYuan * 100))}？！推荐 Citywalk 或者躺家里，美美省出{" "}
                {breakfastsFrom(evaluation.weekendSpree.fareYuan)} 顿早饭钱
              </p>
            </div>
          )}
          {best && <PlanRow plan={best} highlight open={openId === best.id} onToggle={() => setOpenId(openId === best.id ? null : best.id)} />}
          <div className="mt-2 space-y-2">
            {evaluation.plans.filter((plan) => plan.id !== best?.id).map((plan) => (
              <PlanRow key={plan.id} plan={plan} open={openId === plan.id} onToggle={() => setOpenId(openId === plan.id ? null : plan.id)} />
            ))}
          </div>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} layout="vertical" margin={{ left: 16, right: 12, top: 8, bottom: 0 }}>
                <XAxis type="number" tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={88} tick={{ fontSize: 12 }} />
                <Tooltip formatter={(value) => [`¥ ${value}`, "实际支出"]} />
                <Bar dataKey="yuan" radius={6}>
                  {chart.map((row) => (
                    <Cell key={row.name} fill={row.best ? "#2563eb" : "#cbd5e1"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {best && (
            <div className="mt-2 grid grid-cols-3 gap-2 text-center text-sm">
              <Stat label="日均" value={`¥ ${formatYuanFromFen(Math.round(best.totalFen / days))}`} />
              <Stat label="周均" value={`¥ ${formatYuanFromFen(Math.round((best.totalFen * 7) / days))}`} />
              <Stat label="月均" value={`¥ ${formatYuanFromFen(Math.round((best.totalFen * 30) / days))}`} />
            </div>
          )}
        </>
      )}

      <div className="mt-4 rounded-2xl bg-blue-50 px-3 py-3 text-sm text-slate-700">
        <div className="mb-1 flex items-center gap-1 font-medium text-blue-800">
          <Lightbulb className="h-4 w-4" /> 各区间里更省的方案
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-slate-600">
          {presets.map((item) => (
            <span key={item.label}>{item.label}：{item.bestName} ¥ {formatYuanFromFen(item.totalFen)}</span>
          ))}
        </div>
      </div>
    </Card>
  )
}

function PlanRow({
  plan,
  highlight = false,
  open,
  onToggle,
}: {
  plan: PlanResult
  highlight?: boolean
  open: boolean
  onToggle: () => void
}) {
  if (plan.status === "unavailable") {
    return (
      <button onClick={onToggle} className="w-full rounded-2xl bg-slate-50 px-3 py-3 text-left">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-medium text-slate-700">{plan.name}</div>
            <div className="text-xs text-slate-500">{plan.unavailableLabel}</div>
          </div>
          <Badge>{plan.unavailableLabel}</Badge>
        </div>
        {open && <p className="mt-2 text-xs leading-5 text-slate-500">{plan.restrictions}</p>}
      </button>
    )
  }
  const isDay = plan.id.startsWith("day-")
  const isPack = plan.id.startsWith("count-")
  return (
    <button
      onClick={onToggle}
      className={`w-full rounded-2xl px-3 py-3 text-left ${highlight ? "bg-blue-50 ring-1 ring-blue-200" : "bg-white ring-1 ring-slate-100"}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 font-medium text-slate-900">
            {plan.name}
            {plan.verdict === "skip" && (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-normal text-amber-700">不划算</span>
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {isDay || isPack ? (
              <>
                {plan.verdict === "skip" ? "最省买法 " : "购入 "}
                {plan.units} {isDay ? "张" : "份"} ¥ {formatYuanFromFen(plan.purchaseFen)} · 额外单程 ¥{" "}
                {formatYuanFromFen(plan.extraFen)} · 覆盖 {plan.ridesCovered}/{plan.ridesTotal} 次
                {isPack ? ` · 浪费风险${RISK[plan.wasteRisk]}` : ""}
              </>
            ) : (
              <>额外单程 ¥ {formatYuanFromFen(plan.extraFen)}</>
            )}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xl font-semibold text-slate-900">¥ {formatYuanFromFen(plan.totalFen)}</div>
          <div className={`whitespace-nowrap text-xs ${plan.savingFen > 0 ? "text-emerald-600" : "text-slate-400"}`}>
            {plan.savingFen > 0 ? `比单程省 ¥ ${formatYuanFromFen(plan.savingFen)}` : plan.savingFen < 0 ? `比单程多 ¥ ${formatYuanFromFen(-plan.savingFen)}` : "基准"}
          </div>
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-1 border-t border-slate-200/70 pt-3 text-xs leading-5 text-slate-600">
          <p>有效期：{plan.validity}</p>
          <p>{plan.restrictions}</p>
          {plan.unusedValueFen != null && plan.unusedRides ? <p>按售价分摊的未使用额度 ¥ {formatYuanFromFen(plan.unusedValueFen)}，不能兑现。</p> : null}
          {plan.basis.map((line) => <p key={line}>{line}</p>)}
        </div>
      )}
    </button>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 py-2">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  )
}
