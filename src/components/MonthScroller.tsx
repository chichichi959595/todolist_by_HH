import { addDays, addMonths, differenceInCalendarDays, format, isSameMonth, parseISO, startOfMonth } from 'date-fns'
import { zhTW } from 'date-fns/locale'
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { weekStart } from '../../shared/habits'
import { toDateStr, WEEKDAY_LABELS, WEEKDAY_ORDER } from '../lib/date'
import { stillness } from '../lib/spring'
import { useSwipePage } from '../lib/useSwipePage'
import { useToday } from '../lib/useToday'

/** 一週一列的高度（px），畫面上一次看到六週 */
const ROW = 60
const VISIBLE = 6
/** 上下各多畫幾週，捲快一點才不會看到空白 */
const OVERSCAN = 6
/** 往前、往後各能捲多少週（約十年） */
const REACH = 520
const TOTAL = REACH * 2
/** 按「今天」最多滑過幾週；離更遠就先跳到這麼近再滑，不然會飛很久 */
const GLIDE = 12
/** 資料一次拿一大段，捲過一段才再拿，不是每捲一週就問一次 */
const CHUNK = 8

/** 只負責撐出高度、讓捲動停在整列上；內容永遠不變，捲動時不用重畫 */
const SnapRows = memo(function SnapRows() {
  return Array.from({ length: TOTAL }, (_, i) => <div key={i} aria-hidden="true" className="snap-start" style={{ height: ROW }} />)
})

interface MonthScrollerProps {
  /** 一開始看哪一天所在的月份 */
  initialDate: Date
  /** 要準備好資料的日期範圍（含頭尾） */
  onRangeChange: (range: { from: string; to: string }) => void
  /** 正在看的月份換了 */
  onMonthChange: (month: Date) => void
  /** label 是圓心的字：平常是幾號，連續捲動時每月 1 號改標月份 */
  renderDay: (date: Date, dateStr: string, today: boolean, label: string | number) => ReactNode
}

/** 手機版月曆：上下捲是連續的日期、不管月份，左右滑或按箭頭才是一次一個月 */
export function MonthScroller({ initialDate, onRangeChange, onMonthChange, renderDay }: MonthScrollerProps) {
  const today = useToday()
  // 第 0 列的週一；掛上之後就固定，跨過午夜也不會整個位移
  const [origin] = useState(() => addDays(weekStart(new Date()), -REACH * 7))
  const rowOf = (date: Date) =>
    Math.min(Math.max(Math.floor(differenceInCalendarDays(date, origin) / 7), 0), TOTAL - VISIBLE)

  // month 有值：剛好對齊那個月，其他月份的日子變淡。自己上下捲過就是 null，每天都一樣
  const [pos, setPos] = useState(() => {
    const month = startOfMonth(initialDate)
    return { top: rowOf(month), month: month as Date | null }
  })
  const scroller = useRef<HTMLDivElement>(null)
  const topRef = useRef(pos.top)
  /** 正在自動滑去的月份；滑到了才對齊，手指碰到就取消 */
  const gliding = useRef<{ top: number; month: Date } | null>(null)
  // 沒對齊月份時，標題看畫面中間那一週
  const shown = pos.month ?? startOfMonth(addDays(origin, (pos.top + 2) * 7 + 3))

  useLayoutEffect(() => {
    scroller.current!.scrollTop = topRef.current * ROW
  }, [])

  function goTo(month: Date) {
    gliding.current = null
    const top = rowOf(month)
    // 先記下來，這次捲動的 scroll 事件就不會被當成使用者自己捲的
    topRef.current = top
    setPos({ top, month })
    scroller.current!.scrollTop = top * ROW
  }

  /** 跟 goTo 一樣，但是滑過去 */
  function glideTo(month: Date) {
    const top = rowOf(month)
    const away = topRef.current - top
    if (away === 0 || stillness()) return goTo(month)
    const el = scroller.current!
    if (Math.abs(away) > GLIDE) {
      topRef.current = top + Math.sign(away) * GLIDE
      setPos({ top: topRef.current, month: null })
      el.scrollTop = topRef.current * ROW
    }
    gliding.current = { top, month }
    el.scrollTo({ top: top * ROW, behavior: 'smooth' })
  }

  function handleScroll() {
    const top = Math.min(Math.max(Math.round(scroller.current!.scrollTop / ROW), 0), TOTAL - VISIBLE)
    if (top === topRef.current) return
    topRef.current = top
    const arrived = gliding.current?.top === top ? gliding.current.month : null
    if (arrived) gliding.current = null
    setPos({ top, month: arrived })
  }

  const swipe = useSwipePage(true, '.month-scroller', (dir) => goTo(addMonths(shown, dir)))

  const chunk = Math.floor(pos.top / CHUNK)
  const from = toDateStr(addDays(origin, (chunk - 1) * CHUNK * 7))
  const to = toDateStr(addDays(origin, (chunk + 3) * CHUNK * 7 - 1))
  useEffect(() => onRangeChange({ from, to }), [from, to]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownStr = toDateStr(shown)
  useEffect(() => onMonthChange(parseISO(shownStr)), [shownStr]) // eslint-disable-line react-hooks/exhaustive-deps

  const first = Math.max(pos.top - OVERSCAN, 0)
  const last = Math.min(pos.top + VISIBLE + OVERSCAN, TOTAL)
  const thisMonth = startOfMonth(parseISO(today))

  // 工具列沿用 FullCalendar 的 class，切到其他檢視時才會長得一樣
  return (
    <div className="fc">
      <div className="fc-header-toolbar fc-toolbar">
        <div className="fc-toolbar-chunk">
          <div className="fc-button-group">
            <button type="button" className="fc-button fc-button-primary" aria-label="上個月" onClick={() => goTo(addMonths(shown, -1))}>
              <span className="fc-icon fc-icon-chevron-left" aria-hidden="true" />
            </button>
            <button type="button" className="fc-button fc-button-primary" aria-label="下個月" onClick={() => goTo(addMonths(shown, 1))}>
              <span className="fc-icon fc-icon-chevron-right" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="fc-toolbar-chunk">
          <h2 className="fc-toolbar-title" aria-live="polite">{format(shown, 'yyyy年M月')}</h2>
        </div>
        <div className="fc-toolbar-chunk">
          <button
            type="button"
            className="fc-button fc-button-primary"
            disabled={pos.month !== null && isSameMonth(pos.month, thisMonth)}
            onClick={() => glideTo(thisMonth)}
          >
            今天
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 py-2 text-center text-xs font-medium text-muted-foreground" aria-hidden="true">
        {WEEKDAY_ORDER.map((d) => (
          <span key={d}>週{WEEKDAY_LABELS[d]}</span>
        ))}
      </div>
      <div className="month-swipe relative" {...swipe}>
        <div
          ref={scroller}
          className="month-scroller relative snap-y snap-mandatory overflow-x-hidden overflow-y-auto overscroll-y-contain"
          style={{ height: ROW * VISIBLE }}
          onScroll={handleScroll}
          onTouchStart={() => (gliding.current = null)}
          onWheel={() => (gliding.current = null)}
        >
          <SnapRows />
          {Array.from({ length: last - first }, (_, i) => first + i).map((row) => (
            <div key={row} className="absolute inset-x-0 grid grid-cols-7 place-items-center" style={{ top: row * ROW, height: ROW }}>
              {Array.from({ length: 7 }, (_, i) => {
                const date = addDays(origin, row * 7 + i)
                const dateStr = toDateStr(date)
                const other = pos.month !== null && !isSameMonth(date, pos.month)
                const label = pos.month === null && date.getDate() === 1 ? format(date, 'M月', { locale: zhTW }) : date.getDate()
                return (
                  <div key={dateStr} className={`size-full ${other ? 'fc-day-other' : ''}`}>
                    {renderDay(date, dateStr, dateStr === today, label)}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
