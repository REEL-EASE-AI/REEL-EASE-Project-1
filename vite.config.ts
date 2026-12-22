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
    // The send-reminders function (it runs on Deno) imports web-push with an npm: address that only Deno understands; the tests give it a stand-in.
    alias: { 'npm:web-push@3.6.7': '/tests/stubs/web-push.ts' },
    // The tests run the demo backend. Without this they would read the real project's address from .env.local and talk to it.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
    // Sign-up and password tests walk whole flows; under parallel load they can pass 5s.
    testTimeout: 20000,
  },
})
