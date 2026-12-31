/** 分類可以選的圖示。資料庫存的是這裡的名字，所以只能往後加，不要改名或刪掉用過的；圖在 src/components/CategoryIcon.tsx */
export const CATEGORY_ICONS = [
  'folder', 'house', 'star', 'book', 'school', 'briefcase', 'notes', 'message', 'news',
  'code', 'braces', 'terminal', 'branch', 'network', 'tools', 'compass', 'palette', 'idea',
  'camera', 'video', 'music', 'mic', 'game', 'dumbbell', 'health', 'food', 'coffee',
  'cart', 'wallet', 'gift', 'plane', 'car', 'people', 'pet', 'leaf', 'heart',
] as const

export type CategoryIconName = (typeof CATEGORY_ICONS)[number]
