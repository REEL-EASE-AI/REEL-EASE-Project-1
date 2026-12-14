import { useEffect, useState } from 'react'

/** The user's picture when they have set one, otherwise their initials on the brand colour. */
export function Avatar({ name, size = 40, src }: { name: string; size?: number; src?: string | null }) {
  // A stored picture that cannot be drawn falls back to initials instead of a broken image.
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [src])

  if (src && !broken) {
    return (
      <img src={src} alt="" aria-hidden="true" width={size} height={size} draggable={false} onError={() => setBroken(true)}
        style={{ width: size, height: size }} className="shrink-0 rounded-full bg-raised object-cover" />
    )
  }
  const initials = name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?'
  return (
    <span aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.36 }}
      className="grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-white">{initials}</span>
  )
}
