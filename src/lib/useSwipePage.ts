import { useRef, type MouseEvent, type PointerEvent } from 'react'
import { stillness } from './spring'

/** 手指移動超過幾 px 才判斷是左右滑、上下捲，還是只是點一下 */
const SLOP = 10
/** 滑超過寬度的幾成就換頁 */
const COMMIT_RATIO = 0.25
/** 沒滑那麼遠，但放開時夠快（px／ms）也換頁 */
const FLICK_SPEED = 0.3
const FLICK_WINDOW = 100

interface Drag {
  id: number
  el: HTMLElement
  x: number
  y: number
  swiping: boolean
  /** 最近一小段時間的位置，用來算放開時的速度 */
  trail: { x: number; t: number }[]
}

/**
 * 觸控左右滑換頁：內容跟著手指走，放開後舊的滑出去、新的接在後面滑進來；滑得不夠就彈回來。
 * 上下滑照樣捲頁面，靠 CSS 的 touch-action: pan-y。滑鼠不管。
 * @param selector 會跟著手指移動的元素；事件掛在包著它、大小一樣、不會動的外框上
 * @param onPage 往左滑是 1（下一頁），往右滑是 -1（上一頁）
 */
export function useSwipePage(enabled: boolean, selector: string, onPage: (dir: 1 | -1) => void) {
  const drag = useRef<Drag | null>(null)
  const swiped = useRef(false)

  function onPointerDown(e: PointerEvent<HTMLElement>) {
    swiped.current = false
    if (!enabled || e.pointerType === 'mouse' || !e.isPrimary) return
    // 不看手指按在誰身上：換頁動畫還沒跑完時，新的那頁還沒滑到手指底下
    const el = e.currentTarget.querySelector<HTMLElement>(selector)
    if (!el) return
    drag.current = {
      id: e.pointerId,
      el,
      x: e.clientX,
      y: e.clientY,
      swiping: false,
      trail: [{ x: e.clientX, t: e.timeStamp }],
    }
  }

  function onPointerMove(e: PointerEvent<HTMLElement>) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    const dx = e.clientX - d.x
    if (!d.swiping) {
      const dy = Math.abs(e.clientY - d.y)
      if (Math.max(Math.abs(dx), dy) < SLOP) return
      if (dy >= Math.abs(dx)) {
        drag.current = null
        return
      }
      d.swiping = true
      swiped.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      d.el.getAnimations().forEach((a) => a.cancel())
    }
    d.trail = [...d.trail.filter((p) => e.timeStamp - p.t < FLICK_WINDOW), { x: e.clientX, t: e.timeStamp }]
    d.el.style.transform = `translateX(${dx}px)`
  }

  function end(e: PointerEvent<HTMLElement>, cancelled: boolean) {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    drag.current = null
    if (!d.swiping) return

    const { el } = d
    const dx = e.clientX - d.x
    const width = el.offsetWidth
    const from = el.style.transform
    el.style.transform = ''

    const first = d.trail.find((p) => e.timeStamp - p.t < FLICK_WINDOW)
    const speed = first ? (e.clientX - first.x) / Math.max(e.timeStamp - first.t, 1) : 0
    const flicked = Math.abs(speed) > FLICK_SPEED && speed * dx > 0
    // 滑遠了又快速往回甩，是反悔
    const regret = Math.abs(speed) > FLICK_SPEED && speed * dx < 0
    const commit = !cancelled && !regret && (flicked || Math.abs(dx) > width * COMMIT_RATIO)
    const dir = dx < 0 ? 1 : -1

    if (stillness()) {
      if (commit) onPage(dir)
      return
    }
    if (!commit) {
      el.animate([{ transform: from }, { transform: 'none' }], { duration: 200, easing: 'ease-out' })
      return
    }
    // 放開的當下就換頁，舊的那頁留一份畫面陪著滑出去。等滑完才換的話，連續快滑時
    // 下一次手指已經按在舊元素上，元素一換掉瀏覽器就會取消那次觸控
    const old = el.cloneNode(true) as HTMLElement
    old.inert = true
    Object.assign(old.style, {
      position: 'absolute',
      top: `${el.offsetTop}px`,
      left: `${el.offsetLeft}px`,
      width: `${width}px`,
      height: `${el.offsetHeight}px`,
      pointerEvents: 'none',
    })
    el.after(old)
    // 複製出來的不會記得捲到哪
    old.scrollTop = el.scrollTop
    onPage(dir)
    const timing = { duration: 250, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    const leave = old.animate([{ transform: from }, { transform: `translateX(${-dir * width}px)` }], timing)
    leave.onfinish = leave.oncancel = () => old.remove()
    el.animate([{ transform: `translateX(${dx + dir * width}px)` }, { transform: 'none' }], timing)
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
    // 滑完放開不能算成點了某一天
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!swiped.current) return
      swiped.current = false
      e.preventDefault()
      e.stopPropagation()
    },
  }
}
