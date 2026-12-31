import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import Footer from './Footer'
import Navbar from './Navbar'
import SecretaryAppointment from './SecretaryAppointment'
import { useAuth } from '../context/AuthProvider'

const zone = 'Asia/Baku'
const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
const panel = 'rounded-2xl border border-slate-200 bg-base-100 shadow-sm dark:border-slate-700 dark:bg-slate-800'
const button = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:border-slate-600 dark:hover:bg-slate-700'
const slotLabels = { open: 'Open', blocked: 'Blocked', booked: 'Booked' }

function utcDay(date) {
  return new Date(`${date}T00:00:00Z`)
}

function shift(date, days) {
  const value = utcDay(date)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

function monday(date) {
  return shift(date, -((utcDay(date).getUTCDay() + 6) % 7))
}

function Calendar({ doctorId }) {
  const { t, i18n } = useTranslation()
  const today = dateKey.format(new Date())
  const [from, setFrom] = useState(() => monday(today))
  const [selected, setSelected] = useState(today)
  const [calendar, setCalendar] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [staffSlot, setStaffSlot] = useState(null)
  const base = `/api/doctors/${encodeURIComponent(doctorId)}/calendar`
  const days = Array.from({ length: 7 }, (_, index) => shift(from, index))
  const dayName = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', weekday: 'short' })
  const dateLabel = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', month: 'short', day: 'numeric' })
  const timeLabel = new Intl.DateTimeFormat(i18n.language, { timeZone: calendar?.timeZone || zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

  useEffect(() => {
    const controller = new AbortController()
    fetch(`${base}?from=${from}`, { signal: controller.signal })
      .then(response => {
        if (response.status === 404 || response.status === 401) throw new Error('Calendar access is unavailable.')
        if (!response.ok) throw new Error('Unable to load the calendar.')
        return response.json()
      })
      .then(data => {
        if (!controller.signal.aborted) {
          setCalendar(data)
          setLoadError('')
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setCalendar(null)
          setLoadError(error instanceof TypeError ? 'Unable to load the calendar.' : error.message)
        }
      })
    return () => controller.abort()
  }, [base, from, revision])

  function changeWeek(next) {
    setCalendar(null)
    setLoadError('')
    setFeedback(null)
    setStaffSlot(null)
    setFrom(next)
    setSelected(today >= next && today <= shift(next, 6) ? today : next)
  }

  async function save(url, method, body, success) {
    setBusy(true)
    setFeedback(null)
    try {
      const response = await fetch(url, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      if (response.ok) {
        setFeedback({ text: success })
      } else {
        const error = await response.json().catch(() => ({}))
        setFeedback({ error: true, text: error.code === 'INVALID_AVAILABILITY'
          ? 'Choose future hours within 30 days, in 30-minute increments.'
          : 'The calendar changed or could not be updated.' })
      }
    } catch {
      setFeedback({ error: true, text: 'The calendar changed or could not be updated.' })
    } finally {
      setRevision(current => current + 1)
      setBusy(false)
    }
  }

  function openHours(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    save(base, 'POST', { ...fields, date: selected }, 'Opening hours saved.')
  }

  return (
    <>
      <Link to='/doctors' className='text-sm font-medium text-blue-800 hover:underline dark:text-blue-200'>{t('Back to doctors')}</Link>
      <header className='mt-4 flex flex-wrap items-start justify-between gap-4'>
        <div>
          <h1 className='text-3xl font-bold text-yellow-800 dark:text-yellow-400 md:text-4xl'>{t('Doctor calendar')}</h1>
          {calendar && <p className='mt-2 text-slate-700 dark:text-slate-200'>{calendar.doctor.displayName} · {calendar.doctor.clinic}</p>}
        </div>
        <div className='flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300'>
          <CalendarDays size={18} aria-hidden='true' /> <span>{t('Clinic time')} · {calendar?.timeZone || zone}</span>
        </div>
      </header>

      <section className={`${panel} mt-6 p-4 sm:p-6`} aria-label={t('Weekly calendar')}>
        <div className='flex items-center justify-between gap-2'>
          <button type='button' className={button} aria-label={t('Previous week')} disabled={busy} onClick={() => changeWeek(shift(from, -7))}><ChevronLeft size={18} aria-hidden='true' /></button>
          <h2 className='text-center text-base font-semibold sm:text-lg'>{dateLabel.format(utcDay(from))} – {dateLabel.format(utcDay(days[6]))}</h2>
          <button type='button' className={button} aria-label={t('Next week')} disabled={busy} onClick={() => changeWeek(shift(from, 7))}><ChevronRight size={18} aria-hidden='true' /></button>
        </div>

        {!calendar && <p className='mt-4' role='status'>{t(loadError || 'Loading calendar…')}</p>}
        {calendar && (
          <>
            <div className='mt-4 grid grid-cols-7 gap-1 sm:gap-2'>
              {days.map(day => (
                <button key={day} type='button' aria-pressed={selected === day} onClick={() => setSelected(day)}
                  aria-label={`${dayName.format(utcDay(day))}, ${dateLabel.format(utcDay(day))}`}
                  className={`${button} !px-1 ${selected === day ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-slate-500 dark:bg-slate-700 dark:text-blue-200' : ''}`}>
                  <span className='block truncate text-xs'>{dayName.format(utcDay(day))}</span>
                  <span className='block'>{utcDay(day).getUTCDate()}</span>
                </button>
              ))}
            </div>
            <div className='mt-3 grid gap-2 lg:grid-cols-7'>
              {days.map(day => {
                const slots = calendar.slots.filter(slot => dateKey.format(new Date(slot.startsAt)) === day)
                return (
                  <div key={day} className={`${day === selected ? 'block' : 'hidden lg:block'} min-w-0 rounded-lg bg-slate-50 p-2 dark:bg-slate-900`} aria-label={dateLabel.format(utcDay(day))}>
                    {slots.length === 0 && <p className='px-1 py-2 text-xs text-slate-600 dark:text-slate-300'>{t('No slots')}</p>}
                    {slots.map(slot => (
                      <div key={slot._id} className='mb-2 rounded-md border border-slate-200 bg-base-100 p-2 last:mb-0 dark:border-slate-700 dark:bg-slate-800'>
                        <p className='text-sm font-semibold'>{timeLabel.format(new Date(slot.startsAt))}</p>
                        <p className={`text-xs ${slot.status === 'open' ? 'text-green-800 dark:text-green-300' : 'text-slate-600 dark:text-slate-300'}`}>{t(slotLabels[slot.status])}</p>
                        {slot.status !== 'booked' && Date.parse(slot.startsAt) > Date.now() && (
                          <button type='button' className='mt-2 rounded text-xs font-medium text-blue-800 hover:underline focus-visible:outline dark:text-blue-200' disabled={busy}
                            onClick={() => save(`${base}/${slot._id}`, 'PATCH', { status: slot.status === 'open' ? 'blocked' : 'open' }, 'Slot updated.')}>
                            {t(slot.status === 'open' ? 'Block slot' : 'Reopen slot')}
                          </button>
                        )}
                        {calendar.canBookForPatient && slot.status === 'open' && Date.parse(slot.startsAt) > Date.now() && (
                          <button type='button' className='mt-2 block rounded text-xs font-medium text-blue-800 hover:underline focus-visible:outline dark:text-blue-200' disabled={busy}
                            onClick={() => { setStaffSlot(slot); setFeedback(null) }}>{t('Book for a patient')}</button>
                        )}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>

      {calendar?.canBookForPatient && staffSlot && (
        <SecretaryAppointment key={staffSlot._id} doctorId={doctorId} slotId={staffSlot._id}
          appointmentTime={`${dateLabel.format(utcDay(dateKey.format(new Date(staffSlot.startsAt))))} · ${timeLabel.format(new Date(staffSlot.startsAt))} · ${calendar.timeZone}`}
          onClose={() => setStaffSlot(null)} onBooked={() => {
            setStaffSlot(null)
            setFeedback({ text: 'Appointment booked for the patient.' })
            setRevision(current => current + 1)
          }} />
      )}

      {calendar && (
        <section className={`${panel} mt-5 p-4 sm:p-6`}>
          <h2 className='text-xl font-semibold'>{t('Open hours')} · {dateLabel.format(utcDay(selected))}</h2>
          <form onSubmit={openHours} className='mt-4 flex flex-wrap items-end gap-3'>
            <label className='grid gap-1 text-sm'>{t('Start time')}
              <input className='input input-bordered w-full dark:bg-slate-900' name='start' type='time' step='1800' defaultValue='09:00' required />
            </label>
            <label className='grid gap-1 text-sm'>{t('End time')}
              <input className='input input-bordered w-full dark:bg-slate-900' name='end' type='time' step='1800' defaultValue='12:00' required />
            </label>
            <button type='submit' disabled={busy || selected < today} className='rounded-md bg-blue-700 px-4 py-2 text-white hover:bg-blue-800 disabled:opacity-50'>{t('Open 30-minute slots')}</button>
          </form>
          {feedback && <p className={`mt-3 text-sm ${feedback.error ? 'text-red-700 dark:text-red-300' : 'text-green-800 dark:text-green-300'}`} role='status'>{t(feedback.text)}</p>}
        </section>
      )}
    </>
  )
}

export default function DoctorCalendar() {
  const { t } = useTranslation()
  const { doctorId } = useParams()
  const [authUser] = useAuth()
  return (
    <>
      <Navbar />
      <main className='container mx-auto min-h-[65vh] max-w-screen-2xl px-6 pb-16 pt-28 md:px-20'>
        {authUser ? <Calendar key={`${authUser._id}:${doctorId}`} doctorId={doctorId} /> : (
          <p role='status'>{t(authUser === undefined ? 'Loading calendar…' : 'Sign in to open the doctor calendar.')}</p>
        )}
      </main>
      <Footer />
    </>
  )
}
