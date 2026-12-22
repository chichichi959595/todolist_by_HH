import { useSyncExternalStore } from 'react'
import { todayStr } from './date'

function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, 30_000)
  // 手機切到背景時計時器會停，回到畫面上馬上再看一次
  document.addEventListener('visibilitychange', onChange)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

/** 今天的日期 'YYYY-MM-DD'；App 開著跨過午夜時會自己換成新的一天（日期沒變就不會重畫） */
export const useToday = () => useSyncExternalStore(subscribe, todayStr)
