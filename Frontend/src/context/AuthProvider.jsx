import { createContext, useContext, useEffect, useState } from 'react'

export const AuthContext = createContext()
export default function AuthProvider({ children }) {
	const [authUser, setAuthUser] = useState(undefined)
	useEffect(() => {
		const controller = new AbortController()
		localStorage.removeItem('Users')
		fetch('/user/me', { signal: controller.signal, cache: 'no-store' })
			.then(response => response.ok ? response.json() : null)
			.then(data => setAuthUser(current => current === undefined ? data?.user ?? null : current))
			.catch(() => {
				if (!controller.signal.aborted) setAuthUser(current => current === undefined ? null : current)
			})
		return () => controller.abort()
	}, [])
	return (
		<AuthContext.Provider value={[authUser, setAuthUser]}>
			{children}
		</AuthContext.Provider>
	)
}
export const useAuth = () => useContext(AuthContext)
