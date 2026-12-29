import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import Navbar from './Navbar'
import Footer from './Footer'
import SiteSearchForm from './SiteSearchForm'
import { conferenceAnchor, matchSiteContent, sitePages } from './siteSearchContent'

export default function SiteSearch() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const query = (params.get('q') || '').trim()
  const hasQuery = query !== ''
  const input = useRef(null)
  const heading = useRef(null)
  const [conferenceData, setConferenceData] = useState({ items: [], status: 'loading' })

  useEffect(() => {
    document.title = `AGS | ${t('Search the site')}`
    return () => { document.title = 'AGS - Azerbaijan Glaucoma Society' }
  }, [t])

  useEffect(() => {
    const nextFocus = query ? heading.current : input.current
    nextFocus?.focus()
    window.scrollTo(0, 0)
  }, [query])

  useEffect(() => {
    if (!hasQuery) return
    const controller = new AbortController()
    fetch('/conference', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Conference lookup failed')
        return response.json()
      })
      .then(items => {
        if (!Array.isArray(items)) throw new Error('Unexpected conference response')
        if (!controller.signal.aborted) setConferenceData({ items, status: 'ready' })
      })
      .catch(() => {
        if (!controller.signal.aborted) setConferenceData({ items: [], status: 'error' })
      })
    return () => controller.abort()
  }, [hasQuery])

  const pageEntries = sitePages.map(page => ({
    ...page,
    title: t(page.title),
    description: t(page.description),
    keywords: [page.title, page.description, page.keywords].join(' '),
  }))
  const conferenceEntries = conferenceData.items.map(item => ({
    to: `/meeting#${conferenceAnchor(item._id)}`,
    title: t(item.name),
    description: item.title ? t(item.title) : '',
    keywords: `${item.name} ${item.title || ''} conference konfrans`,
  }))
  const results = matchSiteContent([...pageEntries, ...conferenceEntries], query)

  return (
    <>
      <Navbar />
      <main className='mx-auto min-h-screen max-w-3xl px-6 pb-16 pt-28'>
        <h1 ref={heading} tabIndex={-1} className='mb-6 text-3xl font-semibold'>{t('Search the site')}</h1>
        <SiteSearchForm key={query} initialQuery={query} inputRef={input} />
        {hasQuery && (
          <section className='mt-8' aria-label={t('Search results')}>
            <h2 className='mb-4 text-xl font-semibold'>{t('Results for {{query}}', { query })}</h2>
            {conferenceData.status === 'loading' && <p role='status'>{t('Searching conferences…')}</p>}
            {conferenceData.status === 'error' && <p role='status'>{t('Conference results are unavailable. Try again later.')}</p>}
            {results.length === 0 && conferenceData.status === 'ready' && <p role='status'>{t('No results found.')}</p>}
            <ul className='divide-y divide-slate-200 dark:divide-slate-700'>
              {results.map(result => (
                <li key={result.to}>
                  <Link to={result.to} className='block rounded py-4 hover:underline focus-visible:outline focus-visible:outline-blue-500'>
                    <span className='block font-semibold text-blue-700 dark:text-blue-300'>{result.title}</span>
                    {result.description && <span className='mt-1 line-clamp-2 text-sm'>{result.description}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Footer />
    </>
  )
}
