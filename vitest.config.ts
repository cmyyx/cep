import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'scripts/**/*.test.ts'],
    testTimeout: 15_000,
    // 5.0 起默认就是 true（每个用例前清空 mock 的调用记录）。这里显式写死，
    // 免得上游以后再改默认值时，用例之间悄悄开始共享调用历史。
    clearMocks: true,
  },
})
