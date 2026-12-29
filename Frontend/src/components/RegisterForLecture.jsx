import { useState, useEffect } from 'react'
import axios from 'axios'
import PropTypes from 'prop-types'
import Navbar from './Navbar'
import Footer from './Footer'
// import CountdownTimer from './CountdownTimer'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'

function RegisterLecture({ requestedConferenceId }) {

	const { t } = useTranslation()
	const [availability, setAvailability] = useState({ status: 'loading' })
	const { conference } = availability

	const [formData, setFormData] = useState({
		firstName: '',
		lastName: '',
		phone: '',
		age: '',
		lecture: '',
		email: '',
		identityCard: '',
		finCode: '',
	})

	const [isRegistered, setIsRegistered] = useState(false)
	const [isSubmitting, setIsSubmitting] = useState(false)
	const [errorMessage, setErrorMessage] = useState('')

	useEffect(() => {
		const controller = new AbortController()
		axios.get('/conference', { signal: controller.signal })
			.then(({ data }) => {
				const selected = data.find(item => item.freeRegistrationAvailable === true)
				const available = selected && (!requestedConferenceId || selected._id === requestedConferenceId)
				if (!controller.signal.aborted) {
					setAvailability(available ? { status: 'open', conference: selected } : { status: 'closed' })
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) setAvailability({ status: 'error' })
			})
		return () => controller.abort()
	}, [requestedConferenceId])

	const handleChange = e => {
		setFormData({ ...formData, [e.target.name]: e.target.value })
	}

	const handleSubmit = async e => {
		e.preventDefault()
		if (!conference || isSubmitting) return
		setIsSubmitting(true)
		setErrorMessage('')

		try {
			await axios.post('/registration', { ...formData, conferenceId: conference._id })
			setIsRegistered(true)
		} catch (error) {
			const code = error.response?.data?.code
			if (code === 'REGISTRATION_CLOSED') {
				setAvailability({ status: 'closed' })
			} else {
				setErrorMessage(code === 'ALREADY_REGISTERED'
					? 'You are already registered for this conference.' : 'Failed to register. Please try again.')
			}
		} finally {
			setIsSubmitting(false)
		}
	}

	return (
		<>
			<Navbar />
			{/* <CountdownTimer targetDate='2025-03-15T09:00:00' /> */}
			<div className='max-w-screen-2xl container mx-auto md:px-20 px-6 mb-6 pt-16'>
				<div className='pt-16 items-center justify-center text-center'>
					<h1 className='text-2xl md:text-4xl'>
						<span className='text-yellow-500'>{t('Conference registration')}!</span>
					</h1>
					{conference && <p className='mt-3 text-lg'>{t(conference.name)}</p>}
				</div>


				{!conference && (
					<div className='mt-8 text-center'>
						<p role='status'>{t(availability.status === 'loading' ? 'Checking registration availability…'
							: availability.status === 'error' ? 'Unable to check registration. Please try again.'
								: 'Registration is not open for this conference.')}</p>
						{availability.status !== 'loading' && <Link to='/meeting' className='mt-3 inline-block underline'>{t('Events')}</Link>}
					</div>
				)}

				{isRegistered ? (
					<div className='text-center mt-12'>
						<h2 className='text-2xl text-green-500'>
							{t('Thank you for registering')}!
						</h2>
						<p>{t('We look forward to seeing you at the lecture')}.</p>
					</div>
				) : conference && (
					<form onSubmit={handleSubmit} className='mt-12 max-w-lg mx-auto'>
						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('First Name')}
							</label>
							<input
								type='text'
								name='firstName'
								value={formData.firstName}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter your first name')}
								required
							/>
						</div>

						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Last Name')}
							</label>
							<input
								type='text'
								name='lastName'
								value={formData.lastName}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter your last name')}
								required
							/>
						</div>

						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Age')}
							</label>
							<input
								type='number'
								name='age'
								value={formData.age}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter your age')}
								required
							/>
						</div>


						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Experience years')}
							</label>
							<input
								type='text'
								name='lecture'
								value={formData.lecture}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter experience years')}
								required
							/>
						</div>


						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Identity card series and number')}
							</label>
							<input
								type='text'
								name='identityCard'
								value={formData.identityCard}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter identity card series and number')}
								required
							/>
						</div>

						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Fin Code')}
							</label>
							<input
								type='text'
								name='finCode'
								value={formData.finCode}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter your Fin Code')}
								required
							/>
						</div>

						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Phone')}
							</label>
							<input
								type='text'
								name='phone'
								value={formData.phone}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter your phone number')}
								required
							/>
						</div>

						<div className='mb-6'>
							<label className='block text-left text-gray-700 dark:bg-slate-900 dark:text-green-300'>
								{t('Email')}
							</label>
							<input
								type='email'
								name='email'
								value={formData.email}
								onChange={handleChange}
								className='w-full px-4 py-2 border rounded-md dark:bg-slate-900 dark:text-white'
								placeholder={t('Enter your email')}
								required
							/>
						</div>





						{errorMessage && <p role='alert' className='mb-4 text-red-600 dark:text-red-300'>{t(errorMessage)}</p>}
						<button
							type='submit'
							disabled={isSubmitting}
							className='w-full bg-green-500 text-white px-4 py-2 rounded-md'
						>
							{t('Register')}
						</button>
					</form>
				)}
			</div>
			<Footer />
		</>
	)
}

RegisterLecture.propTypes = { requestedConferenceId: PropTypes.string }

export default function RegisterForLecture() {
	const [params] = useSearchParams()
	const conferenceId = params.get('conferenceId')
	return <RegisterLecture key={conferenceId || ''} requestedConferenceId={conferenceId} />
}
