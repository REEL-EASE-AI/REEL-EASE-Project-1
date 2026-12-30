import { Fragment } from 'react'
import { DotWave } from '../../components/ui/DotWave'
import { Link, Navigate, useParams } from 'react-router-dom'
import { SiteFooter, SiteHeader } from '../landing/SiteChrome'
import { PostArt } from './PostArt'
import { POSTS, formatDay, type Block } from './posts'
import { useTitle } from './useTitle'

function BlockView({ block }: { block: Block }) {
  if (typeof block === 'string') return <p>{block}</p>
  if ('h' in block) return <h2 className="font-brand !mt-10 text-[18px] font-normal leading-7 tracking-normal text-ink">{block.h}</h2>
  return <ul className="list-disc space-y-2 pl-5">{block.list.map((item) => <li key={item}>{item}</li>)}</ul>
}

/** One article. An address that names no article goes back to the blog. */
export function BlogPostPage() {
  const { slug } = useParams()
  const post = POSTS.find((p) => p.slug === slug)
  useTitle(post?.title)
  if (!post) return <Navigate to="/blog" replace />
  return (
    <div className="isolate min-h-app bg-page text-ink">
      <DotWave />
      <SiteHeader />
      <main className="mx-auto max-w-[720px] px-5 pb-24 pt-10 sm:px-8 sm:pt-14 lg:pt-[4.5rem]">
        <Link to="/blog" className="text-[14px] font-medium text-accent hover:underline">Back</Link>
        <article className="mt-8">
          <p className="meta flex flex-wrap items-center gap-x-2">
            <post.Icon size={14} strokeWidth={1.5} className="text-ink2" aria-hidden="true" />
            {post.category}<span aria-hidden="true">·</span>
            <time dateTime={post.date}>{formatDay(post.date)}</time><span aria-hidden="true">·</span>{post.minutes} min read
          </p>
          <h1 className="font-brand mt-4 text-[26px] font-normal leading-[1.2] tracking-normal sm:text-[34px]">{post.title}</h1>
          <div className="mt-10 space-y-5 text-[16px] leading-7 text-ink2">
            {post.body.map((b, i) => (
              <Fragment key={i}>
                <BlockView block={b} />
                {i === 0 && <div className="py-3"><PostArt post={post} /></div>}
              </Fragment>
            ))}
          </div>
        </article>
      </main>
      <SiteFooter />
    </div>
  )
}
