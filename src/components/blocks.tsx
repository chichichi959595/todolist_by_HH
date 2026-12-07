import { ArrowRightIcon, ChevronRightIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

/** 手機上放大的那幾張：第一張實心深色、第二張淺灰，角落各有一個淡淡的裝飾形狀 */
const FEATURED = [
  {
    card: 'max-[759px]:bg-primary max-[759px]:text-primary-foreground max-[759px]:hover:bg-primary/90',
    ring: 'max-[759px]:ring-primary',
    shape: 'right-[-1.5rem] top-[-1.5rem] size-28 rotate-12 rounded-3xl',
  },
  {
    card: 'max-[759px]:bg-muted max-[759px]:text-foreground max-[759px]:hover:bg-muted/80',
    ring: 'max-[759px]:ring-foreground',
    shape: 'right-[-2rem] bottom-[-2rem] size-36 rounded-full',
  },
]

/**
 * 今天頁上方的統計卡，只放真實資料；按了切換下面顯示的清單，選中的那張加上 primary 外框。
 * 手機上前 featured 張改成整排的大卡片，其他的照舊三個一排
 */
export function FactCushions({
  items,
  selected,
  featured = 0,
}: {
  items: { label: string; value: ReactNode; onClick: () => void }[]
  selected?: string
  featured?: number
}) {
  return (
    <div className="mt-5 grid grid-cols-3 gap-3 min-[760px]:grid-cols-5">
      {items.map((item, i) => {
        const on = selected === item.label
        const big = i < featured ? FEATURED[i % FEATURED.length] : null
        if (big) {
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              aria-pressed={on}
              className={cn(
                // 只有手機（< 760px，跟五欄的斷點一樣）長這樣，寬螢幕跟其他張一樣
                'flex flex-col items-start gap-1.5 rounded-xl border bg-card px-3 py-3.5 text-left text-card-foreground shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50',
                'max-[759px]:relative max-[759px]:col-span-3 max-[759px]:h-32 max-[759px]:justify-end max-[759px]:overflow-hidden max-[759px]:rounded-2xl max-[759px]:border-0 max-[759px]:p-5 max-[759px]:shadow-md max-[759px]:transition-transform max-[759px]:active:scale-[0.98]',
                big.card,
                on && 'border-primary ring-1 ring-primary',
                on && ['max-[759px]:ring-2 max-[759px]:ring-offset-2 max-[759px]:ring-offset-background', big.ring],
              )}
            >
              <span aria-hidden="true" className={cn('absolute hidden bg-current opacity-10 max-[759px]:block', big.shape)} />
              <span className="relative text-sm text-muted-foreground max-[759px]:order-2 max-[759px]:text-xs max-[759px]:font-semibold max-[759px]:tracking-widest max-[759px]:text-current max-[759px]:opacity-75">
                {item.label}
              </span>
              <span className="relative text-2xl leading-none font-semibold tracking-tight tabular-nums max-[759px]:text-5xl max-[759px]:font-extrabold">
                {item.value}
              </span>
              <ArrowRightIcon aria-hidden="true" className="absolute top-5 right-5 hidden size-5 opacity-50 max-[759px]:block" />
            </button>
          )
        }
        return (
          <button
            key={item.label}
            type="button"
            onClick={item.onClick}
            aria-pressed={on}
            className={cn(
              'flex flex-col items-start gap-1.5 rounded-xl border bg-card px-3 py-3.5 text-left text-card-foreground shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50',
              on && 'border-primary ring-1 ring-primary',
            )}
          >
            <span className="text-sm text-muted-foreground">{item.label}</span>
            <span className="text-2xl leading-none font-semibold tracking-tight tabular-nums">{item.value}</span>
          </button>
        )
      })}
    </div>
  )
}

/** 收合區：shadcn Collapsible，箭頭轉向表示開關 */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Collapsible className="mt-6">
      <CollapsibleTrigger render={<Button variant="ghost" size="sm" className="group -ml-2 text-muted-foreground" />}>
        <ChevronRightIcon className="transition-transform group-data-panel-open:rotate-90" />
        {title}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2">{children}</CollapsibleContent>
    </Collapsible>
  )
}
