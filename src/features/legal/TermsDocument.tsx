import { TERMS_END, TERMS_INTRO, TERMS_SECTIONS, type Block } from './termsContent'

function BlockView({ block }: { block: Block }) {
  if (typeof block === 'string') return <p>{block}</p>
  if ('list' in block) return <ul className="list-disc space-y-1.5 pl-5">{block.list.map((item) => <li key={item}>{item}</li>)}</ul>
  const { head, rows } = block.table
  return (
    <div className="overflow-x-auto rounded-control border border-line">
      <table className="w-full border-collapse text-left text-[14px] leading-6">
        <thead className="bg-raised text-ink">
          <tr>{head.map((h) => <th key={h} scope="col" className="px-3 py-2.5 font-semibold sm:px-3.5">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(([name, role]) => (
            <tr key={name} className="border-t border-line align-top">
              <th scope="row" className="w-[34%] px-3 py-2.5 font-medium text-ink sm:px-3.5">{name}</th>
              <td className="px-3 py-2.5 sm:px-3.5">{role}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** The full Terms of Service. Used on the public Terms page and inside the accept screen. */
export function TermsDocument() {
  return (
    <div className="space-y-8">
      <p className="text-[15px] leading-7 text-ink2">{TERMS_INTRO}</p>
      {TERMS_SECTIONS.map((s, i) => (
        <section key={s.title} aria-labelledby={`terms-${i + 1}`}>
          <h2 id={`terms-${i + 1}`} className="text-[17px] font-semibold">{s.title}</h2>
          <div className="mt-3 space-y-3 text-[15px] leading-7 text-ink2">
            {s.blocks.map((b, j) => <BlockView key={j} block={b} />)}
          </div>
        </section>
      ))}
      <div className="border-t border-line pt-6 text-center">
        <p className="text-[13px] font-semibold tracking-wide text-ink">{TERMS_END.title}</p>
        <p className="mt-2 text-[13px] leading-6 text-ink3">{TERMS_END.note}</p>
      </div>
    </div>
  )
}
