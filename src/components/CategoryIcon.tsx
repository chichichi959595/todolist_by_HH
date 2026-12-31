import {
  BookOpenIcon,
  BracesIcon,
  BriefcaseIcon,
  CameraIcon,
  CarIcon,
  ClapperboardIcon,
  CodeIcon,
  CoffeeIcon,
  DraftingCompassIcon,
  DumbbellIcon,
  FolderIcon,
  Gamepad2Icon,
  GiftIcon,
  GitBranchIcon,
  GraduationCapIcon,
  HeartIcon,
  HeartPulseIcon,
  HouseIcon,
  LeafIcon,
  LightbulbIcon,
  MessageSquareTextIcon,
  MicIcon,
  MusicIcon,
  NetworkIcon,
  NewspaperIcon,
  NotebookPenIcon,
  PaletteIcon,
  PawPrintIcon,
  PlaneIcon,
  ShoppingCartIcon,
  StarIcon,
  TerminalIcon,
  UsersIcon,
  UtensilsIcon,
  WalletIcon,
  WrenchIcon,
  type LucideIcon,
  type LucideProps,
} from 'lucide-react'
import { CATEGORY_ICONS, type CategoryIconName } from '../../shared/categoryIcons'
import { cn } from '@/lib/utils'

const ICONS: Record<CategoryIconName, { Icon: LucideIcon; label: string }> = {
  folder: { Icon: FolderIcon, label: '資料夾' },
  house: { Icon: HouseIcon, label: '家' },
  star: { Icon: StarIcon, label: '星星' },
  book: { Icon: BookOpenIcon, label: '書' },
  school: { Icon: GraduationCapIcon, label: '學校' },
  briefcase: { Icon: BriefcaseIcon, label: '工作' },
  notes: { Icon: NotebookPenIcon, label: '筆記' },
  message: { Icon: MessageSquareTextIcon, label: '訊息' },
  news: { Icon: NewspaperIcon, label: '文章' },
  code: { Icon: CodeIcon, label: '程式碼' },
  braces: { Icon: BracesIcon, label: '大括號' },
  terminal: { Icon: TerminalIcon, label: '終端機' },
  branch: { Icon: GitBranchIcon, label: '分支' },
  network: { Icon: NetworkIcon, label: '網路' },
  tools: { Icon: WrenchIcon, label: '工具' },
  compass: { Icon: DraftingCompassIcon, label: '圓規' },
  palette: { Icon: PaletteIcon, label: '調色盤' },
  idea: { Icon: LightbulbIcon, label: '點子' },
  camera: { Icon: CameraIcon, label: '相機' },
  video: { Icon: ClapperboardIcon, label: '影片' },
  music: { Icon: MusicIcon, label: '音樂' },
  mic: { Icon: MicIcon, label: '麥克風' },
  game: { Icon: Gamepad2Icon, label: '遊戲' },
  dumbbell: { Icon: DumbbellIcon, label: '運動' },
  health: { Icon: HeartPulseIcon, label: '健康' },
  food: { Icon: UtensilsIcon, label: '吃飯' },
  coffee: { Icon: CoffeeIcon, label: '咖啡' },
  cart: { Icon: ShoppingCartIcon, label: '購物' },
  wallet: { Icon: WalletIcon, label: '錢包' },
  gift: { Icon: GiftIcon, label: '禮物' },
  plane: { Icon: PlaneIcon, label: '旅行' },
  car: { Icon: CarIcon, label: '車' },
  people: { Icon: UsersIcon, label: '朋友' },
  pet: { Icon: PawPrintIcon, label: '寵物' },
  leaf: { Icon: LeafIcon, label: '植物' },
  heart: { Icon: HeartIcon, label: '愛心' },
}

/** 分類的圖示；裝置上存著的舊資料可能還沒有 icon，先用資料夾 */
export function CategoryIcon({ name, ...props }: { name: CategoryIconName | undefined } & LucideProps) {
  const { Icon } = ICONS[name ?? 'folder'] ?? ICONS.folder
  return <Icon aria-hidden="true" {...props} />
}

/** 圖示選擇：一格一個，選到的那個用分類的顏色 */
export function IconPicker({
  value,
  color,
  onChange,
}: {
  value: CategoryIconName
  color: string
  onChange: (icon: CategoryIconName) => void
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(2.25rem,1fr))] gap-1">
      {CATEGORY_ICONS.map((name) => {
        const selected = name === value
        return (
          <button
            key={name}
            type="button"
            onClick={() => onChange(name)}
            aria-label={ICONS[name].label}
            title={ICONS[name].label}
            aria-pressed={selected}
            className={cn(
              'grid h-9 place-items-center rounded-lg outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
              selected ? 'bg-muted ring-2 ring-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
            style={selected ? { color } : undefined}
          >
            <CategoryIcon name={name} className="size-5" />
          </button>
        )
      })}
    </div>
  )
}
