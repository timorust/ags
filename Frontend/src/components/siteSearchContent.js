export const sitePages = [
  { to: '/', title: 'Home', description: 'AGS', keywords: 'Azerbaijan Glaucoma Society ana səhifə qlaukoma' },
  { to: '/meeting', title: 'Events', description: 'Conferences and webinars', keywords: 'conference meetings events lectures tədbirlər konfrans vebinar' },
  { to: '/about', title: 'About', description: 'AboutTitle', keywords: 'about society glaucoma haqqında cəmiyyət' },
  { to: '/media', title: 'Media', description: 'MEDIA GALLERY', keywords: 'media videos youtube video qalereya' },
  { to: '/registration', title: 'Join', description: 'Conference registration', keywords: 'register registration signup join qoşulun qeydiyyat' },
  { to: '/list', title: 'Program', description: 'Conference program', keywords: 'program agenda schedule proqram cədvəl' },
]

export const conferenceAnchor = id => `conference-${id}`

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/ə/g, 'e')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

export function matchSiteContent(entries, query) {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return []

  const terms = normalizedQuery.split(' ')
  return entries.filter(({ title, description, keywords }) => {
    const text = normalize([title, description, keywords].join(' '))
    return terms.every(term => text.includes(term))
  })
}
