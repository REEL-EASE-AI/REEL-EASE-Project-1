/**
 * Stands in for `npm:web-push` (an import only Deno understands) when the send-reminders function is run under Vitest. The tests
 * replace it with `vi.mock`; if one forgets to, this refuses to pretend to send anything.
 */
const refuse = () => { throw new Error('web-push was not mocked') }
export default { setVapidDetails: refuse, sendNotification: refuse }
