import { rsvp } from "../../content/site";

/**
 * Offset of a timezone at an instant, in milliseconds, read from the runtime's
 * own timezone database (ICU). Nothing here hard-codes Calgary's UTC offset.
 */
function offsetAt(timeZone: string, instant: Date): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The instant at which a wall-clock time ("2027-01-10T00:00:00") occurs in a timezone. */
export function zonedTimeToInstant(local: string, timeZone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(local);
  if (!m) throw new Error(`Not a local date-time: ${local}`);
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  let instant = wall - offsetAt(timeZone, new Date(wall));
  instant = wall - offsetAt(timeZone, new Date(instant));
  return new Date(instant);
}

/**
 * Alberta stopped changing its clocks in 2026: from tzdata 2026e, Calgary stays
 * on UTC-6 through the winter, so local midnight on 10 January 2027 is 06:00 UTC
 * (it would have been 07:00 UTC under the old rules). The instant is calculated
 * from the runtime's timezone data. Only if that data is older than the release
 * this was verified against (2026e, also checked against PostgreSQL's 2026f)
 * does the verified instant take its place, so an out-of-date host cannot keep
 * replies open an hour too long.
 */
const VERIFIED = { tzdata: "2026e", closesAt: rsvp.closesAtUtc };

export function resolveClosesAt(runtimeTzdata: string | undefined, computed: Date): Date {
  const current = typeof runtimeTzdata === "string" && /^\d{4}[a-z]+$/.test(runtimeTzdata) && runtimeTzdata >= VERIFIED.tzdata;
  return current ? computed : new Date(Math.min(computed.getTime(), Date.parse(VERIFIED.closesAt)));
}

/** First instant at which new replies and edits are refused: local midnight, 10 January 2027, in Calgary. */
export const RSVP_CLOSES_AT: Date = resolveClosesAt(
  (process.versions as Record<string, string | undefined>).tz,
  zonedTimeToInstant(rsvp.closesAtLocal, rsvp.timeZone),
);

export function rsvpIsOpen(now: Date): boolean {
  return now.getTime() < RSVP_CLOSES_AT.getTime();
}
