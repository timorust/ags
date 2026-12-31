import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Menu, Moon, Search, Sun, X } from 'lucide-react'
import banner from '../assets/banner.png'
import { useAuth } from '../context/AuthProvider'
import LanguageSwitcher from './LanguageSwitcher'
import Login from './Login'
import Logout from './Logout'
import SiteSearchForm from './SiteSearchForm'

const navigation = [
  { to: '/', label: 'Home' },
  { to: '/meeting', label: 'Events' },
  { to: '/doctors', label: 'Book an appointment' },
  { to: '/about', label: 'About' },
  { to: '/media', label: 'Media' },
  { to: '/registration', label: 'Join' },
  { to: '/list', label: 'Program' },
]

const iconButton = 'inline-flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-base-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500'

function Navbar() {
  const { t } = useTranslation()
  const [authUser] = useAuth()
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') === 'dark' ? 'dark' : 'light')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef(null)
  const location = useLocation()
  const dark = theme === 'dark'

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [dark, theme])

  useEffect(() => {
    setMenuOpen(false)
  }, [location])

  function closeOnEscape(event) {
    if (event.key !== 'Escape' || !menuOpen) return
    setMenuOpen(false)
    menuButton.current?.focus()
  }

  return (
    <header className='fixed inset-x-0 top-0 z-50 border-b border-slate-200 bg-base-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white'>
      <nav
        aria-label={t('Main navigation')}
        className='relative mx-auto flex min-h-16 max-w-screen-2xl items-center gap-2 px-3 sm:gap-4 sm:px-6'
        onKeyDown={closeOnEscape}
      >
        <button
          ref={menuButton}
          type='button'
          className={`${iconButton} xl:hidden`}
          aria-label={t('Main menu')}
          aria-controls='main-navigation-links'
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={20} aria-hidden='true' /> : <Menu size={20} aria-hidden='true' />}
        </button>
        <Link to='/' aria-label={t('Home')} className='flex shrink-0 items-center gap-2 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500'>
          <img src={banner} alt='' className='size-8 object-contain' />
          <span className='hidden text-2xl font-bold text-yellow-800 dark:text-yellow-400 sm:inline'>{t('AGS')}</span>
        </Link>

        <ul
          id='main-navigation-links'
          className={`${menuOpen ? 'flex' : 'hidden'} absolute inset-x-0 top-full flex-col gap-1 border-b border-slate-200 bg-base-100 p-3 shadow-lg dark:border-slate-700 dark:bg-slate-800 xl:static xl:flex xl:flex-row xl:items-center xl:gap-1 xl:border-none xl:bg-transparent xl:p-0 xl:shadow-none xl:dark:bg-transparent`}
        >
          {navigation.map(({ to, label }) => (
            <li key={to}>
              <NavLink
                to={to}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => `block whitespace-nowrap rounded px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 ${isActive ? 'bg-amber-50 font-semibold text-amber-900 dark:bg-slate-700 dark:text-yellow-300' : 'text-blue-800 hover:bg-slate-100 dark:text-blue-200 dark:hover:bg-slate-700'}`}
              >
                {t(label)}
              </NavLink>
            </li>
          ))}
        </ul>

        <div className='ml-auto flex shrink-0 items-center gap-1 sm:gap-3'>
          <div className='hidden w-52 2xl:block'>
            <SiteSearchForm />
          </div>
          <Link className={`${iconButton} 2xl:hidden`} to='/search' aria-label={t('Search the site')}>
            <Search size={20} aria-hidden='true' />
          </Link>
          <button
            type='button'
            className={iconButton}
            aria-label={t('Dark mode')}
            aria-pressed={dark}
            onClick={() => setTheme(dark ? 'light' : 'dark')}
          >
            {dark ? <Sun size={20} aria-hidden='true' /> : <Moon size={20} aria-hidden='true' />}
          </button>
          {authUser ? <Logout /> : (
            <div>
              <button
                type='button'
                className='rounded-md bg-green-700 px-2.5 py-2 text-sm text-white hover:bg-green-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 sm:px-3'
                onClick={() => document.getElementById('my_modal_3').showModal()}
              >
                {t('Login')}
              </button>
              <Login />
            </div>
          )}
          <LanguageSwitcher />
        </div>
      </nav>
    </header>
  )
}

export default Navbar
