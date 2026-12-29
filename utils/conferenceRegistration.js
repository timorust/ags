export function findLatestOpenFreeConference(conferences, now = new Date()) {
    let latest = null

    for (const conference of conferences) {
        const { category, paymentEnabled, eventStartsAt, registrationOpensAt, registrationClosesAt } = conference
        if (category !== "Free" || paymentEnabled === true ||
            !(eventStartsAt instanceof Date) || !Number.isFinite(eventStartsAt.getTime()) ||
            !(registrationOpensAt instanceof Date) || !(registrationClosesAt instanceof Date) ||
            !(registrationOpensAt <= now && now < registrationClosesAt)) continue

        if (!latest || eventStartsAt > latest.eventStartsAt ||
            (eventStartsAt.getTime() === latest.eventStartsAt.getTime() && String(conference._id) < String(latest._id))) {
            latest = conference
        }
    }

    return latest
}
