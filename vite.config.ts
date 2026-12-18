/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { oraDevServer } from './server/oraDev'

export default defineConfig({
  // oraDevServer adds Taskflo AI (ORA) to demo mode on this computer: it reads the model keys from .env.local, on the server side only.
  plugins: [react(), oraDevServer()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    css: false,
    // Sign-up and password tests walk whole flows; under parallel load they can pass 5s.
    testTimeout: 20000,
  },
})
