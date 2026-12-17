/**
 * The assistant's name. It is fixed: it is ORA for everyone, and it cannot be renamed. The voice call listens for it,
 * the chat is headed by it, and the server's instructions to the model use it.
 */
export const TWIN = { name: 'ORA' } as const

/** Its picture: the name, in letters, on the brand colour. The same for everyone; it cannot be changed. */
export function TwinAvatar({ size = 36 }: { size?: number }) {
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.3 }}
      className="grid shrink-0 place-items-center rounded-full bg-accent font-semibold tracking-wide text-white">{TWIN.name}</span>
  )
}
