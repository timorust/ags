export const clinicTimeZone = "Asia/Baku"
const dayMs = 86400000
const slotMs = 1800000
const offsetFormatter = new Intl.DateTimeFormat("en", { timeZone: clinicTimeZone, timeZoneName: "longOffset" })

function dayAtUtc(date) {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
    const midnight = new Date(`${date}T00:00:00Z`)
    return Number.isFinite(+midnight) && midnight.getUTCFullYear() >= 2000 && midnight.getUTCFullYear() <= 2100 &&
        midnight.toISOString().slice(0, 10) === date ? midnight : null
}

function localMidnight(date) {
    const utc = dayAtUtc(date)
    if (!utc) return null
    const zone = offsetFormatter.formatToParts(utc).find(part => part.type === "timeZoneName").value
    return new Date(`${date}T00:00:00${zone.replace("GMT", "") || "Z"}`)
}

export function calendarWindow(from) {
    const first = dayAtUtc(from)
    if (!first) return null
    const following = new Date(+first + 7 * dayMs).toISOString().slice(0, 10)
    return { $gte: localMidnight(from), $lt: localMidnight(following) }
}

export function bookingWindow(now = Date.now()) {
    return { $gt: new Date(now), $lte: new Date(now + 30 * dayMs) }
}

export function openingSlots({ date, start, end }, now = Date.now()) {
    const midnight = localMidnight(date)
    if (!midnight || typeof start !== "string" || typeof end !== "string" ||
        !/^(?:[01]\d|2[0-3]):(?:00|30)$/.test(start) ||
        !/^(?:(?:[01]\d|2[0-3]):(?:00|30)|24:00)$/.test(end) || start >= end) return null
    const at = value => {
        const [hour, minute] = value.split(":").map(Number)
        return +midnight + (hour * 60 + minute) * 60000
    }
    const first = at(start)
    const last = at(end)
    if (first <= now || last > now + 30 * dayMs) return null
    return Array.from({ length: (last - first) / slotMs }, (_, index) => {
        const time = first + index * slotMs
        return { startsAt: new Date(time), endsAt: new Date(time + slotMs) }
    })
}
