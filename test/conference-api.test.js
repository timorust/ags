import assert from "node:assert/strict"
import test from "node:test"
import Conference from "../model/conference.model.js"

process.env.STRIPE_DEMO_MODE = "true"
process.env.STRIPE_DEMO_SECRET_KEY = "sk_test_localverification"
const { default: conferenceRouter } = await import("../route/conference.route.js")

function readCatalog() {
  return new Promise((resolve, reject) => {
    const headers = new Map()
    const res = {
      setHeader(name, value) { headers.set(name, value) },
      set(name, value) { headers.set(name, value); return this },
      status(status) { this.statusCode = status; return this },
      json(data) { resolve({ status: this.statusCode, headers, data }) },
    }
    conferenceRouter({ method: "GET", url: "/conference" }, res, error => {
      reject(error || new Error("The conference router did not handle the request"))
    })
  })
}

test("the public catalog marks only the selected free conference and preserves demo payment data", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-02-15T12:00:00Z") })
  const window = {
    category: "Free",
    registrationOpensAt: "2027-02-01T00:00:00Z",
    registrationClosesAt: "2027-03-01T00:00:00Z",
  }
  const records = [
    Conference.hydrate({ ...window, name: "Earlier event", eventStartsAt: "2027-03-15T00:00:00Z" }),
    Conference.hydrate({ ...window, name: "Latest free event", eventStartsAt: "2027-04-15T00:00:00Z" }),
    Conference.hydrate({ ...window, name: "Paid demo", eventStartsAt: "2027-05-15T00:00:00Z", paymentEnabled: true, price: 100 }),
    Conference.hydrate({ name: "Legacy event", category: "Free" }),
  ]
  t.mock.method(Conference, "find", async () => records)

  const { status, headers, data } = await readCatalog()
  assert.equal(status, 200)
  assert.equal(headers.get("Cache-Control"), "no-store")
  assert.deepEqual(data.slice(0, records.length).map(item => [item.name, item.freeRegistrationAvailable]), [
    ["Earlier event", false], ["Latest free event", true], ["Paid demo", false], ["Legacy event", false],
  ])
  assert.equal(data[2].paymentDemo, true)
  assert.equal(data[2].paymentEnabled, true)
  assert.equal(data[2].price, 100)
})

test("the public catalog still returns legacy conferences when no free registration is open", async t => {
  t.mock.method(Conference, "find", async () => [Conference.hydrate({ name: "Legacy event" })])

  const { status, data } = await readCatalog()
  assert.equal(status, 200)
  assert.equal(data.length, 6)
  assert.equal(data[0].name, "Legacy event")
  assert.equal(data[0].freeRegistrationAvailable, false)
  assert.equal(data[0].paymentEnabled, false)
})

test("the public catalog includes the homepage's external events and prefers a stored version", async t => {
  const updated = Conference.hydrate({
    _id: "676bace0326a947b99e7b612",
    name: " World Glaucoma Congress (WGC 2025) ",
    title: "Updated description",
    url: "https://example.com/updated-wgc",
  })
  t.mock.method(Conference, "find", async () => [updated])

  const { status, data } = await readCatalog()
  assert.equal(status, 200)
  assert.equal(data[0].url, updated.url)
  assert.equal(data[0].title, updated.title)
  assert.deepEqual(data.slice(1).map(item => item.url), [
    "https://anzgsconference.com/",
    "https://www.americanglaucomasociety.net/meetings-events/annual-meeting",
    "https://www.sociedadglaucoma.com/",
    "https://subspecialtyday.ascrs.org/glaucoma-day",
  ])
  assert.ok(data.slice(1).every(item => item.freeRegistrationAvailable === false && item.paymentEnabled === false))
})
