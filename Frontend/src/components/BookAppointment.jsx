import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../context/AuthProvider'
import Footer from './Footer'
import Navbar from './Navbar'

const panel = 'rounded-2xl border border-slate-200 bg-base-100 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-6'
const primary = 'rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50'
const outline = 'rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-700'

const utcDay = day => new Date(`${day}T00:00:00Z`)

function monthDates(month) {
  const first = utcDay(`${month}-01`)
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const leading = (first.getUTCDay() + 6) % 7
  return { dates: Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`), leading }
}

function Booking({ doctorId }) {
  const { t, i18n } = useTranslation()
  const [user] = useAuth()
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [revision, setRevision] = useState(0)
  const [month, setMonth] = useState('')
  const [day, setDay] = useState('')
  const [slot, setSlot] = useState(null)
  const [receipt, setReceipt] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const requestKeys = useRef(new Map())
  const base = `/api/doctors/${encodeURIComponent(doctorId)}`

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${base}/availability`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Availability request failed')
        return response.json()
      })
      .then(result => {
        if (!controller.signal.aborted) { setData(result); setFailed(false) }
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [base, revision])

  async function confirmBooking() {
    if (!user || !slot || busy) return
    const identity = `${user._id}:${slot._id}`
    if (!requestKeys.current.has(identity)) requestKeys.current.set(identity, crypto.randomUUID())
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${base}/appointments/${slot._id}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: requestKeys.current.get(identity) }),
      })
      if (response.ok) {
        const { appointment } = await response.json()
        setReceipt({ appointment, userId: user._id })
        setSlot(null)
        setRevision(value => value + 1)
      } else if ([404, 409].includes(response.status)) {
        setSlot(null)
        setRevision(value => value + 1)
        setError('That time is no longer available. Choose another time.')
      } else {
        setError('Could not confirm the booking. Check My appointments before trying again.')
      }
    } catch {
      setError('Could not confirm the booking. Check My appointments before trying again.')
    } finally {
      setBusy(false)
    }
  }

  const confirmed = receipt?.userId === user?._id ? receipt?.appointment : null
  if (!data || (failed && !confirmed)) return <p role='status'>{t(failed ? 'Unable to load available times.' : 'Loading available times…')}</p>

  const formatDateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: data.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const monthLabel = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', month: 'long', year: 'numeric' })
  const dayLabel = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
  const weekLabel = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', weekday: 'short' })
  const timeLabel = new Intl.DateTimeFormat(i18n.language, { timeZone: data.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const datesWithSlots = new Map()
  for (const item of data.slots) {
    const date = formatDateKey.format(new Date(item.startsAt))
    if (!datesWithSlots.has(date)) datesWithSlots.set(date, [])
    datesWithSlots.get(date).push(item)
  }
  const months = [...new Set([...datesWithSlots.keys()].map(date => date.slice(0, 7)))]
  const visibleMonth = months.includes(month) ? month : months[0]
  const monthIndex = months.indexOf(visibleMonth)
  const visibleDay = visibleMonth && day.startsWith(visibleMonth) && datesWithSlots.has(day)
    ? day : [...datesWithSlots.keys()].find(date => date.startsWith(visibleMonth))
  const cells = visibleMonth ? monthDates(visibleMonth) : null

  return (
    <>
      <Link to='/doctors' className='text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'>{t('Back to doctors')}</Link>
      <h1 className='mt-4 text-3xl font-bold text-yellow-800 dark:text-yellow-400 md:text-4xl'>{t('Book an appointment')}</h1>
      <p className='mt-2 text-slate-700 dark:text-slate-200'>{data.doctor.displayName} · {data.doctor.clinic}, {data.doctor.city}</p>
      {confirmed ? (
        <section className={`${panel} mt-6 max-w-xl`} role='status'>
          <h2 className='text-xl font-semibold text-green-800 dark:text-green-300'>{t('Appointment confirmed')}</h2>
          <p className='mt-3'>{dayLabel.format(utcDay(formatDateKey.format(new Date(confirmed.startsAt))))} · {timeLabel.format(new Date(confirmed.startsAt))} · {data.timeZone}</p>
          <Link to='/my-appointments' className={`${primary} mt-4 inline-block`}>{t('My appointments')}</Link>
        </section>
      ) : (
        <div className='mt-6 grid items-start gap-5 lg:grid-cols-2'>
          <section className={panel} aria-label={t('Available dates')}>
            {cells ? (
              <>
                <div className='flex items-center justify-between gap-2'>
                  <button type='button' className={outline} aria-label={t('Previous month')} disabled={busy || monthIndex === 0} onClick={() => { setMonth(months[monthIndex - 1]); setSlot(null) }}><ChevronLeft size={18} aria-hidden='true' /></button>
                  <h2 className='font-semibold'>{monthLabel.format(utcDay(`${visibleMonth}-01`))}</h2>
                  <button type='button' className={outline} aria-label={t('Next month')} disabled={busy || monthIndex === months.length - 1} onClick={() => { setMonth(months[monthIndex + 1]); setSlot(null) }}><ChevronRight size={18} aria-hidden='true' /></button>
                </div>
                <div className='mt-4 grid grid-cols-7 gap-1 text-center sm:gap-2'>
                  {Array.from({ length: 7 }, (_, index) => (
                    <span key={index} className='truncate pb-2 text-xs text-slate-600 dark:text-slate-300'>{weekLabel.format(new Date(Date.UTC(2024, 0, index + 1)))}</span>
                  ))}
                  {Array.from({ length: cells.leading }, (_, index) => <span key={`blank-${index}`} />)}
                  {cells.dates.map(date => (
                    <button key={date} type='button' aria-label={dayLabel.format(utcDay(date))} aria-pressed={date === visibleDay}
                      disabled={busy || !datesWithSlots.has(date)} onClick={() => { setDay(date); setSlot(null) }}
                      className={`min-w-0 rounded-md py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-40 ${date === visibleDay ? 'bg-blue-700 text-white' : datesWithSlots.has(date) ? 'bg-blue-50 text-blue-800 dark:bg-slate-700 dark:text-blue-200' : 'text-slate-600 dark:text-slate-300'}`}>
                      {utcDay(date).getUTCDate()}
                    </button>
                  ))}
                </div>
              </>
            ) : <p role='status'>{t('No available appointments for this doctor.')}</p>}
          </section>
          <section className={panel}>
            <h2 className='text-xl font-semibold'>{visibleDay ? dayLabel.format(utcDay(visibleDay)) : t('Available times')}</h2>
            <p className='mt-1 text-sm text-slate-600 dark:text-slate-300'>{t('Clinic time')} · {data.timeZone}</p>
            <div className='mt-4 flex flex-wrap gap-2'>
              {(datesWithSlots.get(visibleDay) || []).map(item => (
                <button type='button' key={item._id} disabled={busy} aria-pressed={slot?._id === item._id}
                  className={`${outline} ${slot?._id === item._id ? 'border-blue-500 bg-blue-50 dark:bg-slate-700' : ''}`}
                  onClick={() => { setSlot(item); setError('') }}>{timeLabel.format(new Date(item.startsAt))}</button>
              ))}
            </div>
            {slot && (
              <div className='mt-5 border-t border-slate-200 pt-4 dark:border-slate-700'>
                <h3 className='font-semibold'>{t('Appointment summary')}</h3>
                <p className='mt-1 text-sm'>{data.doctor.displayName} · {timeLabel.format(new Date(slot.startsAt))}–{timeLabel.format(new Date(slot.endsAt))}</p>
                {user ? <button type='button' onClick={confirmBooking} disabled={busy} className={`${primary} mt-3`}>{t('Confirm appointment')}</button>
                  : <button type='button' className={`${primary} mt-3`} disabled={user === undefined} onClick={() => document.getElementById('my_modal_3')?.showModal()}>{t('Sign in to book')}</button>}
              </div>
            )}
            {error && <p className='mt-3 text-sm text-red-700 dark:text-red-300' role='alert'>{t(error)}</p>}
            {user && <Link to='/my-appointments' className='mt-4 inline-block text-sm text-blue-800 hover:underline dark:text-blue-200'>{t('My appointments')}</Link>}
          </section>
        </div>
      )}
    </>
  )
}

export default function BookAppointment() {
  const { doctorId } = useParams()
  return <><Navbar /><main className='container mx-auto min-h-[65vh] max-w-screen-2xl px-6 pb-16 pt-28 md:px-20'><Booking key={doctorId} doctorId={doctorId} /></main><Footer /></>
}
