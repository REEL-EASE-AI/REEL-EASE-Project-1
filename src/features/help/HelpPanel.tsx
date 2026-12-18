import { ChevronDown, ChevronLeft, ChevronRight, KeyRound, ListChecks, MessageSquare, Mail, Mic, Sparkles, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/AuthProvider'
import { cn } from '../../lib/cn'
import { supportEmail, supportMailto } from '../../lib/support'
import { useAssistantUi } from '../ai-assistant/AssistantProvider'
import { TOPICS } from './content'

const ICONS: Record<string, LucideIcon> = { signin: KeyRound, tasks: ListChecks, ora: Sparkles, voice: Mic }

const BUTTON = 'inline-flex h-8 items-center rounded-control border border-line bg-card px-3 text-[13px] font-medium transition-colors hover:bg-raised'
/** Email support is a bar: the width of the panel's text, and low. */
const BAR = 'w-full justify-center'
const ROW = 'flex w-full items-center gap-4 px-5 py-5 text-left transition-colors duration-150 ease-calm hover:bg-raised'

/**
 * The Help & Support panel, down the right side under the top bar. Four topics of problems people run into, each with the
 * fix, and a way to ask ORA. It is not a dialog that traps the page: Escape, the X, a click elsewhere or the help button close it.
 */
export function HelpPanel({ onClose, opener }: { onClose: (restoreFocus: boolean) => void; opener: RefObject<HTMLElement | null> }) {
  const { mode } = useAuth()
  const chat = useAssistantUi()
  const [topicId, setTopicId] = useState<string | null>(null)
  const [openIssue, setOpenIssue] = useState<string | null>(null)
  const panel = useRef<HTMLElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const topic = TOPICS.find((t) => t.id === topicId) ?? null
  const support = supportEmail() // empty when no support address has been set

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !opener.current?.contains(t)) onClose(false)
    }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(true) }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', escape) }
  }, [onClose, opener])

  // Moving between the list and a topic puts the reader at the top of the new view.
  useEffect(() => { title.current?.focus() }, [topicId])

  const issues = topic?.issues.filter((i) => !i.only || (i.only === 'demo') === (mode === 'demo')) ?? []

  return (
    <aside ref={panel} role="dialog" aria-label="Help & Support" className="fixed bottom-0 right-0 top-14 z-40 flex w-full max-w-[400px] flex-col border-l border-line bg-card shadow-float">
      <div className="rail-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 className="text-[15px] font-medium">Help &amp; Support</h2>
        <button type="button" aria-label="Close help" onClick={() => onClose(true)} className="grid h-8 w-8 place-items-center rounded-full text-ink3 transition-colors hover:bg-raised hover:text-ink">
          <X size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {!topic ? (
        <>
          <h3 ref={title} tabIndex={-1} className="sr-only">Help topics</h3>
          <ul className="ruled border-t border-line">
            {TOPICS.map((t) => {
              const Icon = ICONS[t.id]!
              return (
                <li key={t.id}>
                  <button type="button" onClick={() => { setOpenIssue(null); setTopicId(t.id) }} className={ROW}>
                    <Icon size={18} strokeWidth={1.5} className="shrink-0 text-ink2" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium">{t.title}</span>
                      <span className="mt-1 block text-[13px] leading-5 text-ink2">{t.blurb}</span>
                    </span>
                    <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />
                  </button>
                </li>
              )
            })}
            <li>
              <button type="button" onClick={() => { onClose(false); chat.open() }} className={ROW}>
                <MessageSquare size={18} strokeWidth={1.5} className="shrink-0 text-ink2" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">Ask Taskflo AI (ORA)</span>
                  <span className="mt-1 block text-[13px] leading-5 text-ink2">Open the chat to ask about your tasks and schedule, or have it add one.</span>
                </span>
                <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-ink3" aria-hidden="true" />
              </button>
            </li>
          </ul>

          <div className="border-t border-line p-5">
            <h3 className="text-[15px] font-medium">Still stuck?</h3>
            <p className="mt-1 text-[13px] leading-5 text-ink2">
              {support
                ? <>Most problems clear up after reloading the page, or logging out and back in. If you are still stuck, email the support team at {support}.</>
                : <>Most problems clear up after reloading the page, or logging out and back in. Taskflo has no support desk yet: see section 11 of the Terms of Service.</>}
            </p>
            <div className="mt-4 flex flex-col items-start gap-2">
              {/* Always there. Until a support address is set it is greyed out and says so, so it is never a button that does nothing. */}
              {support ? (
                <a href={supportMailto(support)} className={cn(BUTTON, BAR)}><Mail size={14} strokeWidth={1.5} className="mr-1.5" aria-hidden="true" />Email support</a>
              ) : (
                <button type="button" disabled title="Support email is not set up yet" className={cn(BUTTON, BAR, 'cursor-not-allowed opacity-50 hover:bg-card')}>
                  <Mail size={14} strokeWidth={1.5} className="mr-1.5" aria-hidden="true" />Email support
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="border-t border-line">
            <button type="button" onClick={() => setTopicId(null)} className="flex items-center gap-1.5 px-5 py-3 text-[13px] text-ink2 transition-colors hover:text-ink">
              <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />All help topics
            </button>
            <h3 ref={title} tabIndex={-1} className="px-5 pb-3 text-[17px] font-medium outline-none">{topic.title}</h3>
          </div>
          <ul className="ruled border-t border-line">
            {issues.map((i) => {
              const shown = openIssue === i.id
              return (
                <li key={i.id}>
                  <button type="button" aria-expanded={shown} aria-controls={`help-${i.id}`} onClick={() => setOpenIssue(shown ? null : i.id)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[14px] font-medium transition-colors duration-150 ease-calm hover:bg-raised">
                    {i.question}
                    <ChevronDown size={16} strokeWidth={1.5} className={cn('shrink-0 text-ink3 transition-transform', shown && 'rotate-180')} aria-hidden="true" />
                  </button>
                  {shown && (
                    <div id={`help-${i.id}`} className="space-y-3 px-5 pb-5 text-[14px] leading-6 text-ink2">
                      {i.answer.map((p) => <p key={p}>{p}</p>)}
                      {i.link && <Link to={i.link.to} onClick={() => onClose(false)} className="inline-block font-medium text-accent hover:underline">{i.link.label}</Link>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      </div>
    </aside>
  )
}
