import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { useDisplayName } from '../lib/queries'
import { useLogout, useMe } from './AuthGate'
import { LogOutIcon, SettingsIcon, UserIcon } from './icons'
import { FormActions, Modal } from './Modal'
import { SettingsDialog } from './SettingsDialog'

/** 側邊欄（手機是分類抽屜）最下面的頭像和名字：點開是個人檔案和設定 */
export function AccountMenu() {
  const { data } = useMe()
  const displayName = useDisplayName()
  const [dialog, setDialog] = useState<'profile' | 'settings' | null>(null)
  const email = data?.user?.email
  if (!email) return null
  // 沒設定名字就用 email 的 @ 前面；還在讀的時候先空著，才不會閃一下別的名字
  const name = displayName.isPending ? '' : displayName.data || email.split('@')[0]
  return (
    <div className="-mb-1.5 mt-2 border-t border-sidebar-border pt-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`帳號：${name}（${email}）`}
          title={email}
          className="flex h-11 w-full items-center gap-2.5 rounded-xl px-1.5 text-left transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:bg-muted"
        >
          <Avatar name={name || email} className="size-9 text-sm" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top">
          <DropdownMenuItem onClick={() => setDialog('profile')}>
            <UserIcon />
            個人檔案
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog('settings')}>
            <SettingsIcon />
            設定
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ProfileDialog open={dialog === 'profile'} onClose={() => setDialog(null)} name={name} email={email} />
      <SettingsDialog open={dialog === 'settings'} onClose={() => setDialog(null)} />
    </div>
  )
}

/** 沒有照片，用名字的第一個字 */
function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-foreground font-semibold text-background uppercase',
        className,
      )}
    >
      {[...name][0]}
    </span>
  )
}

/** 目前登入的帳號，和登出 */
function ProfileDialog({
  open,
  onClose,
  name,
  email,
}: {
  open: boolean
  onClose: () => void
  name: string
  email: string
}) {
  const logout = useLogout()
  // 登出後要重新輸入密碼，先問一次
  const [confirming, setConfirming] = useState(false)
  return (
    <Modal open={open} onClose={onClose} title="個人檔案">
      <div className="flex items-center gap-4 py-2">
        <Avatar name={name || email} className="size-14 text-xl" />
        <div className="grid min-w-0 gap-1">
          <span className="text-base font-medium break-words">{name}</span>
          <span className="text-sm break-all text-muted-foreground">{email}</span>
        </div>
      </div>
      <div className="border-t pt-4">
        <Button variant="outline" onClick={() => setConfirming(true)}>
          <LogOutIcon />
          登出
        </Button>
      </div>

      <Modal open={confirming} onClose={() => setConfirming(false)} title="確定要登出嗎？">
        <p className="text-sm text-muted-foreground">登出後要重新輸入帳號密碼才能再登入，這台裝置也不會再收到通知。</p>
        <FormActions>
          <div className="flex-1" />
          <Button variant="ghost" autoFocus onClick={() => setConfirming(false)}>
            取消
          </Button>
          <Button
            variant="destructive"
            disabled={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSettled: () => setConfirming(false) })}
          >
            登出
          </Button>
        </FormActions>
      </Modal>
    </Modal>
  )
}
