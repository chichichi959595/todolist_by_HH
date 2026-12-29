import { useRef, useState, type MouseEvent, type RefObject } from 'react'
import { Popover } from '@base-ui/react/popover'
import { addDays, addMonths, format, isSameMonth, isValid, parseISO, startOfMonth, startOfWeek } from 'date-fns'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toDateStr, todayStr, WEEKDAY_LABELS, WEEKDAY_ORDER } from '../lib/date'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'

/** 多天：開始和結束在同一個月曆裡選 */
export interface DateRange {
  start: string
  end: string
  onChange: (start: string, end: string) => void
}

/** 觸控裝置選一天時用系統的日期選擇器，不開自己的月曆 */
const isTouch = () => window.matchMedia('(pointer: coarse)').matches

/**
 * 日期膠囊：點任何地方都會打開月曆，游標同時留在日期框裡，可以直接打數字。
 * 不用瀏覽器內建的日曆：它打開時會攔走按鍵，就不能邊開邊打。
 */
export function DateChip({
  value,
  empty,
  onWake,
  onChange,
  onClear,
  className,
  label = '日期',
  range,
  anchor,
}: {
  value: string
  /** 留空：不顯示日期，只顯示提示字 */
  empty: boolean
  /** 留空時一按下去或開始打字，先填一個日期 */
  onWake: () => void
  /** 打字打到一半（例如月份還沒打完）會收到空字串 */
  onChange: (value: string) => void
  onClear: () => void
  className?: string
  label?: string
  /** 有給就是多天：月曆第一下選開始、第二下選結束。系統的選擇器一次只能選一天，所以觸控裝置也用自己的月曆 */
  range?: DateRange
  /** 月曆對齊誰；沒給就對齊自己 */
  anchor?: RefObject<HTMLElement | null>
}) {
  const [open, setOpen] = useState(false)
  // 多天時已經點了開始、還在等第二下
  const [pending, setPending] = useState(false)
  // 打字改過幾次；月曆只跟著打字翻頁，在月曆上點的時候不翻
  const [typed, setTyped] = useState(0)
  const chip = useRef<HTMLDivElement>(null)
  const native = !range && isTouch()

  // 按下就打開，不等 click：留空時按下去會多出時間那一排、對話框跟著移動，
  // 放開時滑鼠已經不在日期框上，瀏覽器就不會送出 click
  function handlePointerDown() {
    onWake()
    setPending(false)
    if (!native) setOpen(true)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, details) => {
        // 點到外面時日期框會失焦，由 onBlur 關；這裡不管，點日期框換一格打字時月曆才不會關掉
        // 多天在手機上日期框不一定有焦點，所以點到外面就直接關
        if (details.reason === 'outside-press' && (!range || (anchor ?? chip).current?.contains(details.event.target as Node))) return
        setOpen(next)
      }}
    >
      <div ref={chip} className="relative">
        <Input
          type="date"
          aria-label={label}
          // 手機選多天時不要跳出系統的選擇器
          readOnly={!!range && isTouch()}
          // 沒有上限的話 Chrome 的年份可以打到 6 位數，打完 4 碼不會自動跳到月份
          max="9999-12-31"
          value={empty ? '' : value}
          onPointerDown={handlePointerDown}
          // Safari、Firefox 點日期框會跳內建的日曆，擋掉才不會疊兩個
          onClick={(e: MouseEvent) => !native && e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              // 月曆開著時 Esc 只收月曆，不要連整個表單一起關掉
              if (open) {
                e.stopPropagation()
                setOpen(false)
              }
            } else if (e.key !== 'Tab') onWake()
          }}
          onChange={(e) => {
            setPending(false)
            setTyped((n) => n + 1)
            // 電腦打字會經過空值，先留著，離開欄位還是空的才算清掉；手機的選擇器按清除就是清除
            if (!e.target.value && isTouch()) onClear()
            else onChange(e.target.value)
          }}
          onBlur={() => {
            setOpen(false)
            if (!empty && !value) onClear()
          }}
          className={cn(
            'peer relative w-auto min-w-32 pr-3 pl-8.5 md:w-34 [&::-webkit-calendar-picker-indicator]:hidden',
            className,
            empty && 'text-transparent focus:text-foreground',
          )}
        />
        <CalendarIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        {/* iOS 的空日期框什麼都不顯示，所以提示自己畫 */}
        {empty && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-8.5 -translate-y-1/2 text-base text-muted-foreground peer-focus:hidden md:text-sm"
          >
            年 / 月 / 日
          </span>
        )}
      </div>
      <Popover.Portal>
        <Popover.Positioner anchor={anchor ?? chip} sideOffset={6} align="start" className="z-50">
          <Popover.Popup
            aria-label={range ? '選開始和結束日期' : `選${label}`}
            initialFocus={false}
            finalFocus={false}
            // 點月曆時游標留在日期框，點完還能接著打字
            onMouseDown={(e) => e.preventDefault()}
            className="rounded-xl border bg-popover p-3 text-popover-foreground shadow-md outline-none"
          >
            <MonthGrid
              value={empty ? '' : value}
              range={range}
              pending={pending}
              typed={typed}
              onPick={(day) => {
                if (range && !pending) {
                  // 第一下：選開始。結束先放隔天，只點一下就離開也是有效的期間
                  range.onChange(day, toDateStr(addDays(parseISO(day), 1)))
                  setPending(true)
                  return
                }
                if (range) {
                  // 第二下：選結束；點得比開始早就對調。月曆留著，讓人看到選好的期間、還能重選，點旁邊才關
                  range.onChange(...(day < range.start ? ([day, range.start] as const) : ([range.start, day] as const)))
                  setPending(false)
                  return
                }
                onChange(day)
                setOpen(false)
              }}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** 打年份打到一半會是 0002 這種，月曆先不跟過去 */
function monthOf(value: string) {
  const date = parseISO(value)
  return isValid(date) && date.getFullYear() >= 1900 && date.getFullYear() <= 9999 ? startOfMonth(date) : null
}

/** 一個月的格子，週一開始。鍵盤直接在日期框打字或按上下鍵，所以這裡的按鈕不進 Tab 順序 */
function MonthGrid({
  value,
  range,
  pending,
  typed,
  onPick,
}: {
  value: string
  range?: DateRange
  /** 多天已經選了開始，等著選結束 */
  pending: boolean
  typed: number
  onPick: (day: string) => void
}) {
  const [hovered, setHovered] = useState('')
  const [month, setMonth] = useState(() => monthOf(value) ?? startOfMonth(new Date()))
  const [shownFor, setShownFor] = useState(typed)
  if (shownFor !== typed) {
    setShownFor(typed)
    const next = monthOf(value)
    if (next) setMonth(next)
  }
  const first = startOfWeek(month, { weekStartsOn: 1 })
  const today = todayStr()
  // 要標示的期間；等第二下時跟著滑鼠預覽，滑鼠在開始之前就往回標
  const other = pending ? hovered || range?.start : range?.end
  const [from, to] = range && other ? [range.start, other].sort() : [value, value]

  return (
    <div className="w-63">
      <div className="mb-2 flex items-center justify-between">
        <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} aria-label="上個月" onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeftIcon />
        </Button>
        <span className="text-sm font-medium tabular-nums" aria-live="polite">
          {format(month, 'yyyy年M月')}
        </span>
        <Button type="button" variant="ghost" size="icon-sm" tabIndex={-1} aria-label="下個月" onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRightIcon />
        </Button>
      </div>
      <div className="grid grid-cols-7 text-sm tabular-nums" onPointerLeave={() => setHovered('')}>
        {WEEKDAY_ORDER.map((d) => (
          <span key={d} aria-hidden="true" className="grid h-7 place-items-center text-xs text-muted-foreground">
            {WEEKDAY_LABELS[d]}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const date = addDays(first, i)
          const day = toDateStr(date)
          const selected = from !== '' && (day === from || day === to)
          const inRange = from !== '' && from < to && from <= day && day <= to
          const edge = !range || !selected ? '' : from === to ? '' : day === from ? '（開始）' : '（結束）'
          return (
            // 期間的底色鋪在格子上，連成一條；頭尾和每週的兩端收成圓角
            <div
              key={day}
              data-in-range={inRange || undefined}
              className={cn(
                inRange && 'bg-muted',
                (day === from || i % 7 === 0) && 'rounded-l-full',
                (day === to || i % 7 === 6) && 'rounded-r-full',
              )}
            >
              <button
                type="button"
                tabIndex={-1}
                aria-label={format(date, 'yyyy年M月d日') + edge}
                aria-pressed={selected}
                aria-current={day === today ? 'date' : undefined}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(day)}
                onClick={() => onPick(day)}
                className={cn(
                  'grid size-9 place-items-center rounded-full',
                  selected ? 'bg-primary text-primary-foreground' : inRange ? 'hover:bg-foreground/10' : 'hover:bg-muted',
                  !selected && !isSameMonth(date, month) && 'text-muted-foreground/60',
                  !selected && day === today && 'font-semibold ring-1 ring-border ring-inset',
                )}
              >
                {date.getDate()}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
