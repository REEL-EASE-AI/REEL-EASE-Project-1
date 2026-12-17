import { useEffect, useState } from 'react'
import { useStore } from '../../app/DataProvider'

export const DEFAULT_TWIN_NAME = 'TaskFlow AI'
export const TWIN_NAME_MAX = 40

/** What the user calls their assistant and the picture they gave it, with the defaults filled in. */
export function useTwin() {
  const { settings } = useStore()
  const chosen = settings.twin_name?.trim() ?? ''
  const custom = chosen !== '' && chosen !== DEFAULT_TWIN_NAME
  return { name: custom ? chosen : DEFAULT_TWIN_NAME, custom, avatar: settings.twin_avatar_url ?? null }
}

/** The assistant's picture, or its initials on the brand colour when it has none. */
export function TwinAvatar({ size = 36 }: { size?: number }) {
  const { name, custom, avatar } = useTwin()
  // A stored picture that cannot be drawn falls back to initials instead of a broken image.
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [avatar])

  if (avatar && !broken) {
    return (
      <img src={avatar} alt="" aria-hidden="true" width={size} height={size} draggable={false} onError={() => setBroken(true)}
        style={{ width: size, height: size }} className="shrink-0 rounded-full bg-raised object-cover" />
    )
  }
  const initials = custom ? name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]!.toUpperCase()).join('') || '?' : 'AI'
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.36 }}
      className="grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-white">{initials}</span>
  )
}
