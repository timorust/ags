import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

export default function SecretaryAppointment({ doctorId, slotId, appointmentTime, onClose, onBooked }) {
  const { t } = useTranslation()
  const input = useRef(null)
  const [code, setCode] = useState('')
  const [verified, setVerified] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const base = `/api/doctors/${encodeURIComponent(doctorId)}/secretary`

  useEffect(() => { input.current?.focus() }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`${base}${verified ? `/appointments/${slotId}` : '/patient'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim(), ...(verified && {
          confirmationId: verified.patient.confirmationId, requestId: verified.requestId,
        }) }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => ({}))
        if (result.code === 'INVALID_PATIENT_CODE' || response.status === 400) {
          setVerified(null)
          setError('The patient code is invalid, expired or already used.')
        } else if (result.code === 'SLOT_UNAVAILABLE') {
          setError('That time is no longer available. Choose another time.')
        } else {
          setError('Unable to complete the assisted booking.')
        }
        return
      }
      if (verified) onBooked()
      else setVerified({ patient: (await response.json()).patient, requestId: crypto.randomUUID() })
    } catch {
      setError('Unable to complete the assisted booking.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className='mt-5 rounded-2xl border border-slate-200 bg-base-100 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-800 sm:p-6'>
      <h2 className='text-xl font-semibold'>{t('Book for a patient')}</h2>
      <p className='mt-1 text-sm text-slate-600 dark:text-slate-300'>{appointmentTime}</p>
      <form className='mt-4 grid max-w-md gap-3' onSubmit={handleSubmit}>
        {!verified ? (
          <label className='grid gap-1 text-sm font-medium'>
            {t('Patient confirmation code')}
            <input ref={input} autoComplete='off' spellCheck={false} required pattern='[a-fA-F0-9]{32}' maxLength={32}
              className='input input-bordered w-full font-mono dark:bg-slate-900' value={code}
              onChange={event => setCode(event.target.value.trim())} />
          </label>
        ) : (
          <div className='rounded-lg bg-blue-50 p-3 text-sm dark:bg-slate-700' role='status'>
            <p className='font-semibold'>{t('Confirm the patient')}</p>
            <p className='mt-1'>{t('Patient initials')}: {verified.patient.initials} · {t('Email hint')}: {verified.patient.emailHint}</p>
          </div>
        )}
        {error && <p role='alert' className='text-sm text-red-700 dark:text-red-300'>{t(error)}</p>}
        <div className='flex flex-wrap gap-2'>
          <button type='submit' disabled={busy} className='rounded-md bg-blue-700 px-4 py-2 text-sm text-white hover:bg-blue-800 disabled:opacity-50'>
            {t(verified ? 'Confirm patient booking' : 'Verify patient code')}
          </button>
          {verified && <button type='button' disabled={busy} onClick={() => { setVerified(null); setCode(''); setError('') }} className='rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-600'>{t('Use a different code')}</button>}
          <button type='button' disabled={busy} onClick={onClose} className='rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-600'>{t('Close booking form')}</button>
        </div>
      </form>
    </section>
  )
}
