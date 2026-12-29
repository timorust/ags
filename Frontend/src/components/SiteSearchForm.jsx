import { Search } from 'lucide-react'
import PropTypes from 'prop-types'
import { useTranslation } from 'react-i18next'
import { createSearchParams, useNavigate } from 'react-router-dom'

export default function SiteSearchForm({ initialQuery = '', inputRef }) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  function submit(event) {
    event.preventDefault()
    const query = new FormData(event.currentTarget).get('q').trim()
    if (query) navigate({ pathname: '/search', search: `?${createSearchParams({ q: query })}` })
  }

  return (
    <form role='search' aria-label={t('Search the site')} onSubmit={submit}
      className='flex items-center rounded-md border border-slate-300 bg-base-100 focus-within:ring-2 focus-within:ring-blue-500 dark:border-slate-600 dark:bg-slate-900'>
      <input
        ref={inputRef}
        type='search'
        name='q'
        required
        defaultValue={initialQuery}
        aria-label={t('Search the site')}
        placeholder={t('Search the site')}
        className='min-w-0 flex-1 bg-transparent px-3 py-2 text-slate-900 placeholder:text-slate-600 outline-none dark:text-white dark:placeholder:text-slate-300'
      />
      <button type='submit' aria-label={t('Search')} className='shrink-0 rounded-md p-2 hover:bg-base-200 focus-visible:outline focus-visible:outline-blue-500 dark:hover:bg-slate-700'>
        <Search size={20} aria-hidden='true' />
      </button>
    </form>
  )
}

SiteSearchForm.propTypes = {
  initialQuery: PropTypes.string,
  inputRef: PropTypes.object,
}
