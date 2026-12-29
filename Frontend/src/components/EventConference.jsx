import slick from 'react-slick'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import Cards from './Cards'
import 'slick-carousel/slick/slick.css'
import 'slick-carousel/slick/slick-theme.css'

// react-slick's CommonJS export is wrapped by some bundlers.
const Slider = typeof slick === 'function' ? slick : slick.default

function conferencePriority(item) {
  if (item.freeRegistrationAvailable === true) return 0
  if (item.paymentEnabled === true) return 1
  return item.category === 'External' ? 2 : 3
}

function EventConference() {
  const { t } = useTranslation()
  const [catalog, setCatalog] = useState({ status: 'loading', items: [] })

  useEffect(() => {
    const controller = new AbortController()
    fetch('/conference', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Unable to load conferences')
        return response.json()
      })
      .then(items => {
        if (!Array.isArray(items)) throw new Error('Unexpected conference response')
        if (!controller.signal.aborted) {
          setCatalog({ status: 'ready', items: items.sort((a, b) => conferencePriority(a) - conferencePriority(b)) })
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalog({ status: 'error', items: [] })
      })
    return () => controller.abort()
  }, [])

  const { status, items } = catalog
  const slides = (perPage) => ({
    slidesToShow: Math.min(perPage, items.length),
    slidesToScroll: Math.min(perPage, items.length),
    infinite: items.length > perPage,
    dots: items.length > perPage,
  })
  const settings = {
    ...slides(3),
    speed: 500,
    responsive: [
      { breakpoint: 600, settings: slides(2) },
      { breakpoint: 480, settings: slides(1) },
    ],
  }

  return (
    <div className="max-w-screen-2xl container mx-auto md:px-20 px-4 py-12">
      <h2 className="font-semibold text-2xl md:text-3xl pb-4 text-yellow-500">
        {t('Glaucoma conferences')}
      </h2>
      <div className="slider-container px-3 md:px-0">
        {status === 'loading' && <p role="status">{t('Loading conferences…')}</p>}
        {status === 'error' && <p role="status">{t('Conferences are unavailable. Try again later.')}</p>}
        {status === 'ready' && items.length === 0 && <p role="status">{t('No conferences are available.')}</p>}
        {items.length > 0 && (
          <Slider {...settings}>
            {items.map(item => (
              <div className="px-2" key={item._id}>
                <div className="flex justify-center">
                  <Cards item={item} />
                </div>
              </div>
            ))}
          </Slider>
        )}
      </div>
    </div>
  )
}

export default EventConference
