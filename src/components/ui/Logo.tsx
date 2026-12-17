/** The mark and the name; with `mark` only the mark (the caller supplies the accessible name). */
export function Logo({ size = 18, mark }: { size?: number; mark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" style={{ fontSize: size, lineHeight: 1 }}>
      <svg width={size + 4} height={size + 4} viewBox="0 0 24 24" aria-hidden="true">
        <rect width="24" height="24" rx="6" fill="#2c64f2" />
        <path d="M7 12.5l3.5 3.5L17 8.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {!mark && <span className="font-medium">TaskFlow AI</span>}
    </span>
  )
}
