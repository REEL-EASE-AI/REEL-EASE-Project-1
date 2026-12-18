// Adds Taskflo AI (ORA) to demo mode, on this computer. See oraHandler.ts for what the endpoint does and who it answers.

import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { loadEnv } from 'vite'
import { checkKeys, pickProviders } from '../supabase/functions/_shared/brain'
import { createOraHandler, type Req, type Res } from './oraHandler'

/** The Vite plugin: adds the endpoint to `vite` (dev) and `vite preview`. It adds nothing to a production build. */
export function oraDevServer(): Plugin {
  let env: Record<string, string> = {}
  let handle: ReturnType<typeof createOraHandler> | null = null
  const attach = (server: ViteDevServer | PreviewServer, say: (m: string) => void) => {
    handle ??= createOraHandler({ env: (k) => env[k], onStep: (s) => say(`Taskflo AI (ORA): ${s.provider} ${s.model} ${(s.ms / 1000).toFixed(1)}s${s.tools.length ? ` (asked for ${s.tools.join(', ')})` : ''}`) })
    const h = handle
    const { usable, truncated } = pickProviders((k) => env[k])
    say(usable.length
      ? `Taskflo AI (ORA): answering with ${usable.map((p) => `${p.name} (${p.model})`).join(', ')}`
      : 'Taskflo AI (ORA): no model key found, so demo mode uses the basic helper. Put OPENAI_API_KEY, GEMINI_API_KEY or ANTHROPIC_API_KEY in .env.local')
    // Find out now, not with the first message, which keys the providers turn down: that message would otherwise wait for the refusal.
    if (usable.length) void checkKeys(usable).then((names) => { for (const n of names) say(`Taskflo AI (ORA): ${n} turned down its key, so it is not used. Check it in .env.local`) })
    for (const t of truncated) say(`Taskflo AI (ORA): the ${t} key looks cut short (it contains "..."), so it is not used. Paste the whole key`)
    server.middlewares.use((req, res, next) => { void h(req as unknown as Req, res as unknown as Res).then((done) => { if (!done) next() }) })
  }
  return {
    name: 'taskflo-ora-dev',
    apply: (_config, { command }) => command === 'serve',
    configResolved(config) { env = loadEnv(config.mode, config.envDir || config.root, '') },
    configureServer(server) { attach(server, (m) => server.config.logger.info(m)) },
    configurePreviewServer(server) { attach(server, (m) => server.config.logger.info(m)) },
  }
}
