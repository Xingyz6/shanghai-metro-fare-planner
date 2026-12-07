import { Info } from "lucide-react"
import { useMemo, useState } from "react"
import { ComparePanel } from "./components/ComparePanel.tsx"
import { MapView } from "./components/MapView.tsx"
import { TripPanel } from "./components/TripPanel.tsx"
import { Modal } from "./components/ui.tsx"
import { evaluateTrips } from "./lib/compare.ts"
import { todayIso } from "./lib/dates.ts"
import { activeRange, usePlanner } from "./store/planner.ts"

/** 票券外形的红色徽标：两侧半圆缺口 + 白色 M。与 public/favicon.svg 同形。 */
function BrandMark() {
  return (
    <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" aria-hidden="true">
      <defs>
        <mask id="brand-ticket">
          <rect width="36" height="36" fill="#fff" />
          <circle cx="0" cy="18" r="4.2" fill="#000" />
          <circle cx="36" cy="18" r="4.2" fill="#000" />
        </mask>
      </defs>
      <rect width="36" height="36" rx="9" fill="#e10600" mask="url(#brand-ticket)" />
      <path
        d="M11 25.2 L14 11.5 L18 20.5 L22 11.5 L25 25.2"
        fill="none"
        stroke="#fff"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function App() {
  const trips = usePlanner((state) => state.trips)
  const rangeKind = usePlanner((state) => state.rangeKind)
  const customStart = usePlanner((state) => state.customStart)
  const customEnd = usePlanner((state) => state.customEnd)
  const qualifies = usePlanner((state) => state.qualifies)
  const priorSpendYuan = usePlanner((state) => state.priorSpendYuan)
  const [about, setAbout] = useState(false)
  const [help, setHelp] = useState(false)
  const today = todayIso()
  const range = activeRange(rangeKind, customStart, customEnd, today)
  const evaluation = useMemo(
    () => evaluateTrips(trips, range.start, range.end, { qualifies, priorYuan: priorSpendYuan }),
    [trips, range.start, range.end, qualifies, priorSpendYuan],
  )

  return (
    <div className="min-h-screen bg-[#f3f5f8] text-slate-900">
      <header className="sticky top-0 z-[600] border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-6 px-4">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <div className="leading-tight">
              <div className="whitespace-nowrap font-semibold">让上海地铁更实惠</div>
              <div className="text-xs text-slate-400">Shanghai Metro Fare Planner</div>
            </div>
          </div>
          <nav className="hidden items-center gap-5 text-sm md:flex">
            <span className="font-medium text-blue-600">出行规划</span>
            <button className="text-slate-600" onClick={() => setAbout(true)}>关于我们</button>
          </nav>
          <button className="ml-auto flex items-center gap-1 text-sm text-slate-500" onClick={() => setHelp(true)}>
            <Info className="h-4 w-4" /> 使用说明
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-3 py-3 md:px-5">
        <section className="isolate h-[48vh] min-h-[320px] overflow-hidden rounded-3xl bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)] md:h-[58vh]">
          <MapView />
        </section>
        <section className="mt-4 grid items-start gap-4 lg:grid-cols-2">
          <TripPanel evaluation={evaluation} />
          <ComparePanel evaluation={evaluation} />
        </section>
      </main>

      <footer className="mx-auto max-w-[1440px] px-4 pb-8 pt-1 text-center text-xs text-slate-400">
        开发者：Xawn
      </footer>

      <Modal open={about} onOpenChange={setAbout} title="关于这个计算器">
        <div className="space-y-3 text-sm leading-6 text-slate-600">
          <p>它只回答一件事：按你反复要坐的那些程，单程、满额优惠、计次票和日票，哪一种实际花得少。</p>
          <p>票价按两站之间的最短里程估算，不看地图上画出来的那条推荐路径。里程来自公开的站间距，不是申通公布的计费里程表，所以结果是估算。</p>
          <p>2026 和 2027 年的放假调休来自国务院办公厅通知。更晚的年份如果还没公布，页面会直接写明。</p>
          <p>示意稿里的「10 次 ¥180」和「30 日定期票 ¥210」没有对应的在售产品，比较表里标成不存在，不参与报价。</p>
          <p className="text-slate-400">开发者：Xawn</p>
        </div>
      </Modal>
      <Modal open={help} onOpenChange={setHelp} title="使用说明">
        <div className="space-y-3 text-sm leading-6 text-slate-600">
          <p>在地图上点两个站，或用搜索选站。第一下是起点，第二下是终点。票价立刻按最短里程估算，蓝线只是少换乘的乘车建议。</p>
          <p>把行程收进左边。工作日通勤会算上调休上班日，并跳过法定假日，除非你打开「节假日也乘车」。计划保存在这台浏览器里，刷新还在。</p>
          <p>右边按未来 7 / 30 / 90 天或自定义区间比较。计次票按时间顺序扣次，日票按自然日近似 24 小时和 72 小时。实际支出 = 买票的钱 + 没被票覆盖的单程。</p>
          <p>默认底图是高德无密钥栅格，适合个人非商业使用，不作为商业部署的授权底图。</p>
        </div>
      </Modal>
    </div>
  )
}
