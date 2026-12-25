import { useEffect, useState, type PointerEvent } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

// 一圈是 07:00 到 22:00：最上面是 07:00，順時針走完一圈回到最上面是 22:00
const RING_START = 7 * 60
const RING_END = 22 * 60
const RING_MINUTES = RING_END - RING_START
/** 沒填結束時間的任務在環上畫多長，跟週曆的預設一樣是一小時 */
const DEFAULT_MINUTES = 60
/** 指針一格幾分鐘 */
const STEP = 5

const RADIUS = 40

export interface RingItem {
  key: string
  /** HH:mm；全天是 null */
  start: string | null
  end: string | null
  /** 顯示用的時間文字 */
  time: string
  title: string
  color: string
  done: boolean
}

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
const toLabel = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const toAngle = (m: number) => ((m - RING_START) / RING_MINUTES) * 360

/** 項目落在環上的那一段；全天、或整段都在 07:00–22:00 以外就是 null */
function ringSpan(item: RingItem) {
  if (!item.start) return null
  const start = toMinutes(item.start)
  let end = item.end ? toMinutes(item.end) : start + DEFAULT_MINUTES
  if (end <= start) end += 24 * 60 // 跨夜
  const from = Math.max(start, RING_START)
  const to = Math.min(end, RING_END)
  return from < to ? { from, to } : null
}

const nowMinutes = () => {
  const now = new Date()
  return now.getHours() * 60 + now.getMinutes()
}

/** 今天的環上固定指著現在的紅線，每半分鐘更新；07:00–22:00 以外不畫 */
function NowHand() {
  const [now, setNow] = useState(nowMinutes)
  useEffect(() => {
    const timer = setInterval(() => setNow(nowMinutes()), 30_000)
    return () => clearInterval(timer)
  }, [])
  if (now < RING_START || now > RING_END) return null
  return (
    <g transform={`rotate(${toAngle(now)} 50 50)`}>
      <line className="day-ring__hand-edge" x1="50" y1="2" x2="50" y2="18" />
      <line className="day-ring__now" x1="50" y1="3" x2="50" y2="17" />
    </g>
  )
}

interface DayRingProps<T extends RingItem> {
  /** 圓心的字：幾號，或是月份 */
  dayNumber: number | string
  /** 給螢幕閱讀器的日期 */
  label: string
  items: T[]
  /** 今天：圓心填滿，環上多一條現在時間的紅線 */
  today: boolean
  selected: boolean
  /** 點下去：指針正指著的項目，沒有就是 null（只選那一天） */
  onSelect: (item: T | null) => void
}

/** 月曆的一天：一圈空心圓，有事的時段塗上顏色，滑過時指針指著那個時間 */
export function DayRing<T extends RingItem>({ dayNumber, label, items, today, selected, onSelect }: DayRingProps<T>) {
  const [minute, setMinute] = useState<number | null>(null)

  const arcs = items
    .flatMap((item) => {
      const span = ringSpan(item)
      return span ? [{ item, ...span }] : []
    })
    // 長的先畫，重疊時短的才不會被蓋住
    .sort((a, b) => b.to - b.from - (a.to - a.from))
  const offRing = items.filter((item) => !ringSpan(item))
  const active = minute === null ? [] : arcs.filter((a) => a.from <= minute && minute < a.to).map((a) => a.item)

  function handlePointerMove(e: PointerEvent<HTMLButtonElement>) {
    if (e.pointerType === 'touch') return
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left - box.width / 2
    const y = e.clientY - box.top - box.height / 2
    const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1
    setMinute(RING_START + Math.round((turn * RING_MINUTES) / STEP) * STEP)
  }

  return (
    <Tooltip disableHoverablePopup>
      <TooltipTrigger
        closeOnClick={false}
        type="button"
        className="day-ring"
        data-today={today || undefined}
        data-selected={selected || undefined}
        aria-label={`${today ? '今天，' : ''}${label}，${items.length ? items.map((i) => `${i.time} ${i.title}`).join('、') : '沒有安排'}`}
        aria-pressed={selected}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setMinute(null)}
        // 觸控沒有指針，minute 是 null，點了就只選那一天；同時有好幾件時選最短的，也就是畫在最上面的
        onClick={() => onSelect(active.at(-1) ?? null)}
      >
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {today && <circle className="day-ring__disc" cx="50" cy="50" r="29" />}
          <circle className="day-ring__track" cx="50" cy="50" r={RADIUS} />
          {arcs.map(({ item, from, to }) => (
            <circle
              key={item.key}
              className="day-ring__arc"
              data-done={item.done || undefined}
              data-dim={(active.length > 0 && !active.includes(item)) || undefined}
              cx="50"
              cy="50"
              r={RADIUS}
              stroke={item.color}
              pathLength={RING_MINUTES}
              // 尾巴少畫一點，前後相連的兩件事之間才有縫
              strokeDasharray={`${Math.max(to - from - 6, 8)} ${RING_MINUTES}`}
              transform={`rotate(${toAngle(from) - 90} 50 50)`}
            />
          ))}
          {today && <NowHand />}
          {minute !== null && (
            <g transform={`rotate(${toAngle(minute)} 50 50)`}>
              <line className="day-ring__hand-edge" x1="50" y1="1" x2="50" y2="22" />
              <line className="day-ring__hand" x1="50" y1="2" x2="50" y2="21" />
            </g>
          )}
        </svg>
        <span className="day-ring__center">
          <span className="day-ring__number">{dayNumber}</span>
          {/* 環上畫不出來的（全天、07:00 前或 22:00 後）用小點表示 */}
          {offRing.length > 0 && (
            <span className="day-ring__dots">
              {offRing.slice(0, 3).map((item) => (
                <i key={item.key} data-done={item.done || undefined} style={{ background: item.color }} />
              ))}
            </span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent className="pointer-events-none flex-col items-stretch gap-1 px-3 py-2 text-[13px]">
        {minute !== null && (
          <span className="font-semibold tabular-nums">
            {toLabel(minute)}
            {active.length === 0 && <span className="ml-2 font-normal opacity-70">沒有安排</span>}
          </span>
        )}
        {/* 用鍵盤移過來時沒有指針，直接列出整天 */}
        {(minute === null ? arcs.map((a) => a.item) : active).map((item) => (
          <TipRow key={item.key} item={item} />
        ))}
        {offRing.map((item) => (
          <TipRow key={item.key} item={item} />
        ))}
        {minute === null && items.length === 0 && <span>沒有安排</span>}
      </TooltipContent>
    </Tooltip>
  )
}

function TipRow({ item }: { item: RingItem }) {
  return (
    <span className="flex items-baseline gap-2">
      <span className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />
      <span className={`min-w-0 flex-1 break-words ${item.done ? 'line-through opacity-60' : ''}`}>{item.title}</span>
      <span className="shrink-0 tabular-nums opacity-70">{item.time}</span>
    </span>
  )
}
