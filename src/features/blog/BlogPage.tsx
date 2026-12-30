import { useEffect } from 'react'
import { DotWave } from '../../components/ui/DotWave'
import { Link } from 'react-router-dom'
import { SiteFooter, SiteHeader } from '../landing/SiteChrome'
import { reveal } from '../landing/styles'
import { installScrollReveal } from '../../lib/scrollReveal'
import { PostArt } from './PostArt'
import { POSTS, formatDay, type Post } from './posts'
import { useTitle } from './useTitle'

/** The whole card is the link: the title's link is stretched over it. */
const STRETCH = 'after:absolute after:inset-0'

/** “19 December 2026 · 4 min read” */
function Dated({ post, className = 'meta' }: { post: Post; className?: string }) {
  return <p className={className}><time dateTime={post.date}>{formatDay(post.date)}</time> · {post.minutes} min read</p>
}

/** The blog: what is new at the top, then the rest. */
export function BlogPage() {
  useTitle('Blog')
  useEffect(() => installScrollReveal(), []) // blocks ease in as they scroll into view, as on the home page
  const [first, ...rest] = POSTS
  return (
    <div className="isolate min-h-app bg-page text-ink">
      <DotWave />
      <SiteHeader />
      <main>
        <section className="mx-auto max-w-[1200px] px-5 pb-12 pt-10 sm:px-8 sm:pt-14 lg:pt-[4.5rem]">
          <h1 {...reveal(0)} className="font-brand text-[36px] font-normal leading-[1.1] tracking-normal sm:text-[43.2px] lg:text-[48.6px]">
            <span className="block">The Taskflo blog.</span>{' '}
            <span className="block text-accent">Ways to sort the day.</span>
          </h1>
        </section>

        <section aria-label="Articles" className="mx-auto max-w-[1200px] px-5 pb-24 sm:px-8">
          {first && (
            <article {...reveal(0)} className="relative grid gap-8 overflow-hidden rounded-2xl border border-ink/[0.12] bg-card p-6 transition-colors hover:bg-raised lg:grid-cols-2 lg:items-center lg:p-10">
              <div>
                <p className="meta">{first.category}</p>
                <h2 className="mt-4 text-[28px] font-medium leading-[1.15] tracking-[-0.01em] sm:text-[32px]">
                  <Link to={`/blog/${first.slug}`} className={STRETCH}>{first.title}</Link>
                </h2>
                <p className="mt-4 max-w-[28rem] text-[15px] leading-6 text-ink2">{first.excerpt}</p>
                <Dated post={first} className="meta mt-6" />
              </div>
              <PostArt post={first} />
            </article>
          )}

          <ul className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {rest.map((post, i) => (
              <li key={post.slug} {...reveal(i % 3)} className="relative flex min-h-[260px] flex-col overflow-hidden rounded-2xl border border-ink/[0.12] bg-card p-6 transition-colors hover:bg-raised">
                <p className="meta flex items-center gap-2"><post.Icon size={14} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />{post.category}</p>
                <h2 className="mt-4 text-[20px] font-medium leading-[1.25]">
                  <Link to={`/blog/${post.slug}`} className={STRETCH}>{post.title}</Link>
                </h2>
                <p className="mt-3 text-[14px] leading-[22px] text-ink2">{post.excerpt}</p>
                <Dated post={post} className="meta mt-auto pt-6" />
              </li>
            ))}
          </ul>
        </section>
      </main>
      <SiteFooter />
    </div>
  )
}
