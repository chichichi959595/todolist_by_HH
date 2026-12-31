import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { computeHabitStats } from '../../shared/habits'
import type {
  CategoryCreateInput,
  CategoryUpdateInput,
  CourseCreateInput,
  CourseUpdateInput,
  HabitCreateInput,
  HabitUpdateInput,
  TaskCreateInput,
  TaskUpdateInput,
} from '../../shared/schemas'
import type { HabitWithStats, Semester, Task } from '../../shared/types'
import { api } from './api'
import { todayStr } from './date'
import { fetchWeather } from './weather'

const TASKS = ['tasks'] as const
const HABITS = ['habits'] as const
const COURSES = ['courses'] as const
const SEMESTER = ['settings', 'semester'] as const
const CATEGORIES = ['categories'] as const
const WEATHER = ['weather'] as const
const DISPLAY_NAME = ['settings', 'displayName'] as const
const WEATHER_CITY = ['settings', 'weatherCity'] as const
const SCHEDULE_DAYS = ['settings', 'scheduleDays'] as const

export function useTodayTasks(date: string) {
  return useQuery({ queryKey: [...TASKS, 'today', date], queryFn: () => api.tasksToday(date) })
}

export function useRangeTasks(range: { from: string; to: string } | null) {
  return useQuery({
    queryKey: [...TASKS, 'range', range?.from, range?.to],
    queryFn: () => api.tasksInRange(range!.from, range!.to),
    enabled: range !== null,
    placeholderData: keepPreviousData,
  })
}

/** categoryId 是 null 就是沒有分類的任務 */
export function useCategoryTasks(categoryId: number | null) {
  return useQuery({ queryKey: [...TASKS, 'category', categoryId], queryFn: () => api.tasksInCategory(categoryId) })
}

/** 每個分類沒完成的任務數。放在 TASKS 底下，任務一有變動就跟著重抓；裡面沒有 id，樂觀更新不會改到它 */
export function useOpenTaskCounts() {
  return useQuery({ queryKey: [...TASKS, 'counts'], queryFn: api.openTaskCounts })
}

export function useHabits(today: string) {
  return useQuery({ queryKey: [...HABITS, today], queryFn: () => api.habits(today) })
}

export function useTaskMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: TASKS })

  const create = useMutation({ mutationFn: api.createTask, onSettled: invalidate })

  // 樂觀更新：先改畫面，失敗再還原
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: TaskUpdateInput }) => api.updateTask(id, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: TASKS })
      const snapshot = qc.getQueriesData<Task[]>({ queryKey: TASKS })
      qc.setQueriesData<Task[]>({ queryKey: TASKS }, (old) =>
        old?.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      )
      return { snapshot }
    },
    onError: (_err, _vars, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: invalidate,
  })

  const remove = useMutation({
    mutationFn: api.deleteTask,
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey: TASKS })
      const snapshot = qc.getQueriesData<Task[]>({ queryKey: TASKS })
      qc.setQueriesData<Task[]>({ queryKey: TASKS }, (old) => old?.filter((t) => t.id !== id))
      return { snapshot }
    },
    onError: (_err, _id, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: invalidate,
  })

  return { create, update, remove }
}

/** 一次新增好幾個任務。照順序一個一個存，清單的順序才會跟打的一樣；每存好一個就呼叫 onCreated */
export function useCreateTasks() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ inputs, onCreated }: { inputs: TaskCreateInput[]; onCreated: (index: number) => void }) => {
      for (const [i, input] of inputs.entries()) {
        await api.createTask(input)
        onCreated(i)
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: TASKS }),
  })
}

export function useHabitMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: HABITS })

  const create = useMutation({
    mutationFn: (input: HabitCreateInput) => api.createHabit(input),
    onSettled: invalidate,
  })
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: HabitUpdateInput }) => api.updateHabit(id, patch),
    onSettled: invalidate,
  })
  const remove = useMutation({ mutationFn: api.deleteHabit, onSettled: invalidate })

  const toggle = useMutation({
    mutationFn: ({ id, date, done }: { id: number; date: string; done: boolean }) =>
      done ? api.checkHabit(id, date) : api.uncheckHabit(id, date),
    onMutate: async ({ id, date, done }) => {
      await qc.cancelQueries({ queryKey: HABITS })
      const snapshot = qc.getQueriesData<HabitWithStats[]>({ queryKey: HABITS })
      const today = todayStr()
      qc.setQueriesData<HabitWithStats[]>({ queryKey: HABITS }, (old) =>
        old?.map((h) => {
          if (h.id !== id) return h
          const logs = done ? [...new Set([...h.logs, date])].sort() : h.logs.filter((d) => d !== date)
          return { ...h, logs, ...computeHabitStats(h, logs, today) }
        }),
      )
      return { snapshot }
    },
    onError: (_err, _vars, ctx) => ctx?.snapshot.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: invalidate,
  })

  return { create, update, remove, toggle }
}

export function useCourses() {
  return useQuery({ queryKey: COURSES, queryFn: api.courses })
}

export function useCourseMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: COURSES })

  const create = useMutation({ mutationFn: (input: CourseCreateInput) => api.createCourse(input), onSettled: invalidate })
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: CourseUpdateInput }) => api.updateCourse(id, patch),
    onSettled: invalidate,
  })
  const remove = useMutation({ mutationFn: api.deleteCourse, onSettled: invalidate })

  return { create, update, remove }
}

export function useSemester() {
  return useQuery({ queryKey: SEMESTER, queryFn: api.semester })
}

/** 存學期；後端會順便更新跟著舊學期的課程，所以課程也要重抓 */
export function useSetSemester() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (semester: Semester) => api.setSemester(semester),
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: SEMESTER }), qc.invalidateQueries({ queryKey: COURSES })]),
  })
}

export function useCategories() {
  return useQuery({ queryKey: CATEGORIES, queryFn: api.categories })
}

export function useCategoryMutations() {
  const qc = useQueryClient()
  const invalidate = () => qc.invalidateQueries({ queryKey: CATEGORIES })

  const create = useMutation({ mutationFn: (input: CategoryCreateInput) => api.createCategory(input), onSettled: invalidate })
  const update = useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: CategoryUpdateInput }) => api.updateCategory(id, patch),
    onSettled: invalidate,
  })
  // 刪掉分類時裡面的任務會一起刪掉，任務也要重抓
  const remove = useMutation({
    mutationFn: api.deleteCategory,
    onSettled: () => Promise.all([invalidate(), qc.invalidateQueries({ queryKey: TASKS })]),
  })

  return { create, update, remove }
}

/** 現在的天氣，每半小時更新；只拿來換圖示，查不到就算了，不跳錯誤提示 */
export function useWeather() {
  return useQuery({
    queryKey: WEATHER,
    queryFn: async () => {
      const location = await api.location()
      return location && fetchWeather(location)
    },
    staleTime: 30 * 60_000,
    refetchInterval: 30 * 60_000,
    meta: { silent: true },
  })
}

/** 頭像旁邊的名字；空字串是沒設定 */
export function useDisplayName() {
  return useQuery({ queryKey: DISPLAY_NAME, queryFn: api.displayName, select: (d) => d.name })
}

export function useSetDisplayName() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.setDisplayName,
    onSuccess: async (saved) => {
      // 正在重抓的舊名字不能蓋掉剛存的
      await qc.cancelQueries({ queryKey: DISPLAY_NAME })
      qc.setQueryData(DISPLAY_NAME, saved)
    },
  })
}

/** 看哪個城市的天氣；city 是 null 就是自動偵測 */
export function useWeatherCity() {
  return useQuery({ queryKey: WEATHER_CITY, queryFn: api.weatherCity })
}

/** 存好城市後馬上重查天氣，圖示才會跟著換 */
export function useSetWeatherCity() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.setWeatherCity,
    // 連續改好幾次時照順序存，最後選的才算數
    scope: { id: 'weatherCity' },
    onMutate: async (city) => {
      await qc.cancelQueries({ queryKey: WEATHER_CITY })
      qc.setQueryData(WEATHER_CITY, { city })
    },
    onSettled: () =>
      Promise.all([qc.invalidateQueries({ queryKey: WEATHER_CITY }), qc.invalidateQueries({ queryKey: WEATHER })]),
  })
}

/** 課表要顯示哪幾天（bitmask，bit 0 = 星期日） */
export function useScheduleDays() {
  return useQuery({ queryKey: SCHEDULE_DAYS, queryFn: api.scheduleDays, select: (d) => d.weekdays })
}

export function useSetScheduleDays() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: api.setScheduleDays,
    onMutate: (weekdays) => qc.setQueryData(SCHEDULE_DAYS, { weekdays }),
    onSettled: () => qc.invalidateQueries({ queryKey: SCHEDULE_DAYS }),
  })
}
