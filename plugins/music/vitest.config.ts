import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))

// En enda SDK-stub för båda pluginen: Live TV:s. Den speglar appens SDK och
// hålls i takt där.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [resolve(__dirname, '..')] } },
  resolve: {
    dedupe: ['react', 'react-dom', '@testing-library/react'],
    alias: {
      '@/lib/plugin-sdk': resolve(__dirname, '../live-tv/src/__test-stubs__/plugin-sdk.ts'),
    },
  },
  test: {
    environment: 'happy-dom',
    globals: false,
    setupFiles: [resolve(__dirname, '../live-tv/src/__test-stubs__/setup.ts'), resolve(__dirname, 'runtime/__tests__/setup.ts')],
    include: ['runtime/**/*.test.{ts,tsx}', '../_shared/__tests__/plugin-presence.test.ts'],
  },
})
