import type {
  DatesSetArg,
  EventClickArg,
  EventDropArg,
  EventInput,
  EventMountArg,
} from '@fullcalendar/core'
import zhTwLocale from '@fullcalendar/core/locales/zh-tw'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin, { type DateClickArg, type EventResizeDoneArg } from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'
import FullCalendar from '@fullcalendar/react'
import timeGridPlugin from '@fullcalendar/timegrid'
import { addDays, addMinutes, differenceInCalendarDays, format, isSameMonth, parseISO } from 'date-fns'
import { zhTW } from 'date-fns/locale'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { CirclePlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { courseOccurrences } from '../../shared/courses'
import type { TaskUpdateInput } from '../../shared/schemas'
import { isOnDay, lastDay } from '../../shared/tasks'
import type { Course, CourseSession, Task } from '../../shared/types'
import RubberSegment from '../components/reactbits/RubberSegment'
import { CourseDialog } from '../components/CourseDialog'
import { MonthScroller } from '../components/MonthScroller'
import { DayRing, type RingItem } from '../components/DayRing'
import { useTaskColor } from '../components/DetailCards'
import { PlusIcon } from '../components/icons'
import { TaskDialog } from '../components/TaskDialog'
import { useCourseColor } from '../lib/courses'
import { toDateStr, todayStr, WEEKDAY_LABELS } from '../lib/date'
import { useCourses, useRangeTasks, useTaskMutations } from '../lib/queries'
import { storage } from '../lib/storage'
import { isOvernight, taskDateLabel, taskTimeLabel } from '../lib/taskTime'

// 桌面版右上角的切換：React Bits 的 RubberSegment，順序是日、週、月、清單
const MODE_ITEMS = [
  { value: 'timeGridDay', label: '日' },
  { value: 'timeGridWeek', label: '週' },
  { value: 'dayGridMonth', label: '月' },
  { value: 'listWeek', label: '清單' },
]

// 週曆／日曆只顯示 09:00 到 24:00；全天列只有週曆有，日曆把全天任務畫成整條
const DAY_START = '09:00'
const DAY_END = '24:00'
/** 09:00 前就結束的任務貼在最上面時，畫到幾點 */
const EARLY_END = '09:30'

const DAY_MS = 24 * 60 * 60 * 1000
const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
/** 任務多長（分鐘）；結束早於開始就是跨夜 */
const taskMinutes = (start: string, end: string) => (toMinutes(end) - toMinutes(start) + 24 * 60) % (24 * 60)

// 標題依實際的欄位產生
type TitleArg = { start: { marker: Date } }
// marker 用 UTC 欄位存「當地牆上時間」
const markerToDate = (m: Date) => new Date(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate())

const weekTitle = (short: boolean) => ({ start }: TitleArg) => {
  const from = markerToDate(start.marker)
  const to = addDays(from, 6)
  if (short) return `${format(from, 'M/d')} – ${format(to, 'M/d')}`
  return `${format(from, 'yyyy年M月d日')} – ${format(to, from.getMonth() === to.getMonth() ? 'd日' : 'M月d日')}`
}

const dayTitle = (short: boolean) => ({ start }: TitleArg) =>
  format(markerToDate(start.marker), short ? 'M/d（EEEEE）' : 'yyyy年M月d日 EEEE', { locale: zhTW })

function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia('(max-width: 640px)')
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia('(max-width: 640px)').matches,
  )
}

/** 在日曆上點到的項目，右邊欄會標出那一列：任務看 id；課是「哪門課、哪天、哪個時段」 */
type Picked =
  | { kind: 'task'; id: number }
  | { kind: 'course'; id: number; date: string; startTime: string; endTime: string }
  | null

function isPicked(picked: Picked, props: Record<string, unknown>) {
  if (!picked) return false
  if (picked.kind === 'task') return (props.task as Task | undefined)?.id === picked.id
  const course = props.course as Course | undefined
  const session = props.session as CourseSession | undefined
  return course?.id === picked.id && props.date === picked.date && session?.startTime === picked.startTime
}

/** 某一天的一件事（課或任務）；月曆的圓環和右邊欄的清單共用 */
interface DayItem extends RingItem {
  date: string
  sub: string | null
  pick: NonNullable<Picked>
}

/** from 到 to（含）的每一天；from 比 to 晚就是空的 */
function daysBetween(from: string, to: string) {
  const days: string[] = []
  for (let d = from; d <= to; d = toDateStr(addDays(parseISO(d), 1))) days.push(d)
  return days
}

/** from–to（含）之間的課和任務，全天的在最前面，其他照開始時間 */
function listItems(
  tasks: Task[],
  courses: Course[],
  from: string,
  to: string,
  taskColor: (t: Task) => string,
  courseColor: (c: Course) => string,
): DayItem[] {
  return [
    ...courseOccurrences(courses, from, to).map(({ course, session, date }) => ({
      key: `c-${course.id}-${session.startTime}`,
      date,
      start: session.startTime,
      end: session.endTime,
      time: `${session.startTime}–${session.endTime}`,
      title: course.name,
      sub: course.location,
      color: courseColor(course),
      done: false,
      pick: { kind: 'course' as const, id: course.id, date, startTime: session.startTime, endTime: session.endTime },
    })),
    // 多天的任務，期間內每一天都列一次
    ...tasks.flatMap((t) =>
      daysBetween(t.date && t.date > from ? t.date : from, lastDay(t) && lastDay(t)! < to ? lastDay(t)! : to)
        .filter((date) => isOnDay(t, date))
        .map((date) => ({
          key: `t-${t.id}`,
          date,
          start: t.startTime,
          end: t.endTime,
          time: t.endDate ? taskDateLabel(t) : t.startTime ? taskTimeLabel(t) : '全天',
          title: t.title,
          sub: null,
          color: taskColor(t),
          done: t.done,
          pick: { kind: 'task' as const, id: t.id },
        })),
    ),
  ].sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''))
}

interface CalendarViewProps {
  /** FullCalendar 的 view type，由外層控制（導覽列的「日曆」鍵會切換月／週） */
  mode: string
  onModeChange: (mode: string) => void
}

export function CalendarView({ mode, onModeChange }: CalendarViewProps) {
  const isMobile = useIsMobile()
  const calendarRef = useRef<FullCalendar>(null)
  const [range, setRange] = useState<{ from: string; to: string } | null>(null)
  const [dialog, setDialog] = useState<{ task: Task | null } | null>(null)
  // 右邊欄：點了哪一天（預設今天），以及點了哪個項目
  const [day, setDay] = useState(todayStr)
  const [picked, setPicked] = useState<Picked>(null)
  // 日曆上要不要畫課表；記在這台裝置上
  const [coursesOn, setCoursesOn] = useState(() => storage.get('calendar.showCourses') !== 'false')
  // 手機版沒有「顯示課表」的勾選，一律顯示，不然關掉過就開不回來
  const showCourses = isMobile || coursesOn
  function toggleCourses(next: boolean) {
    setCoursesOn(next)
    storage.set('calendar.showCourses', String(next))
    if (!next && picked?.kind === 'course') setPicked(null)
  }

  const { data: tasks = [] } = useRangeTasks(range)
  // 換了月份，選的那天可能不在畫面範圍裡，那天的任務要另外拿，不然下面的清單會少東西
  const dayOutside = range !== null && (day < range.from || range.to < day)
  const { data: outsideTasks = [] } = useRangeTasks(dayOutside ? { from: day, to: day } : null)
  const { data: courses = [] } = useCourses()
  const taskColor = useTaskColor()
  const courseColor = useCourseColor()
  const [courseDialog, setCourseDialog] = useState<Course | null>(null)
  const { update } = useTaskMutations()

  // 外層切換檢視時同步到 FullCalendar
  useEffect(() => {
    const api = calendarRef.current?.getApi()
    if (api && api.view.type !== mode) api.changeView(mode)
  }, [mode])

  // 手機的月檢視不用 FullCalendar，換成可以上下連續捲的 MonthScroller。
  // 兩邊切換時會重新掛上，所以記住正在看哪一天，切過去才會停在同一段日期
  const monthScroller = isMobile && mode === 'dayGridMonth'
  const viewDate = useRef(new Date())

  // 月曆不用 FullCalendar 的事件，每天自己畫一個圓環
  const itemsByDate = useMemo(() => {
    const map = new Map<string, DayItem[]>()
    if (!range || mode !== 'dayGridMonth') return map
    const items = listItems(tasks, showCourses ? courses : [], range.from, range.to, taskColor, courseColor)
    for (const item of items) map.set(item.date, [...(map.get(item.date) ?? []), item])
    return map
  }, [tasks, courses, taskColor, courseColor, range, mode, showCourses])

  const events = useMemo<EventInput[]>(() => {
    if (mode === 'dayGridMonth') return []
    const week = mode === 'timeGridWeek'
    const dayView = mode === 'timeGridDay'
    const taskEvents: EventInput[] = tasks
      .filter((t) => t.date)
      .map((t) => {
        const base = {
          id: `t-${t.id}`,
          // 有分類用分類的顏色，沒有就用重要程度的顏色
          color: taskColor(t),
          classNames: t.done ? ['is-done'] : [],
          extendedProps: { task: t },
        }
        const nextDay = toDateStr(addDays(parseISO(t.date!), 1))
        // FullCalendar 的結束日不含當天，所以是最後一天的隔天
        const afterLast = toDateStr(addDays(parseISO(lastDay(t)!), 1))
        // 日檢視沒有全天列：全天任務畫成從頭到底的一整條淡色直條，
        // 是一般的時段事件，所以跟同一天的課和任務左右並排，不會互相蓋住
        if (dayView && !t.startTime) {
          return {
            ...base,
            title: t.title,
            start: `${t.date}T${DAY_START}`,
            end: `${afterLast}T00:00`,
            editable: false,
            backgroundColor: `color-mix(in srgb, ${base.color} 22%, var(--card))`,
            borderColor: base.color,
            textColor: 'var(--foreground)',
            classNames: [...base.classNames, 'is-all-day'],
          }
        }
        // 週檢視有全天列：09:00 前開始的任務也放進去（不能拖，免得被改成全天）
        if (week && t.startTime && t.startTime < DAY_START) {
          return {
            ...base,
            title: `${t.startTime} ${t.title}`,
            start: t.date!,
            allDay: true,
            editable: false,
          }
        }
        // 日檢視裡 09:00 前開始的任務貼在最上面，標題帶真正的開始時間；至少留半小時高才看得到。
        // 畫的位置不是真正的時間，所以不能拖
        if (dayView && t.startTime && t.startTime < DAY_START) {
          const end = isOvernight(t)
            ? `${nextDay}T00:00`
            : `${t.date}T${t.endTime && t.endTime > EARLY_END ? t.endTime : EARLY_END}`
          return {
            ...base,
            title: `${t.startTime} ${t.title}`,
            start: `${t.date}T${DAY_START}`,
            end,
            editable: false,
            classNames: [...base.classNames, 'is-early'],
          }
        }
        return {
          ...base,
          title: t.title,
          start: t.startTime ? `${t.date}T${t.startTime}` : t.date!,
          // 跨夜的任務結束在隔天；週／日看不到的 00:00–09:00 那段就不顯示
          end:
            t.startTime && t.endTime
              ? `${isOvernight(t) ? nextDay : t.date}T${t.endTime}`
              : t.endDate
                ? afterLast
                : undefined,
          allDay: !t.startTime,
        }
      })
    if (!range || !showCourses) return taskEvents

    // 課表：有效期間內每週固定的課，不能拖，點了打開課程
    const courseEvents: EventInput[] = courseOccurrences(courses, range.from, range.to).map((o, i) => ({
      id: `c-${o.course.id}-${o.date}-${o.session.startTime}-${i}`,
      title: o.course.location ? `${o.course.name}（${o.course.location}）` : o.course.name,
      start: `${o.date}T${o.session.startTime}`,
      end: `${o.date}T${o.session.endTime}`,
      color: courseColor(o.course),
      editable: false,
      classNames: ['is-course'],
      extendedProps: { course: o.course, date: o.date, session: o.session },
    }))
    return [...courseEvents, ...taskEvents]
  }, [tasks, courses, taskColor, courseColor, range, mode, showCourses])

  function handleDatesSet(info: DatesSetArg) {
    // FullCalendar 的 end 是不含的那一天
    setRange({ from: toDateStr(info.start), to: toDateStr(addDays(info.end, -1)) })
    viewDate.current = info.view.calendar.getDate()
    if (info.view.type !== mode) onModeChange(info.view.type)
  }

  // 點日曆上的空白處（時段或日期格）只是選那一天，右邊欄列出那天的東西；不再直接新增
  function handleDateClick(info: DateClickArg) {
    // 月曆的點擊由 DayRing 自己處理，不然會把剛選到的項目清掉
    if (info.view.type === 'dayGridMonth') return
    setDay(toDateStr(info.date))
    setPicked(null)
  }

  function pickTask(task: Task) {
    // 多天的任務：已經選在期間內就留在那天，不跳回第一天
    if (task.date) setDay((d) => (isOnDay(task, d) ? d : task.date!))
    setPicked({ kind: 'task', id: task.id })
  }

  function handleEventMount(info: EventMountArg) {
    // 區塊太窄時標題會被截斷，滑過顯示完整標題
    if (info.event.title) info.el.title = info.event.title
  }

  function handleEventClick(info: EventClickArg) {
    const task = info.event.extendedProps.task as Task | undefined
    const course = info.event.extendedProps.course as Course | undefined
    if (task) pickTask(task)
    else if (course) {
      const { date, session } = info.event.extendedProps as { date: string; session: CourseSession }
      setDay(date)
      setPicked({ kind: 'course', id: course.id, date, startTime: session.startTime, endTime: session.endTime })
    }
  }

  // 拖拉或調整長度後更新日期 / 時間
  function handleMove(info: EventDropArg | EventResizeDoneArg) {
    const task = info.event.extendedProps.task as Task | undefined
    const start = info.event.start
    if (!task || !start) return info.revert()

    const end = info.event.end
    const date = toDateStr(start)
    // 週檢視全天列裡的全天任務，只改日期：拖動時結束日期跟著移一樣多天，拉長度就是改結束日期
    if (!task.startTime) {
      const last =
        'endDelta' in info
          ? end && toDateStr(addDays(end, -1))
          : task.endDate && toDateStr(addDays(parseISO(task.endDate), differenceInCalendarDays(start, parseISO(task.date!))))
      const endDate = last && last > date ? last : null
      if (date === task.date && endDate === (task.endDate ?? null)) return info.revert()
      return update.mutate({ id: task.id, patch: { date, endDate } }, { onError: () => info.revert() })
    }
    const patch: TaskUpdateInput = info.event.allDay
      ? { date, startTime: null, endTime: null }
      : {
          date,
          startTime: format(start, 'HH:mm'),
          // 拉長度：照新的結束時間存，跨到隔天的照樣存（結束早於開始就代表隔天），超過 24 小時才不存。
          // 拖動：長度不變，從任務原本的時間算，不靠 event.end；原本沒有結束時間的維持沒有
          endTime:
            'endDelta' in info
              ? end && end.getTime() - start.getTime() < DAY_MS
                ? format(end, 'HH:mm')
                : null
              : task.endTime && format(addMinutes(start, taskMinutes(task.startTime, task.endTime)), 'HH:mm'),
        }
    update.mutate({ id: task.id, patch }, { onError: () => info.revert() })
  }

  // 桌面版的日／週／月／清單切換，左右並排時放在右邊欄、新增任務的左邊
  const modeSwitch = (
    <RubberSegment
      className="w-full"
      items={MODE_ITEMS}
      value={mode}
      onChange={(next) => calendarRef.current?.getApi().changeView(next)}
      trackColor="var(--muted)"
      thumbColor="var(--primary)"
      textColor="var(--foreground)"
      activeTextColor="var(--primary-foreground)"
      radius={12}
      aria-label="日曆檢視"
    />
  )

  const courseToggle = (
    <Label className="font-normal text-muted-foreground">
      <Checkbox checked={showCourses} onCheckedChange={(v) => toggleCourses(v === true)} />
      顯示課表
    </Label>
  )

  const renderRing = (date: Date, dateStr: string, today: boolean, dayLabel: string | number) => (
    <DayRing
      dayNumber={dayLabel}
      label={format(date, 'M月d日 EEEE', { locale: zhTW })}
      items={itemsByDate.get(dateStr) ?? []}
      today={today}
      selected={dateStr === day}
      onSelect={(item) => {
        setDay(dateStr)
        setPicked(item?.pick ?? null)
      }}
    />
  )

  return (
    <div className="flex flex-col px-3 py-3 md:h-full md:px-8 md:py-4">
      <h1 className="sr-only">日曆</h1>
      {/* 跟課表一樣：左邊日曆、右邊資訊欄。看卡片自己的寬度決定並排或上下排。
          手機版外層不是卡片，上面日曆、下面這天的事情各自一張 */}
      <div className="cal-card @container flex min-h-0 flex-1 flex-col text-card-foreground md:overflow-y-auto md:rounded-2xl md:border md:bg-card md:p-6 md:pt-8 md:shadow-xs">
        <div className="flex min-h-0 flex-1 flex-col gap-3 md:gap-6 @min-[900px]:flex-row">
        {/* 手機版外層不再撐滿畫面，FullCalendar 的 height="100%" 要有固定高度可以參照 */}
        {/* 手機的月曆矮一點：圓環受限於寬度，再高只是空白，還會把下面那天的清單擠出畫面 */}
        <div
          className={`relative flex min-h-[640px] min-w-0 flex-1 flex-col ${MOBILE_CARD} max-md:min-h-0 max-md:flex-none @min-[900px]:min-h-0 ${
            monthScroller ? 'overflow-clip' : mode === 'dayGridMonth' ? 'max-md:h-[460px]' : 'max-md:h-[620px]'
          }`}
        >
        {/* 上下排（卡片窄）時切換疊在 FullCalendar 工具列右邊留空的位置；左右並排時移到右邊欄最上面 */}
        {!isMobile && (
          <div className="absolute top-0 right-0 z-10 w-(--cal-segment-w) @min-[900px]:hidden">{modeSwitch}</div>
        )}
        {/* 左右並排時「顯示課表」放在標題列右邊、緊鄰檢視切換；上下排時沒位置，放在新增任務那一列 */}
        <div className="absolute top-0 right-0 z-10 hidden h-9 items-center @min-[900px]:flex">{courseToggle}</div>
        {monthScroller ? (
          <MonthScroller
            initialDate={viewDate.current}
            onRangeChange={setRange}
            onMonthChange={(month) => {
              if (!isSameMonth(month, viewDate.current)) viewDate.current = month
            }}
            renderDay={renderRing}
          />
        ) : (
        <FullCalendar
          ref={calendarRef}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
          locale={zhTwLocale}
          initialView={mode}
          initialDate={viewDate.current}
          headerToolbar={
            isMobile
              ? { left: 'prev,next', center: 'title', right: 'today' }
              : { left: 'prev,next today', center: 'title', right: '' }
          }
          buttonText={{ today: '今天' }}
          height="100%"
          firstDay={1}
          nowIndicator
          editable
          slotMinTime={DAY_START}
          slotMaxTime={DAY_END}
          slotDuration="01:00:00"
          snapDuration="00:15:00"
          expandRows
          eventMinHeight={12}
          slotEventOverlap={false}
          views={{
            dayGridMonth: {
              dayCellContent: ({ date, isToday }) => renderRing(date, toDateStr(date), isToday, date.getDate()),
            },
            timeGrid: { allDaySlot: true, allDayText: '全天' },
            timeGridDay: { allDaySlot: false, titleFormat: dayTitle(isMobile) },
            timeGridWeek: {
              titleFormat: weekTitle(isMobile),
              dayHeaderContent: isMobile
                ? ({ date }) => (
                    <span className="flex flex-col leading-tight">
                      <span>{WEEKDAY_LABELS[date.getDay()]}</span>
                      <span className="tabular-nums">{date.getDate()}</span>
                    </span>
                  )
                : undefined,
            },
          }}
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          events={events}
          datesSet={handleDatesSet}
          dateClick={handleDateClick}
          dayCellClassNames={({ date }) => (toDateStr(date) === day ? ['is-picked'] : [])}
          eventClassNames={({ event }) => (isPicked(picked, event.extendedProps) ? ['is-picked'] : [])}
          eventClick={handleEventClick}
          eventDidMount={handleEventMount}
          eventDrop={handleMove}
          eventResize={handleMove}
        />
        )}
        </div>

        <DayPanel
          day={day}
          picked={picked}
          tasks={dayOutside ? outsideTasks : tasks}
          courses={showCourses ? courses : []}
          showCourses={showCourses}
          courseToggle={courseToggle}
          isMobile={isMobile}
          onNewTask={() => setDialog({ task: null })}
          onEditTask={(task) => setDialog({ task })}
          onEditCourse={setCourseDialog}
          modeSwitch={isMobile ? null : modeSwitch}
        />
        </div>
      </div>

      <CourseDialog open={courseDialog !== null} onClose={() => setCourseDialog(null)} course={courseDialog} />
      <TaskDialog
        open={dialog !== null}
        onClose={() => setDialog(null)}
        task={dialog?.task}
        defaults={{ date: day }}
      />
    </div>
  )
}

/** 手機版上下兩塊各自的卡片外觀 */
const MOBILE_CARD = 'max-md:rounded-2xl max-md:border max-md:bg-card max-md:p-2.5 max-md:shadow-xs'

/** 日曆右邊欄：選到那天的課和任務，點一列就編輯；在日曆上點到的那一項會標底色 */
function DayPanel({
  day,
  picked,
  tasks,
  courses,
  onNewTask,
  onEditTask,
  onEditCourse,
  modeSwitch,
  showCourses,
  courseToggle,
  isMobile,
}: {
  isMobile: boolean
  modeSwitch: ReactNode
  showCourses: boolean
  courseToggle: ReactNode
  day: string
  picked: Picked
  tasks: Task[]
  courses: Course[]
  onNewTask: () => void
  onEditTask: (task: Task) => void
  onEditCourse: (course: Course) => void
}) {
  const courseColor = useCourseColor()
  const taskColor = useTaskColor()

  const rows = listItems(tasks, courses, day, day, taskColor, courseColor).map((item) => ({
    ...item,
    active:
      picked?.kind === item.pick.kind &&
      picked.id === item.pick.id &&
      (picked.kind === 'task' || (picked.date === day && picked.startTime === item.start)),
  }))

  // 卡片窄、這欄排到日曆下面時，點了東西要捲過來才看得到
  const panelRef = useRef<HTMLElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const el = panelRef.current
    if (el && el.getBoundingClientRect().top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [day, picked])

  // 點清單的一列直接打開編輯；手機版一件事只佔一行，時間排在標題右邊
  function edit(pick: DayItem['pick']) {
    if (pick.kind === 'task') {
      const task = tasks.find((t) => t.id === pick.id)
      if (task) onEditTask(task)
    } else {
      const course = courses.find((c) => c.id === pick.id)
      if (course) onEditCourse(course)
    }
  }

  return (
    <section ref={panelRef} aria-label="這天的資訊" className={`${MOBILE_CARD} @min-[900px]:w-80 @min-[900px]:shrink-0 @min-[900px]:overflow-y-auto`}>
      {/* 新增任務和其他頁面一樣大、一樣在右上角；並排時左邊放檢視切換。手機版沒有這一列，新增放在日期右邊 */}
      {!isMobile && (
        <div className="mb-4 flex items-center justify-end gap-2">
          <div className="mr-auto px-1 @min-[900px]:hidden">{courseToggle}</div>
          {modeSwitch && <div className="hidden min-w-0 flex-1 @min-[900px]:block">{modeSwitch}</div>}
          <Button onClick={onNewTask} className="shrink-0">
            <PlusIcon />
            新增任務
          </Button>
        </div>
      )}

      <div className="mb-2 flex min-h-6 items-center gap-1 px-1 text-lg font-medium tracking-tight">
        <h2>{format(parseISO(day), 'M月d日 EEEE', { locale: zhTW })}</h2>
        {isMobile && (
          <Button variant="ghost" size="icon" onClick={onNewTask} aria-label="新增任務">
            <CirclePlusIcon className="size-5" />
          </Button>
        )}
        {rows.length > 0 && (
          <span className="ml-auto grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground tabular-nums">
            {rows.length}
          </span>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-1 text-muted-foreground">{showCourses ? '這天沒有課也沒有任務' : '這天沒有任務'}</p>
      ) : (
        <ul className="md:space-y-1">
          {rows.map((r) => (
            <li key={r.key}>
              <button
                type="button"
                onClick={() => edit(r.pick)}
                aria-current={r.active || undefined}
                className={`flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/60 max-md:items-center max-md:py-1 ${
                  r.active ? 'bg-muted' : ''
                }`}
              >
                <span className="mt-1.5 size-3 shrink-0 rounded-full max-md:mt-0 max-md:size-2.5" style={{ background: r.color }} />
                <span className="min-w-0 flex-1 max-md:flex max-md:items-center max-md:gap-3">
                  <span className={`block truncate font-medium max-md:min-w-0 max-md:flex-1 ${r.done ? 'text-muted-foreground line-through' : ''}`}>
                    {r.title}
                  </span>
                  <span className="block text-[13px] text-muted-foreground tabular-nums max-md:max-w-1/2 max-md:shrink-0 max-md:truncate">
                    {r.time}
                    {r.sub && ` · ${r.sub}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

