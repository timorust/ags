import { useTranslation } from 'react-i18next'

const VideoWithDescription = () => {

	const { t } = useTranslation()
	return (
		<div className='max-w-screen-2xl container mx-auto md:px-20 px-4 mt-20 pt-16 dark:bg-slate-800 dark:text-white'>
			<div className='mb-5 flex flex-col items-center gap-8 md:flex-row md:gap-12'>
				<div className='w-full min-w-0 md:flex-1'>
					<div className='aspect-video overflow-hidden rounded-lg shadow-xl'>
						{/* שימוש בכתובת נכונה להטמעה */}
						<iframe
							className='block h-full w-full'
							src="https://www.youtube.com/embed/1VkN_jg82WA" 
							title="YouTube video player"
							allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
							allowFullScreen
						></iframe>
					</div>
				</div>

				<div className='w-full min-w-0 md:flex-1'>
					<h3 className="font-semibold text-2xl md:text-3xl pb-4">
						<span className="text-blue-500">{t('Our call to fight glaucoma')}</span>
					</h3>
					<ul className="mb-5 sm:mb-7 sm:text-lg text-gray-500 dark:text-gray-300 font-light">
						<li>{t('Early Detection and Regular Screenings')}!!!</li>
						<li>{t('Effective Treatment')}!!!</li>
						<li>{t('Research and Innovation')}!!!</li>
						<li>{t('Patient Education')}!!!</li>
						<li>{t('Advocacy and Support')}!!!</li>
						<li>{t('Lifestyle and Risk Management')}!!!</li>
					</ul>
				</div>

			</div>
		</div>
	)
}

export default VideoWithDescription
