import { useAuth } from '../context/AuthProvider'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'
import { useState } from 'react'

function Logout() {
	const { t } = useTranslation()
	const [, setAuthUser] = useAuth()
	const [isSubmitting, setIsSubmitting] = useState(false)
	const handleLogout = async () => {
		setIsSubmitting(true)
		try {
			const response = await fetch('/user/logout', { method: 'POST' })
			if (!response.ok) throw new Error('Logout failed')
			setAuthUser(null)
			toast.success(t('Logout successfully'))
		} catch {
			toast.error(t('Unable to sign out. Please try again.'))
		} finally {
			setIsSubmitting(false)
		}
	}
	return (
		<div>
			<button
				type='button'
				disabled={isSubmitting}
				className='
      px-3 py-2 
      bg-pink-500 
      font-light 
      rounded-md 
      cursor-pointer 
      transition 
      duration-300 
      ease-in-out 
      hover:bg-pink-600 
      hover:shadow-lg
    '
				onClick={handleLogout}
			>
				{t('Logout')}
			</button>
		</div>

	)
}

export default Logout
