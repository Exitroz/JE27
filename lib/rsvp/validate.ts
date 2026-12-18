import { RsvpError, type FieldErrors, type RsvpFields } from "./types";

/** Text length guards keep a row and an email readable. They are not guest limits. */
export const NAME_MAX = 120;

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // Control characters (including line breaks) never belong in a name or an email subject.
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * A count is a JSON number that is a non-negative safe integer (0 to
 * 9,007,199,254,740,991). Strings, fractions, negatives, NaN, Infinity and
 * anything larger are refused. The database columns are bigint (up to
 * 9,223,372,036,854,775,807), so every accepted count, and every accepted
 * total, is stored exactly.
 */
function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value + 0 : null;
}

const WHOLE = "a whole number, written in digits, no larger than 9,007,199,254,740,991";

/**
 * Turns untrusted input into a reply. Counts must be non-negative safe integers;
 * no attendance cap is applied. The total is calculated here, never accepted.
 */
export function validateRsvp(input: unknown): RsvpFields {
  const body = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: FieldErrors = {};

  const name = cleanText(body.name);
  if (!name) errors.name = "Please add your name so the couple know who is replying.";
  else if (name.length > NAME_MAX) errors.name = `Please keep the name to ${NAME_MAX} characters.`;

  const party = body.party === "individual" || body.party === "household" ? body.party : null;
  if (!party) errors.party = "Please say whether you are replying as an individual or a household.";

  let householdName: string | null = null;
  if (party === "household" && body.householdName != null && body.householdName !== "") {
    const cleaned = cleanText(body.householdName);
    if (cleaned === null) errors.householdName = "The household name should be text.";
    else if (cleaned.length > NAME_MAX) errors.householdName = `Please keep the household name to ${NAME_MAX} characters.`;
    else householdName = cleaned || null;
  }

  if (typeof body.attending !== "boolean") errors.attending = "Please say whether you will attend.";
  const attending = body.attending === true;

  let adults = 0;
  let children = 0;
  if (attending) {
    const a = count(body.adults);
    const c = count(body.children ?? 0);
    if (a === null) errors.adults = `Adults should be ${WHOLE}, counting yourself.`;
    else if (a < 1) errors.adults = "Count yourself: at least 1 adult when attending.";
    if (c === null) errors.children = `Children should be ${WHOLE}, 0 or more.`;
    if (a !== null && c !== null && !Number.isSafeInteger(a + c)) {
      errors.adults = "Adults and children together are too many to add up exactly. Please enter smaller numbers.";
    }
    adults = a ?? 0;
    children = c ?? 0;
  }

  if (Object.keys(errors).length) throw new RsvpError("invalid", "Please check the highlighted answers.", errors);

  return {
    name: name as string,
    party: party as RsvpFields["party"],
    householdName,
    attending,
    adults,
    children,
    // Declining always means no one attending, whatever counts were sent.
    total: attending ? adults + children : 0,
  };
}
