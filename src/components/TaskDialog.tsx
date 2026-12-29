import { useRef, useState, type FormEvent } from 'react'
import { addDays, parseISO } from 'date-fns'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { TaskCreateInput } from '../../shared/schemas'
import type { Task } from '../../shared/types'
import { PRIORITIES, toDateStr, todayStr } from '../lib/date'
import { useCategories, useTaskMutations } from '../lib/queries'
import { isOvernight } from '../lib/taskTime'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ChoiceCombobox } from '@/components/ui/choice-combobox'
import { DateChip, type DateRange } from './DateChip'
import { FlagIcon, TagIcon } from './icons'
import { FormActions, Modal } from './Modal'
import { showSuccess } from './Toaster'
import RubberSegment from './reactbits/RubberSegment'
import { cn } from '@/lib/utils'

type Mode = 'time' | 'none' | 'allDay' | 'multi'

const dayAfter = (day: string) => toDateStr(addDays(parseISO(day), 1))

interface TaskDialogProps {
  open: boolean
  onClose: () => void
  /** 有傳就是編輯，沒傳就是新增 */
  task?: Task | null
  defaults?: Partial<TaskCreateInput>
}

export function TaskDialog({ open, onClose, task, defaults }: TaskDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={task ? '編輯任務' : '新增任務'} className="sm:max-w-160">
      <TaskForm task={task ?? null} defaults={defaults} onDone={onClose} />
    </Modal>
  )
}

function TaskForm({
  task,
  defaults,
  onDone,
}: {
  task: Task | null
  defaults?: Partial<TaskCreateInput>
  onDone: () => void
}) {
  const { create, update, remove } = useTaskMutations()
  const initialStart = task?.startTime ?? defaults?.startTime ?? null

  const [title, setTitle] = useState(task?.title ?? defaults?.title ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  // 新增時先記著今天（日曆會帶選的那天），取消留空時就填這天
  const [date, setDate] = useState(task ? (task.date ?? '') : (defaults?.date ?? todayStr()))
  // 沒有期限；新增時一律先沒有
  const [noDate, setNoDate] = useState(!task?.date)
  // 留空、全天、多天三選一；都沒選就是指定時間。新增時還沒選，日期和時間是空的但先攤開
  const [mode, setMode] = useState<Mode>(
    !task ? 'time' : !task.date ? 'none' : task.endDate ? 'multi' : task.startTime ? 'time' : 'allDay',
  )
  const [endDate, setEndDate] = useState(task?.endDate ?? '')
  const [startTime, setStartTime] = useState(initialStart ?? '09:00')
  const [endTime, setEndTime] = useState(task?.endTime ?? defaults?.endTime ?? '')
  const [priority, setPriority] = useState(task?.priority ?? defaults?.priority ?? 0)
  const [categoryId, setCategoryId] = useState(task?.categoryId ?? defaults?.categoryId ?? null)
  const { data: categories = [] } = useCategories()
  const [done, setDone] = useState(task?.done ?? false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const timed = !noDate && mode === 'time'
  const reduceMotion = useReducedMotion()
  // 多天時開始和結束共用一個月曆，對齊整個日期區塊，點哪一格位置都一樣
  const dateBlock = useRef<HTMLDivElement>(null)
  const range: DateRange | undefined =
    mode === 'multi'
      ? {
          start: date,
          end: endDate,
          onChange: (start, end) => {
            setDate(start)
            setEndDate(end)
          },
        }
      : undefined

  /** 沒有日期的話先填今天（日曆是選的那天），回傳最後的日期 */
  function fillDate() {
    const start = date || todayStr()
    setDate(start)
    setNoDate(false)
    return start
  }

  // 再點一次已選的那格會收到空字串：回到攤開時間的樣子，本來沒日期就還是空的
  function pickMode(next: string) {
    setMode((next || 'time') as Mode)
    if (next === 'none') setNoDate(true)
    if (next === 'allDay') fillDate()
    if (next === 'multi') {
      const start = fillDate()
      if (endDate <= start) setEndDate(dayAfter(start))
    }
  }

  // 日期被清掉：等於沒有期限，但沒按「留空」就不縮起來
  function clearDate() {
    setNoDate(true)
    setMode('time')
  }

  function changeDate(value: string) {
    setDate(value)
    if (value && noDate) setNoDate(false)
    if (value && mode === 'none') setMode('time')
  }

  // 沒有期限時日期、時間都是空的；一按下去就先填今天（日曆是選的那天）、切回有日期，選擇器打開時才有值可以選（手機、電腦都一樣）
  function wakeDate() {
    if (!noDate) return
    fillDate()
    if (mode === 'none') setMode('time')
  }

  // 結束早於開始就是隔天結束（跨夜）；只有一樣的時間不行
  const timeError = timed && endTime !== '' && endTime === startTime ? '結束時間不能跟開始時間一樣' : null
  const overnight = timed && !timeError && isOvernight({ startTime, endTime: endTime || null })
  // 結束日期跟開始同一天就當一天的全天任務；還沒打完或比較早的不能存
  const badEnd = mode === 'multi' && !noDate && (endDate === '' || endDate < date)
  // 年份打到一半會是 0002 這種，先不要跳錯誤
  const endError = badEnd && endDate >= '1900' ? '結束日期不能早於開始日期' : null
  const canSubmit = title.trim() !== '' && !timeError && !badEnd

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    // 日期打到一半就按 Enter 送出：當作沒有日期
    const hasDate = !noDate && date !== ''
    const payload = {
      title: title.trim(),
      notes,
      date: hasDate ? date : null,
      endDate: hasDate && mode === 'multi' && endDate > date ? endDate : null,
      startTime: hasDate && timed ? startTime : null,
      endTime: hasDate && timed && endTime ? endTime : null,
      priority,
      categoryId,
    }
    if (task) update.mutate({ id: task.id, patch: { ...payload, done } })
    else {
      // 對話框關掉後表單就卸載了，mutate 的 onSuccess 不會跑；用 promise 等伺服器回來再提示
      const name = payload.title
      create.mutateAsync(payload).then(
        () => showSuccess(`已新增「${name}」`),
        () => {},
      )
    }
    onDone()
  }

  function handleDelete() {
    if (!task) return
    if (!confirmDelete) return setConfirmDelete(true)
    remove.mutate(task.id)
    onDone()
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {/* 標題和備註不畫框，靠字級分主次；下面一排膠囊放選填的欄位，放不下就換行 */}
      <Input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="要做什麼？"
        maxLength={200}
        aria-label="標題"
        className="mt-2 h-11 rounded-none border-0 px-0 text-2xl font-semibold placeholder:text-muted-foreground/60 focus-visible:ring-0 md:text-2xl dark:bg-transparent"
      />
      <Textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="備註"
        rows={3}
        maxLength={5000}
        aria-label="備註"
        className="min-h-20 resize-none rounded-none border-0 px-0 py-0 focus-visible:ring-0 dark:bg-transparent"
      />

      <div className="flex flex-wrap items-center gap-2">
        <ChoiceCombobox
          chip={<FlagIcon />}
          blankValue="0"
          label="重要程度"
          items={PRIORITIES.map((p) => ({ value: String(p.value), label: p.label, color: p.color }))}
          value={String(priority)}
          onChange={(v) => setPriority(Number(v))}
        />
        <ChoiceCombobox
          chip={<TagIcon />}
          blankValue="none"
          label="分類"
          items={[
            { value: 'none', label: '無', color: 'var(--muted-foreground)' },
            ...categories.map((c) => ({ value: String(c.id), label: c.name, color: c.color })),
          ]}
          value={categoryId === null ? 'none' : String(categoryId)}
          onChange={(v) => setCategoryId(v === 'none' ? null : Number(v))}
          empty="找不到這個分類"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* 三格互斥，再點一次已選的那格就取消，回到指定時間 */}
        <RubberSegment
          // 滑塊是面板色，焦點框跟著用會看不見，改用 ring
          className="[&_button:focus-visible]:outline-ring!"
          items={[
            { value: 'none', label: '留空' },
            { value: 'allDay', label: '全天' },
            { value: 'multi', label: '多天' },
          ]}
          value={mode === 'time' ? '' : mode}
          onChange={pickMode}
          deselectable
          draggable={false}
          size="md"
          radius={18}
          trackColor="var(--muted)"
          thumbColor="var(--background)"
          textColor="var(--foreground)"
          activeTextColor="var(--foreground)"
          aria-label="期限"
        />
        {/* 日期和時間同一塊；手機放不下時，時間在塊裡換到第二行 */}
        <div
          ref={dateBlock}
          className="flex max-w-full flex-wrap items-center rounded-[1.125rem] bg-muted focus-within:ring-3 focus-within:ring-ring/50"
        >
          <DateChip
            label={range ? '開始日期' : '日期'}
            range={range}
            anchor={dateBlock}
            value={date}
            empty={noDate}
            onWake={wakeDate}
            onChange={changeDate}
            onClear={clearDate}
            className="h-9 rounded-full border-0 focus-visible:ring-0 dark:bg-transparent"
          />
          {/* 時間和結束日期輪流用同一個位置，先收完一個再攤開另一個 */}
          <AnimatePresence initial={false} mode="wait">
            {mode === 'time' && (
              <motion.div
                key="time"
                className="flex items-center overflow-hidden whitespace-nowrap"
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 'auto', opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
              >
                <TimeField label="開始時間" hint="開始" value={startTime} empty={noDate} onWake={wakeDate} onChange={setStartTime} required />
                <span aria-hidden="true" className="shrink-0 text-muted-foreground">
                  –
                </span>
                <TimeField
                  label={overnight ? '結束時間（隔天）' : '結束時間（選填）'}
                  hint="結束"
                  value={endTime}
                  empty={noDate || endTime === ''}
                  onWake={wakeDate}
                  onChange={setEndTime}
                  invalid={!!timeError}
                />
                {overnight && <span className="shrink-0 pr-2.5 text-xs text-muted-foreground">隔天</span>}
              </motion.div>
            )}
            {mode === 'multi' && (
              <motion.div
                key="end"
                className="flex items-center overflow-hidden whitespace-nowrap"
                initial={{ width: 0, opacity: 0 }}
                animate={{ width: 'auto', opacity: 1 }}
                exit={{ width: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.18, ease: 'easeOut' }}
              >
                <span aria-hidden="true" className="shrink-0 text-muted-foreground">
                  –
                </span>
                <DateChip
                  label="結束日期"
                  value={endDate}
                  empty={false}
                  range={range}
                  anchor={dateBlock}
                  onWake={() => {}}
                  onChange={setEndDate}
                  // 沒打完就離開：填回開始的隔天
                  onClear={() => setEndDate(dayAfter(date || todayStr()))}
                  className="h-9 rounded-full border-0 focus-visible:ring-0 dark:bg-transparent"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {(timeError || endError) && <p className="w-full text-sm text-destructive">{timeError || endError}</p>}
      </div>

      {task && (
        <Label>
          <Checkbox checked={done} onCheckedChange={(v) => setDone(v === true)} />
          已完成
        </Label>
      )}

      <div className="-mx-5 border-t px-5 pt-2">
        <FormActions>
          {task && (
            <Button type="button" variant="destructive" onClick={handleDelete}>
              {confirmDelete ? '確定刪除？' : '刪除'}
            </Button>
          )}
          <div className="flex-1" />
          <Button type="button" variant="ghost" onClick={onDone}>
            取消
          </Button>
          <Button type="submit" disabled={!canSubmit}>
            儲存
          </Button>
        </FormActions>
      </div>
    </form>
  )
}

/** 日期旁邊的時間：沒填時顯示「開始」「結束」，點下去或開始打字才變成時間格 */
function TimeField({
  label,
  hint,
  value,
  empty,
  onWake,
  onChange,
  required,
  invalid,
}: {
  label: string
  hint: string
  value: string
  empty: boolean
  onWake: () => void
  onChange: (value: string) => void
  required?: boolean
  invalid?: boolean
}) {
  return (
    <div className="relative shrink-0">
      <Input
        type="time"
        aria-label={label}
        value={empty ? '' : value}
        onPointerDown={onWake}
        onKeyDown={(e) => e.key !== 'Tab' && e.key !== 'Escape' && onWake()}
        onChange={(e) => onChange(e.target.value)}
        required={required && !empty}
        aria-invalid={invalid || undefined}
        className={cn(
          'peer h-9 w-auto min-w-20 rounded-full border-0 px-2 focus-visible:ring-0 aria-invalid:text-destructive aria-invalid:ring-0 dark:bg-transparent [&::-webkit-calendar-picker-indicator]:ml-1',
          empty && 'text-transparent focus:text-foreground',
        )}
      />
      {empty && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-base text-muted-foreground peer-focus:hidden md:text-sm"
        >
          {hint}
        </span>
      )}
    </div>
  )
}
