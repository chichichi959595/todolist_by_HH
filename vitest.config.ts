import { defineConfig } from 'vitest/config'

// 跟 vite.config.ts 分開：測試在 Node 跑，不需要 Cloudflare、Tailwind 的 plugin
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
})
