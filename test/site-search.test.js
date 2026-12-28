import assert from 'node:assert/strict'
import test from 'node:test'
import { conferenceAnchor, matchSiteContent } from '../Frontend/src/components/siteSearchContent.js'

const events = { to: '/meeting', title: 'Tədbirlər', keywords: 'Events' }
const conference = {
  to: `/meeting#${conferenceAnchor('123')}`,
  title: 'VI Conference of Azerbaijani Glaucomatologists',
  description: 'March 15, 2025',
}
const entries = [events, conference]

test('site search matches words across a title and description regardless of order and case', () => {
  assert.deepEqual(matchSiteContent(entries, '  2025  GLAUCOMA  '), [conference])
  assert.deepEqual(matchSiteContent(entries, '2025 unrelated'), [])
})

test('site search accepts localized titles and English aliases', () => {
  assert.deepEqual(matchSiteContent(entries, 'tedbirler'), [events])
  assert.deepEqual(matchSiteContent(entries, 'EVENTS'), [events])
})

test('site search does not show the entire index for blank or punctuation-only queries', () => {
  assert.deepEqual(matchSiteContent(entries, '   '), [])
  assert.deepEqual(matchSiteContent(entries, '?!'), [])
})
