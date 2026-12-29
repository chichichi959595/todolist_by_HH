import { useRef, useState, type MouseEvent } from 'react'
import { Popover } from '@base-ui/react/popover'
import { addDays, addMonths, format, isSameMonth, isValid, parseISO, startOfMonth, startOfWeek } from 'date-fns'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toDateStr, todayStr, WEEKDAY_LABELS, WEEKDAY_ORDER } from '../lib/date'
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'

/** 觸控裝置用系統的日期選擇器，不開自己的月曆 */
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
}) {
  const [open, setOpen] = useState(false)
  const chip = useRef<HTMLDivElement>(null)

  // 按下就打開，不等 click：留空時按下去會多出時間那一排、對話框跟著移動，
  // 放開時滑鼠已經不在日期框上，瀏覽器就不會送出 click
  function handlePointerDown() {
    onWake()
    if (!isTouch()) setOpen(true)
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, details) => {
        // 點到外面時日期框會失焦，由 onBlur 關；這裡不管，點日期框換一格打字時月曆才不會關掉
        if (details.reason === 'outside-press') return
        setOpen(next)
      }}
    >
      <div ref={chip} className="relative">
        <Input
          type="date"
          aria-label="日期"
          // 沒有上限的話 Chrome 的年份可以打到 6 位數，打完 4 碼不會自動跳到月份
          max="9999-12-31"
          value={empty ? '' : value}
          onPointerDown={handlePointerDown}
          // Safari、Firefox 點日期框會跳內建的日曆，擋掉才不會疊兩個
          onClick={(e: MouseEvent) => !isTouch() && e.preventDefault()}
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
        <Popover.Positioner anchor={chip} sideOffset={6} align="start" className="z-50">
          <Popover.Popup
            aria-label="選日期"
            initialFocus={false}
            finalFocus={false}
            // 點月曆時游標留在日期框，點完還能接著打字
            onMouseDown={(e) => e.preventDefault()}
            className="rounded-xl border bg-popover p-3 text-popover-foreground shadow-md outline-none"
          >
            <MonthGrid
              value={empty ? '' : value}
              onPick={(day) => {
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
function MonthGrid({ value, onPick }: { value: string; onPick: (day: string) => void }) {
  const [month, setMonth] = useState(() => monthOf(value) ?? startOfMonth(new Date()))
  const [shownFor, setShownFor] = useState(value)
  if (shownFor !== value) {
    setShownFor(value)
    const next = monthOf(value)
    if (next) setMonth(next)
  }
  const first = startOfWeek(month, { weekStartsOn: 1 })
  const today = todayStr()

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
      <div className="grid grid-cols-7 justify-items-center text-sm tabular-nums">
        {WEEKDAY_ORDER.map((d) => (
          <span key={d} aria-hidden="true" className="grid h-7 place-items-center text-xs text-muted-foreground">
            {WEEKDAY_LABELS[d]}
          </span>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const date = addDays(first, i)
          const day = toDateStr(date)
          const selected = day === value
          return (
            <button
              key={day}
              type="button"
              tabIndex={-1}
              aria-label={format(date, 'yyyy年M月d日')}
              aria-pressed={selected}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPick(day)}
              className={cn(
                'grid size-9 place-items-center rounded-full',
                selected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                !selected && !isSameMonth(date, month) && 'text-muted-foreground/60',
                !selected && day === today && 'font-semibold ring-1 ring-border ring-inset',
              )}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}
