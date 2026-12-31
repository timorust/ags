import Home from './home/Home'
import { Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { useAuth } from './context/AuthProvider'
import './i18n'
import Meetings from './meetings/Meetings'
import Signup from './components/Signup'
// import SendEmail from './components/Contact'
import About from './components/About'
import RegisterLecture from './components/RegisterForLecture'
import DataTable from './components/DataTable'
import VideoMeeting from './components/VideoMeeting'
import SiteSearch from './components/SiteSearch'
import Doctors from './components/Doctors'
import DoctorReview from './components/DoctorReview'
import DoctorCalendar from './components/DoctorCalendar'
import BookAppointment from './components/BookAppointment'
import MyAppointments from './components/MyAppointments'

function App() {
	const [authUser] = useAuth()
	return (
		<>
			<div className='dark:bg-slate-900 dark:text-white'>
				<Routes>
					<Route path='/' element={<Home />} />
					<Route path='/list' element={<DataTable />} />
					<Route path='/media' element={<VideoMeeting />} />
					<Route
						path="/signup"
						element={
							authUser ? (
								<Navigate to="/registration" />
							) : (
								<Signup />
							)
						}
					/>
					<Route
						path='/registration'
						element={<RegisterLecture />}
					/>
					<Route path='/meeting' element={<Meetings />} />
					<Route path='/search' element={<SiteSearch />} />
					<Route path='/doctors' element={<Doctors />} />
					<Route path='/doctors/review' element={<DoctorReview />} />
					<Route path='/doctors/:doctorId/calendar' element={<DoctorCalendar />} />
					<Route path='/doctors/:doctorId/appointments' element={<BookAppointment />} />
					<Route path='/my-appointments' element={<MyAppointments />} />
					{/* <Route path='/contact' element={<SendEmail />} /> */}
					<Route path='/about' element={<About />} />
				</Routes>
				<Toaster />
			</div>
		</>
	)
}

export default App
