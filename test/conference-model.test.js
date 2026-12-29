import assert from "node:assert/strict"
import test from "node:test"
import Conference from "../model/conference.model.js"
import { findLatestOpenFreeConference } from "../utils/conferenceRegistration.js"

const schedule = {
  eventStartsAt: "2027-03-15T09:00:00+04:00",
  registrationOpensAt: "2027-02-01T09:00:00+04:00",
  registrationClosesAt: "2027-03-14T18:00:00+04:00",
}

test("existing conferences remain valid without scheduling fields", async () => {
  const conference = Conference.hydrate({
    name: "Legacy conference",
    title: "March 15, 2025",
    price: 100,
    paymentEnabled: true,
  })

  await conference.validate()
  const data = conference.toObject()
  for (const field of Object.keys(schedule)) assert.equal(Object.hasOwn(data, field), false)
  assert.equal(data.price, 100)
  assert.equal(data.paymentEnabled, true)
})

test("conference scheduling fields preserve instants with timezone offsets", async () => {
  const conference = new Conference({ name: "Scheduled conference", ...schedule })

  await conference.validate()
  for (const [field, date] of Object.entries(schedule)) {
    assert.ok(conference[field] instanceof Date)
    assert.equal(conference[field].toISOString(), new Date(date).toISOString())
  }
})

test("conference scheduling rejects invalid date values", async () => {
  const conference = new Conference({ registrationOpensAt: "not a date" })

  await assert.rejects(conference.validate(), error =>
    error.errors?.registrationOpensAt?.name === "CastError")
})

test("registration cannot close before or at its opening, including when editing an existing conference", async () => {
  const conference = Conference.hydrate(schedule)
  await conference.validate()

  for (const date of [conference.registrationClosesAt, "2027-03-15T08:00:00+04:00"]) {
    conference.registrationOpensAt = date
    await assert.rejects(conference.validate(), error =>
      error.errors?.registrationClosesAt?.message === "Registration must close after it opens")
  }
})

const openConference = {
  _id: "01",
  category: "Free",
  eventStartsAt: new Date(schedule.eventStartsAt),
  registrationOpensAt: new Date(schedule.registrationOpensAt),
  registrationClosesAt: new Date(schedule.registrationClosesAt),
}

test("the latest open free conference excludes paid, closed, future-registration and incomplete records", () => {
  const latest = { ...openConference, _id: "02", eventStartsAt: new Date("2027-04-15T00:00:00Z") }
  const records = [
    { ...latest, _id: "03", eventStartsAt: new Date("2027-05-15T00:00:00Z"), paymentEnabled: true },
    { ...latest, _id: "04", registrationClosesAt: new Date("2027-02-03T00:00:00Z") },
    { ...latest, _id: "05", registrationOpensAt: new Date("2027-03-01T00:00:00Z") },
    { ...latest, _id: "06", registrationOpensAt: null },
    { ...latest, _id: "07", category: "active" },
    { ...latest, _id: "08", eventStartsAt: new Date(NaN) },
    openConference,
    latest,
  ]

  assert.equal(findLatestOpenFreeConference(records, new Date("2027-02-15T00:00:00Z")), latest)
})

test("opening is inclusive and closing is exclusive", () => {
  assert.equal(findLatestOpenFreeConference([openConference], openConference.registrationOpensAt), openConference)
  assert.equal(findLatestOpenFreeConference([openConference], openConference.registrationClosesAt), null)
})

test("selection moves to the newer event when its registration opens", () => {
  const newer = {
    ...openConference,
    _id: "02",
    eventStartsAt: new Date("2027-04-15T00:00:00Z"),
    registrationOpensAt: new Date("2027-03-01T00:00:00Z"),
  }
  const beforeOpening = new Date(newer.registrationOpensAt.getTime() - 1)
  const conferences = [openConference, newer]

  assert.equal(findLatestOpenFreeConference(conferences, beforeOpening), openConference)
  assert.equal(findLatestOpenFreeConference(conferences, newer.registrationOpensAt), newer)
})

test("conferences with the same start time are selected consistently by identifier", () => {
  const other = { ...openConference, _id: "02" }
  assert.equal(findLatestOpenFreeConference([other, openConference], openConference.registrationOpensAt), openConference)
})
