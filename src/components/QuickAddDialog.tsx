import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useCreateTasks } from '../lib/queries'
import { FormActions, Modal } from './Modal'
import { showSuccess } from './Toaster'

interface QuickAddDialogProps {
  open: boolean
  onClose: () => void
  /** 任務排在哪一天（全天） */
  date: string
}

/** 一次列好幾件事：每格一個任務，Tab 或 Enter 往下多一格 */
export function QuickAddDialog({ open, onClose, date }: QuickAddDialogProps) {
  const [saving, setSaving] = useState(false)
  return (
    // 存到一半先不讓它關掉，失敗時沒存到的那幾格才留得住
    <Modal open={open} onClose={() => !saving && onClose()} title="快速新增 · 今天">
      <QuickAddForm date={date} saving={saving} setSaving={setSaving} onDone={onClose} />
    </Modal>
  )
}

function QuickAddForm({
  date,
  saving,
  setSaving,
  onDone,
}: {
  date: string
  saving: boolean
  setSaving: (v: boolean) => void
  onDone: () => void
}) {
  const createTasks = useCreateTasks()
  const nextId = useRef(1)
  const [rows, setRows] = useState([{ id: 0, title: '' }])
  const formRef = useRef<HTMLFormElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const filled = rows.filter((r) => r.title.trim() !== '')

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>, index: number) {
    const isTab = e.key === 'Tab' && !e.shiftKey
    if (e.key !== 'Enter' && !isTab) return
    // 注音選字時的 Enter 是在確認字，不是要換格；舊版 Safari 沒有 isComposing，要看 keyCode 229
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      formRef.current?.requestSubmit()
      return
    }

    const last = index === rows.length - 1
    if (last && rows[index].title.trim() === '') {
      // 最後一格是空的就不再加；Tab 跳到「新增」（還不能按時照瀏覽器原本的順序走）
      if (e.key === 'Enter') e.preventDefault()
      else if (filled.length > 0) {
        e.preventDefault()
        submitRef.current?.focus()
      }
      return
    }
    e.preventDefault()
    if (saving) return
    // 新的那格靠 autoFocus 拿到游標
    if (last) setRows([...rows, { id: nextId.current++, title: '' }])
    else formRef.current?.querySelectorAll('input')[index + 1]?.focus()
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving || filled.length === 0) return
    setSaving(true)
    const saved = new Set<number>()
    try {
      await createTasks.mutateAsync({
        inputs: filled.map((r) => ({ title: r.title.trim(), date })),
        onCreated: (i) => saved.add(filled[i].id),
      })
      showSuccess(`已新增 ${filled.length} 項任務`)
      onDone()
    } catch {
      // 錯誤提示由 main.tsx 統一跳；已經存好的拿掉，再按一次才不會重複新增
      setRows((prev) => prev.filter((r) => !saved.has(r.id)))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        {rows.map((row, i) => (
          <Input
            key={row.id}
            autoFocus
            value={row.title}
            onChange={(e) => setRows(rows.map((r) => (r.id === row.id ? { ...r, title: e.target.value } : r)))}
            onKeyDown={(e) => handleKeyDown(e, i)}
            readOnly={saving}
            placeholder={i === 0 ? '今天要做什麼？' : '還有呢？'}
            maxLength={200}
            // 不指定的話，手機鍵盤可能變成「下一個」，按了不會送出 Enter
            enterKeyHint="enter"
            autoComplete="off"
            aria-label={`第 ${i + 1} 項`}
            className="h-10 text-base"
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        按 <span className="max-md:hidden">Tab 或 </span>Enter 往下加一格
      </p>
      <FormActions>
        <div className="flex-1" />
        <Button type="button" variant="ghost" onClick={onDone} disabled={saving}>
          取消
        </Button>
        <Button ref={submitRef} type="submit" disabled={saving || filled.length === 0}>
          {saving ? '新增中…' : filled.length > 0 ? `新增 ${filled.length} 項` : '新增'}
        </Button>
      </FormActions>
    </form>
  )
}
