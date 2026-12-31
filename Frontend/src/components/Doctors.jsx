import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin, Stethoscope } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthProvider'
import Navbar from './Navbar'
import Footer from './Footer'

const profileFields = [
  ['displayName', 'Professional name'], ['specialty', 'Specialty'],
  ['clinic', 'Clinic'], ['city', 'City'],
]
const profileStatus = {
  pending: 'Profile awaiting approval',
  active: 'Profile approved',
  suspended: 'Profile suspended',
}
const panel = 'rounded-2xl border border-slate-200 bg-base-100 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-6'

async function getDoctors(path, signal) {
  const response = await fetch(`/api/doctors${path}`, { signal })
  if (!response.ok) throw new Error('Doctor directory request failed')
  return response.json()
}

function DoctorWorkspace() {
  const { t } = useTranslation()
  const [workspace, setWorkspace] = useState(null)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [canReview, setCanReview] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/doctors/review/access', { signal: controller.signal })
      .then(response => { if (response.ok && !controller.signal.aborted) setCanReview(true) })
      .catch(() => {})
    Promise.all([getDoctors('/profile', controller.signal), getDoctors('/workspace', controller.signal)])
      .then(([{ profile }, doctors]) => setWorkspace({ profile, doctors }))
      .catch(() => {
        if (!controller.signal.aborted) setError('Unable to load doctor access.')
      })
    return () => controller.abort()
  }, [])

  async function requestProfile(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setSubmitting(true)
    setError('')
    try {
      const response = await fetch('/api/doctors/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, consentToPublish: fields.consentToPublish === 'on' }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setError(data.code === 'PROFILE_EXISTS' ? 'A profile already exists for this account.' : 'Unable to submit the profile.')
        return
      }
      setWorkspace(current => ({ ...current, profile: data.profile }))
    } catch {
      setError('Unable to submit the profile.')
    } finally {
      setSubmitting(false)
    }
  }

  if (!workspace) return <p role='status'>{t(error || 'Loading doctor access…')}</p>

  return (
    <div className='mt-10 grid gap-5 md:grid-cols-2'>
      <section className={panel}>
        <h2 className='text-xl font-semibold'>{t('Doctor profile')}</h2>
        {workspace.profile ? (
          <p className='mt-3 text-slate-700 dark:text-slate-200' role='status'>{t(profileStatus[workspace.profile.status])}</p>
        ) : (
          <form className='mt-4 grid gap-3' onSubmit={requestProfile}>
            {profileFields.map(([name, label]) => (
              <label className='grid gap-1 text-sm' key={name}>
                {t(label)}
                <input name={name} required maxLength={120} className='input input-bordered w-full dark:bg-slate-900' />
              </label>
            ))}
            <label className='flex items-start gap-2 text-sm'>
              <input type='checkbox' name='consentToPublish' required className='mt-1' />
              {t('I agree to publish these professional details after approval.')}
            </label>
            <button type='submit' disabled={submitting} className='justify-self-start rounded-md bg-blue-700 px-4 py-2 text-white hover:bg-blue-800 disabled:opacity-50'>
              {t('Request profile approval')}
            </button>
          </form>
        )}
        {error && <p className='mt-3 text-red-700 dark:text-red-300' role='alert'>{t(error)}</p>}
      </section>
      <section className={panel}>
        <h2 className='text-xl font-semibold'>{t('Doctor access')}</h2>
        {canReview && <Link className='mt-3 inline-block text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'
          to='/doctors/review'>{t('Doctor administration')}</Link>}
        {workspace.doctors.length ? (
          <ul className='mt-3 divide-y divide-slate-200 dark:divide-slate-700'>
            {workspace.doctors.map(doctor => (
              <li key={doctor._id} className='flex flex-wrap items-center justify-between gap-2 py-3'>
                <Link className='font-medium text-blue-800 hover:underline dark:text-blue-200' to={`/doctors/${doctor._id}/calendar`}>{doctor.displayName}</Link>
                <span className='text-sm text-slate-600 dark:text-slate-300'>{t(doctor.role === 'doctor' ? 'Doctor' : 'Clinic secretary')}</span>
              </li>
            ))}
          </ul>
        ) : <p className='mt-3 text-sm text-slate-600 dark:text-slate-300'>{t('No doctor profiles are assigned to this account.')}</p>}
      </section>
    </div>
  )
}

export default function Doctors() {
  const { t } = useTranslation()
  const [authUser] = useAuth()
  const [directory, setDirectory] = useState({ status: 'loading', doctors: [] })

  useEffect(() => {
    const controller = new AbortController()
    getDoctors('', controller.signal)
      .then(doctors => setDirectory({ status: 'ready', doctors }))
      .catch(() => {
        if (!controller.signal.aborted) setDirectory({ status: 'error', doctors: [] })
      })
    return () => controller.abort()
  }, [])

  return (
    <>
      <Navbar />
      <main className='container mx-auto min-h-[65vh] max-w-screen-2xl px-6 pb-16 pt-28 md:px-20'>
        <h1 className='text-3xl font-bold text-yellow-800 dark:text-yellow-400 md:text-4xl'>{t('Doctors')}</h1>
        {authUser && <Link to='/my-appointments' className='mt-3 inline-block text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'>{t('My appointments')}</Link>}
        <div className='mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3'>
          {directory.doctors.map(doctor => (
            <article className={`${panel} flex min-w-0 items-start gap-4`} key={doctor._id}>
              <span className='flex size-11 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-800 dark:bg-slate-700 dark:text-blue-200'>
                <Stethoscope size={22} aria-hidden='true' />
              </span>
              <div className='min-w-0 break-words'>
                <h2 className='text-lg font-semibold'>{doctor.displayName}</h2>
                <p className='mt-1 text-sm text-blue-800 dark:text-blue-200'>{doctor.specialty}</p>
                <p className='mt-2 flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300'>
                  <MapPin className='mt-0.5 shrink-0' size={16} aria-hidden='true' />
                  <span>{doctor.clinic}, {doctor.city}</span>
                </p>
                <Link to={`/doctors/${doctor._id}/appointments`} className='mt-3 inline-block text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'>{t('View available times')}</Link>
              </div>
            </article>
          ))}
        </div>
        {directory.status === 'loading' && <p role='status'>{t('Loading doctor profiles…')}</p>}
        {directory.status === 'error' && <p role='status'>{t('Unable to load doctor profiles.')}</p>}
        {directory.status === 'ready' && directory.doctors.length === 0 && <p role='status'>{t('No approved doctor profiles yet.')}</p>}
        {authUser && <DoctorWorkspace key={authUser._id} />}
      </main>
      <Footer />
    </>
  )
}
