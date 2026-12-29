import { Tabs } from '@base-ui/react/tabs'
import { useId, useState, type FormEvent } from 'react'
import { CITIES } from '../../shared/cities'
import { MAX_REMINDER_TIMES } from '../../shared/reminder'
import { useNotificationMutations, useNotifications } from '../lib/notifications'
import { pushSupported } from '../lib/push'
import {
  useDisplayName,
  useScheduleDays,
  useSemester,
  useSetDisplayName,
  useSetWeatherCity,
  useWeatherCity,
} from '../lib/queries'
import { useMe } from './AuthGate'
import { Button } from '@/components/ui/button'
import { ChoiceCombobox } from '@/components/ui/choice-combobox'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { BellIcon, BookIcon, PlusIcon, SlidersIcon, XIcon } from './icons'
import { Field, FormActions, Modal } from './Modal'
import { ScheduleSettingsForm } from './ScheduleSettingsDialog'
import { showSuccess } from './Toaster'

const SECTIONS = [
  { value: 'general', label: '一般', Icon: SlidersIcon },
  { value: 'notifications', label: '通知', Icon: BellIcon },
  { value: 'schedule', label: '課表', Icon: BookIcon },
] as const

/** 設定分成幾類：電腦的分類在左邊，手機在上面 */
export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="設定" className="sm:max-w-2xl">
      <SettingsTabs onDone={onClose} />
    </Modal>
  )
}

function SettingsTabs({ onDone }: { onDone: () => void }) {
  // 排法和下面的 sm: 一致，方向鍵才會跟畫面上的方向一樣
  const [vertical] = useState(() => window.matchMedia('(min-width: 640px)').matches)
  // keepMounted：切到別類再切回來，還沒儲存的內容要留著
  return (
    <Tabs.Root
      defaultValue="general"
      orientation={vertical ? 'vertical' : 'horizontal'}
      className="grid gap-5 sm:min-h-96 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6"
    >
      <Tabs.List
        aria-label="設定分類"
        className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 sm:flex sm:flex-col sm:rounded-none sm:border-r sm:bg-transparent sm:p-0 sm:pr-4"
      >
        {SECTIONS.map(({ value, label, Icon }) => (
          <Tabs.Tab
            key={value}
            value={value}
            className="flex h-9 items-center justify-center gap-2 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-active:bg-background data-active:font-medium data-active:text-foreground data-active:shadow-xs sm:justify-start sm:data-active:bg-muted sm:data-active:shadow-none"
          >
            <Icon className="size-4 shrink-0" />
            {label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      <div className="min-w-0">
        <Tabs.Panel value="general" keepMounted className="outline-none">
          <div className="grid gap-5">
            <DisplayName />
            <div className="border-t pt-5">
              <WeatherCity />
            </div>
          </div>
        </Tabs.Panel>
        <Tabs.Panel value="notifications" keepMounted className="outline-none">
          <NotificationSettings onDone={onDone} />
        </Tabs.Panel>
        <Tabs.Panel value="schedule" keepMounted className="outline-none">
          <ScheduleSettings onDone={onDone} />
        </Tabs.Panel>
      </div>
    </Tabs.Root>
  )
}

function ScheduleSettings({ onDone }: { onDone: () => void }) {
  const semester = useSemester()
  const days = useScheduleDays()
  // 表單只在一開始帶入目前的值，所以兩個都讀到才顯示
  if (semester.data !== undefined && days.data !== undefined) {
    return <ScheduleSettingsForm semester={semester.data} onDone={onDone} />
  }
  if (semester.isError || days.isError) {
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">讀不到課表設定</p>
        <Button
          variant="outline"
          onClick={() => {
            void semester.refetch()
            void days.refetch()
          }}
        >
          再試一次
        </Button>
      </div>
    )
  }
  return <p className="text-sm text-muted-foreground">載入中…</p>
}

/** 頭像旁邊的名字：整個帳號共用 */
function DisplayName() {
  const { data: saved, isError, refetch } = useDisplayName()
  const email = useMe().data?.user?.email ?? ''
  const save = useSetDisplayName()
  // null：還沒改過，顯示已經存的
  const [draft, setDraft] = useState<string | null>(null)
  if (saved === undefined) {
    if (!isError) return <p className="text-sm text-muted-foreground">載入中…</p>
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">讀不到名字</p>
        <Button variant="outline" onClick={() => refetch()}>
          再試一次
        </Button>
      </div>
    )
  }
  const value = draft ?? saved

  function submit(e: FormEvent) {
    e.preventDefault()
    save.mutate(value, {
      onSuccess: () => {
        setDraft(null)
        showSuccess('已儲存名字')
      },
    })
  }

  return (
    <form onSubmit={submit}>
      <Field label="名字" group>
        <div className="flex items-center gap-2">
          <Input
            aria-label="名字"
            autoComplete="nickname"
            maxLength={30}
            placeholder={email.split('@')[0]}
            value={value}
            disabled={save.isPending}
            onChange={(e) => setDraft(e.target.value)}
            className="h-10 min-w-0 flex-1"
          />
          <Button type="submit" className="h-10" disabled={save.isPending || value.trim() === saved}>
            儲存
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">顯示在頭像旁邊。留空就用 email 的 @ 前面。</p>
      </Field>
    </form>
  )
}

const AUTO = 'auto'
const CITY_CHOICES = [{ value: AUTO, label: '自動偵測' }, ...CITIES.map((c) => ({ value: c.id, label: c.name }))]

/** 「今天」的圖示看哪裡的天氣：整個帳號共用，選了馬上生效 */
function WeatherCity() {
  const { data, isError, refetch } = useWeatherCity()
  const save = useSetWeatherCity()
  if (isError && !data) {
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">讀不到天氣設定</p>
        <Button variant="outline" onClick={() => refetch()}>
          再試一次
        </Button>
      </div>
    )
  }
  if (!data) return <p className="text-sm text-muted-foreground">載入中…</p>
  return (
    <Field label="天氣城市" group>
      <ChoiceCombobox
        label="天氣城市"
        items={CITY_CHOICES}
        value={data.city ?? AUTO}
        onChange={(value) => save.mutate(value === AUTO ? null : value)}
        empty="找不到這個城市"
      />
      <p className="text-sm text-muted-foreground">「今天」的圖示會跟著這裡的天氣換。自動偵測是依網路位置推估，不準的話可以自己選。</p>
    </Field>
  )
}

function NotificationSettings({ onDone }: { onDone: () => void }) {
  const { data, isError, refetch } = useNotifications()
  if (isError) {
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">讀不到通知設定</p>
        <Button variant="outline" onClick={() => refetch()}>
          再試一次
        </Button>
      </div>
    )
  }
  if (!data) return <p className="text-sm text-muted-foreground">載入中…</p>
  return (
    <div className="grid gap-5">
      <DeviceSwitch publicKey={data.publicKey} endpoint={data.endpoint} />
      <TimesForm saved={data.times} onDone={onDone} />
    </div>
  )
}

/** 這台裝置要不要收通知，按了馬上生效 */
function DeviceSwitch({ publicKey, endpoint }: { publicKey: string | null; endpoint: string | null }) {
  const ids = { label: useId(), hint: useId() }
  const { toggle, test } = useNotificationMutations()
  const on = endpoint !== null
  const blocked = pushSupported && Notification.permission === 'denied'

  const hint = !pushSupported
    ? '這個瀏覽器不支援通知，請改用 Chrome'
    : !publicKey
      ? '伺服器還沒設定通知金鑰（VAPID_KEY）'
      : blocked
        ? '通知被瀏覽器擋住了。請到瀏覽器的網站設定，把這個網站的「通知」改成允許，再重新整理'
        : '每天在下面的時段，通知你今天要做的事。手機和電腦要各自開啟'

  return (
    <section className="grid gap-3">
      <div className="flex items-start gap-4">
        <div className="grid min-w-0 flex-1 gap-1">
          <span id={ids.label} className="text-sm font-medium">
            在這台裝置接收通知
          </span>
          <p id={ids.hint} className="text-sm text-muted-foreground">
            {hint}
          </p>
        </div>
        <Switch
          aria-labelledby={ids.label}
          aria-describedby={ids.hint}
          checked={on}
          disabled={toggle.isPending || (!on && (!pushSupported || !publicKey || blocked))}
          onCheckedChange={(next) => toggle.mutate(next ? publicKey : null)}
        />
      </div>
      {endpoint && (
        <Button
          type="button"
          variant="outline"
          className="justify-self-start"
          disabled={test.isPending}
          onClick={() => test.mutate(endpoint, { onSuccess: () => showSuccess('已送出，等一下就會收到') })}
        >
          傳送測試通知
        </Button>
      )}
    </section>
  )
}

/** 通知時段：整個帳號共用 */
function TimesForm({ saved, onDone }: { saved: string[]; onDone: () => void }) {
  // 用 id 當 key，刪掉中間一個時其他輸入框才不會換位子
  const [rows, setRows] = useState(() => saved.map((time, id) => ({ id, time })))
  const { saveTimes } = useNotificationMutations()

  function submit(e: FormEvent) {
    e.preventDefault()
    saveTimes.mutate(
      rows.map((r) => r.time),
      {
        onSuccess: () => {
          showSuccess('已儲存通知時段')
          onDone()
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-5 border-t pt-5">
      <Field label="每天通知的時段" group>
        {rows.map((row, i) => (
          <div key={row.id} className="flex items-center gap-2">
            <Input
              type="time"
              required
              aria-label={`時段 ${i + 1}`}
              value={row.time}
              onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, time: e.target.value } : r)))}
              className="h-10"
            />
            {rows.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-10"
                aria-label={`刪除時段 ${i + 1}`}
                onClick={() => setRows(rows.filter((r) => r.id !== row.id))}
              >
                <XIcon />
              </Button>
            )}
          </div>
        ))}
        {rows.length < MAX_REMINDER_TIMES && (
          <Button
            type="button"
            variant="outline"
            className="h-10"
            onClick={() => setRows([...rows, { id: Math.max(...rows.map((r) => r.id)) + 1, time: '' }])}
          >
            <PlusIcon />
            新增時段
          </Button>
        )}
        <p className="text-sm text-muted-foreground">當天沒有要做的事就不會通知。</p>
      </Field>

      <FormActions>
        <div className="flex-1" />
        <Button type="button" variant="ghost" onClick={onDone}>
          取消
        </Button>
        <Button type="submit" disabled={saveTimes.isPending}>
          儲存
        </Button>
      </FormActions>
    </form>
  )
}
