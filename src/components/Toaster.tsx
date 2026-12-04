import { toast } from 'sonner'
export { Toaster } from '@/components/ui/sonner'

/** 給 mutation 失敗等地方用的提示 */
export function showToast(message: string) {
  toast(message)
}

/** 成功提示（打勾圖示），兩秒後自己消失 */
export function showSuccess(message: string) {
  toast.success(message, { duration: 2000 })
}
