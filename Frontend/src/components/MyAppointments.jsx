import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthProvider'
import Footer from './Footer'
import Navbar from './Navbar'

function PatientBookingCode() {
  const { t } = useTranslation()
  const [issued, setIssued] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function generate() {
    setBusy(true)
    setFailed(false)
    try {
      const response = await fetch('/api/doctors/appointments/booking-code', { method: 'POST' })
      if (!response.ok) throw new Error('Code unavailable')
      setIssued(await response.json())
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className='mt-5 max-w-xl rounded-2xl border border-slate-200 bg-base-100 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800'>
      <h2 className='font-semibold'>{t('Booking through the clinic')}</h2>
      <p className='mt-1 text-sm text-slate-600 dark:text-slate-300'>{t('Give this one-time code to the clinic secretary. It expires after 10 minutes.')}</p>
      <button type='button' disabled={busy} onClick={generate} className='mt-3 rounded-md border border-slate-300 px-3 py-2 text-sm text-blue-800 hover:bg-slate-100 dark:border-slate-600 dark:text-blue-200 dark:hover:bg-slate-700 disabled:opacity-50'>
        {t('Generate patient code')}
      </button>
      {issued && <p className='mt-3 break-all font-mono text-sm' role='status' dir='ltr'>{issued.code}</p>}
      {failed && <p className='mt-3 text-sm text-red-700 dark:text-red-300' role='alert'>{t('Unable to generate a patient code.')}</p>}
    </section>
  )
}

function AppointmentList() {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const [action, setAction] = useState(null)
  const [alternatives, setAlternatives] = useState(null)
  const [target, setTarget] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/doctors/appointments/me', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Appointment list failed')
        return response.json()
      })
      .then(result => { if (!controller.signal.aborted) { setData(result); setError(false) } })
      .catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    if (action?.type !== 'reschedule') return
    const controller = new AbortController()
    fetch(`/api/doctors/${encodeURIComponent(action.appointment.doctorId)}/availability`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Availability request failed')
        return response.json()
      })
      .then(result => { if (!controller.signal.aborted) setAlternatives(result.slots) })
      .catch(() => { if (!controller.signal.aborted) setAlternatives(false) })
    return () => controller.abort()
  }, [action, revision])

  function chooseAction(type, appointment) {
    setAlternatives(null)
    setTarget('')
    setFeedback(null)
    setAction({ type, appointment })
  }

  async function confirmChange(event) {
    event.preventDefault()
    if (!action || busy) return
    const { type, appointment } = action
    if (type === 'reschedule' && !target) return
    setBusy(true)
    setFeedback(null)
    try {
      const response = await fetch(`/api/doctors/appointments/${appointment._id}/${type}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: appointment.reference, ...(type === 'reschedule' && { targetSlotId: target }) }),
      })
      if (response.ok) {
        setFeedback({ text: type === 'cancel' ? 'Appointment cancelled' : 'Appointment rescheduled' })
        setAction(null)
      } else {
        setFeedback({ error: true, text: response.status === 503 ? 'Rescheduling is temporarily unavailable.' : 'The appointment or availability changed. Check the current details.' })
        setTarget('')
      }
    } catch {
      setFeedback({ error: true, text: 'Could not confirm the change. Check the current appointment details.' })
    } finally {
      setRevision(value => value + 1)
      setBusy(false)
    }
  }

  if (!data) return <p className='mt-5' role='status'>{t(error ? 'Unable to load appointments.' : 'Loading appointments…')}</p>
  if (!data.appointments.length) return <p className='mt-5' role='status'>{t('No appointments yet.')}</p>

  const date = new Intl.DateTimeFormat(i18n.language, { timeZone: data.timeZone, dateStyle: 'full', timeStyle: 'short' })
  const outline = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700 disabled:opacity-50'
  const currentAction = action && data.appointments.find(item =>
    item._id === action.appointment._id && item.reference === action.appointment.reference && item.canChange)
  return (
    <>
    {feedback && <p className={`mt-5 ${feedback.error ? 'text-red-700 dark:text-red-300' : 'text-green-800 dark:text-green-300'}`} role='status'>{t(feedback.text)}</p>}
    {error && <p className='mt-3' role='alert'>{t('Unable to load appointments.')}</p>}
    <ul className='mt-6 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3'>
      {data.appointments.map(appointment => (
        <li className='rounded-2xl border border-slate-200 bg-base-100 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800' key={`${appointment._id}:${appointment.reference}`}>
          <h2 className='text-lg font-semibold'>{appointment.doctor?.displayName ?? t('Doctor')}</h2>
          {appointment.doctor && <p className='mt-1 text-sm'>{appointment.doctor.clinic}, {appointment.doctor.city}</p>}
          <p className='mt-3 text-sm'>{date.format(new Date(appointment.startsAt))} · {data.timeZone}</p>
          <p className={`mt-2 text-sm font-medium ${appointment.status === 'cancelled' ? 'text-slate-600 dark:text-slate-300' : 'text-green-800 dark:text-green-300'}`}>
            {t(appointment.status === 'cancelled' ? 'Appointment cancelled' : Date.parse(appointment.startsAt) > Date.now() ? 'Appointment confirmed' : 'Past appointment')}
          </p>
          {appointment.canChange && (
            <div className='mt-4 flex flex-wrap gap-2'>
              <button type='button' className={outline} disabled={busy} onClick={() => chooseAction('reschedule', appointment)}>{t('Change appointment time')}</button>
              <button type='button' className={outline} disabled={busy} onClick={() => chooseAction('cancel', appointment)}>{t('Cancel appointment')}</button>
            </div>
          )}
          {!appointment.canChange && appointment.status === 'booked' && Date.parse(appointment.startsAt) > Date.now() && (
            <p className='mt-3 text-sm text-slate-600 dark:text-slate-300'>{t('Contact your clinic for changes within two hours.')}</p>
          )}
          {currentAction === appointment && (
            <form onSubmit={confirmChange} className='mt-4 border-t border-slate-200 pt-4 dark:border-slate-700'>
              {action.type === 'cancel' ? (
                <h3 className='font-semibold'>{t('Cancel this appointment?')}</h3>
              ) : (
                <label className='grid gap-2 text-sm font-medium'>{t('Choose a new time')}
                  <select value={target} onChange={event => setTarget(event.target.value)} required disabled={busy || !alternatives?.length}
                    className='select select-bordered w-full dark:bg-slate-900'>
                    <option value=''>{t(alternatives === false ? 'Unable to load available times.' : alternatives === null ? 'Loading available times…' : alternatives.length ? 'Select a time' : 'No available appointments for this doctor.')}</option>
                    {alternatives && alternatives.map(slot => <option key={slot._id} value={slot._id}>{date.format(new Date(slot.startsAt))}</option>)}
                  </select>
                </label>
              )}
              <div className='mt-3 flex flex-wrap gap-2'>
                <button type='submit' disabled={busy || (action.type === 'reschedule' && !target)} className='rounded-md bg-blue-700 px-4 py-2 text-sm text-white hover:bg-blue-800 disabled:opacity-50'>
                  {t(action.type === 'cancel' ? 'Confirm cancellation' : 'Confirm new time')}
                </button>
                <button type='button' className={outline} disabled={busy} onClick={() => setAction(null)}>{t('Keep current appointment')}</button>
              </div>
            </form>
          )}
        </li>
      ))}
    </ul>
    </>
  )
}

export default function MyAppointments() {
  const { t } = useTranslation()
  const [user] = useAuth()
  return (
    <>
      <Navbar />
      <main className='container mx-auto min-h-[65vh] max-w-screen-2xl px-6 pb-16 pt-28 md:px-20'>
        <Link to='/doctors' className='text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'>{t('Back to doctors')}</Link>
        <h1 className='mt-4 text-3xl font-bold text-yellow-800 dark:text-yellow-400 md:text-4xl'>{t('My appointments')}</h1>
        {user ? <div key={user._id}><AppointmentList /><PatientBookingCode /></div> : <p className='mt-5' role='status'>{t(user === undefined ? 'Loading appointments…' : 'Sign in to see your appointments.')}</p>}
      </main>
      <Footer />
    </>
  )
}
