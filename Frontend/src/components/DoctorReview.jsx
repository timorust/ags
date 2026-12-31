import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthProvider'
import Navbar from './Navbar'
import Footer from './Footer'

const api = '/api/doctors'
const primary = 'rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50'
const secondary = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium dark:border-slate-600 disabled:opacity-50'
const statuses = {
  pending: 'Profile awaiting approval',
  active: 'Profile approved',
  suspended: 'Profile suspended',
}

function send(path, method, body) {
  return fetch(api + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function ReviewCard({ profile }) {
  const { t } = useTranslation()
  const [status, setStatus] = useState(profile.status)
  const [confirmed, setConfirmed] = useState(false)
  const [savedIds, setSavedIds] = useState(profile.secretaryIds || [])
  const [secretaries, setSecretaries] = useState(profile.secretaries)
  const [email, setEmail] = useState('')
  const [candidate, setCandidate] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const ids = secretaries.map(({ _id }) => _id)
  const changed = ids.length !== savedIds.length || ids.some(id => !savedIds.includes(id))
  const report = (message, error = false) => setFeedback({ message, error })

  async function approve(event) {
    event.preventDefault()
    if (!confirmed || busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const response = await send(`/${profile._id}/status`, 'PATCH', {
        status: 'active', confirmedProfessionalIdentity: confirmed, expectedStatus: status,
      })
      if (response.status === 409) return report('This profile changed. Refresh before trying again.', true)
      if (!response.ok) throw new Error('Approval failed')
      setStatus((await response.json()).profile.status)
      report('Doctor profile published.')
    } catch {
      report('Unable to approve the doctor profile.', true)
    } finally {
      setBusy(false)
    }
  }

  async function findAccount(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setFeedback(null)
    setCandidate(null)
    try {
      const response = await send('/review/accounts', 'POST', { email })
      if (response.status === 404) return report('No AGS account matches that email.', true)
      if (response.status === 409) return report('More than one account matches that email.', true)
      if (!response.ok) throw new Error('Lookup failed')
      const { account } = await response.json()
      if (account._id === profile.userId) return report('The doctor already has access to this calendar.', true)
      if (ids.includes(account._id)) return report('This account is already on the list.', true)
      setCandidate(account)
    } catch {
      report('Unable to look up the AGS account.', true)
    } finally {
      setBusy(false)
    }
  }

  async function saveSecretaries() {
    if (!changed || busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const response = await send(`/${profile._id}/secretaries`, 'PUT', { secretaryIds: ids, expectedSecretaryIds: savedIds })
      if (response.status === 409) return report('This profile changed. Refresh before trying again.', true)
      if (!response.ok) throw new Error('Assignment failed')
      setSavedIds(ids)
      report('Secretary assignments saved.')
    } catch {
      report('Unable to save secretary assignments.', true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className='rounded-2xl border border-slate-200 bg-base-100 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-6'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <h2 className='text-xl font-semibold'>{profile.displayName}</h2>
          <p className='mt-1 text-sm text-slate-600 dark:text-slate-300'>{profile.specialty} · {profile.clinic}, {profile.city}</p>
          {profile.account && <p className='mt-1 break-all text-sm text-slate-600 dark:text-slate-300'>{profile.account.email}</p>}
        </div>
        <span className='rounded-lg bg-blue-50 px-3 py-1 text-sm font-medium text-blue-800 dark:bg-slate-700 dark:text-blue-200'>{t(statuses[status])}</span>
      </div>
      {status === 'pending' && (
        <form onSubmit={approve} className='mt-5 grid gap-3 border-t border-slate-200 pt-4 dark:border-slate-700'>
          <label className='flex items-start gap-2 text-sm'>
            <input className='mt-1' type='checkbox' required disabled={busy || !profile.account} checked={confirmed}
              onChange={event => setConfirmed(event.target.checked)} />
            {t('I verified this doctor’s professional identity.')}
          </label>
          {!profile.account && <p className='text-sm text-red-700 dark:text-red-300'>{t('The doctor’s AGS account could not be found.')}</p>}
          <button className={`${primary} justify-self-start`} type='submit' disabled={busy || !confirmed || !profile.account}>
            {t('Approve and publish')}
          </button>
        </form>
      )}
      {status === 'active' && (
        <section className='mt-5 border-t border-slate-200 pt-4 dark:border-slate-700'>
          <h3 className='font-semibold'>{t('Assigned secretaries')}</h3>
          {secretaries.length ? (
            <ul className='mt-2 divide-y divide-slate-200 dark:divide-slate-700'>
              {secretaries.map(account => (
                <li key={account._id} className='flex flex-wrap items-center justify-between gap-2 py-2 text-sm'>
                  <span className='min-w-0 break-all'>{account.fullname || t('Account no longer available')}{account.email && ` · ${account.email}`}</span>
                  <button type='button' className={secondary} disabled={busy}
                    onClick={() => { setSecretaries(secretaries.filter(item => item._id !== account._id)); setFeedback(null) }}>
                    {t('Remove assignment')}
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className='mt-2 text-sm text-slate-600 dark:text-slate-300'>{t('No secretaries assigned.')}</p>}
          <form onSubmit={findAccount} className='mt-4 flex flex-wrap items-end gap-2'>
            <label className='grid w-full max-w-sm gap-1 text-sm'>
              {t('Secretary’s AGS email')}
              <input className='input input-bordered w-full dark:bg-slate-900' type='email' required maxLength={254}
                value={email} disabled={busy || ids.length >= 50} autoComplete='off'
                onChange={event => { setEmail(event.target.value); setCandidate(null) }} />
            </label>
            <button type='submit' className={secondary} disabled={busy || ids.length >= 50}>{t('Find account')}</button>
          </form>
          {candidate && (
            <div className='mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50 p-3 text-sm dark:bg-slate-700'>
              <p className='min-w-0 break-all'><strong>{candidate.fullname}</strong> · {candidate.email}</p>
              <button type='button' className={secondary} disabled={busy || ids.length >= 50}
                onClick={() => { setSecretaries([...secretaries, candidate]); setCandidate(null); setEmail('') }}>
                {t('Add to assignments')}
              </button>
            </div>
          )}
          {changed && <button className={`${primary} mt-4`} type='button' disabled={busy} onClick={saveSecretaries}>{t('Save assignments')}</button>}
        </section>
      )}
      {feedback && <p className={`mt-3 text-sm ${feedback.error ? 'text-red-700 dark:text-red-300' : 'text-blue-800 dark:text-blue-200'}`}
        role={feedback.error ? 'alert' : 'status'}>{t(feedback.message)}</p>}
    </article>
  )
}

function ReviewList() {
  const { t } = useTranslation()
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState({ message: 'Loading doctor profiles…' })

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${api}/review`, { signal: controller.signal })
      .then(async response => {
        if (response.status === 401 || response.status === 403) return { message: 'Doctor administration requires an administrator account.' }
        if (!response.ok) throw new Error('Review load failed')
        return { profiles: await response.json() }
      })
      .then(next => { if (!controller.signal.aborted) setResult(next) })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ message: 'Unable to load doctor profiles.' })
      })
    return () => controller.abort()
  }, [revision])

  if (!result.profiles) return <p className='mt-5' role='status'>{t(result.message)}</p>
  const pendingFirst = [...result.profiles].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'))
  return (
    <>
      <button className={`${secondary} mt-4`} type='button' onClick={() => {
        setResult({ message: 'Loading doctor profiles…' })
        setRevision(value => value + 1)
      }}>{t('Refresh profiles')}</button>
      {pendingFirst.length ? (
        <div className='mt-5 grid gap-5 lg:grid-cols-2'>
          {pendingFirst.map(profile => <ReviewCard key={profile._id} profile={profile} />)}
        </div>
      ) : <p className='mt-5' role='status'>{t('No doctor profiles to review.')}</p>}
    </>
  )
}

export default function DoctorReview() {
  const { t } = useTranslation()
  const [user] = useAuth()
  return (
    <>
      <Navbar />
      <main className='container mx-auto min-h-[65vh] max-w-screen-2xl px-6 pb-16 pt-28 md:px-20'>
        <Link to='/doctors' className='text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'>{t('Back to doctors')}</Link>
        <h1 className='mt-3 text-3xl font-bold text-yellow-800 dark:text-yellow-400 md:text-4xl'>{t('Doctor administration')}</h1>
        {user ? <ReviewList key={user._id} /> : <p className='mt-5' role='status'>{t(user === undefined ? 'Loading doctor profiles…' : 'Doctor administration requires an administrator account.')}</p>}
      </main>
      <Footer />
    </>
  )
}
