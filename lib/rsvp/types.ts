export type Party = "individual" | "household";

/** A validated reply. Counts and the total are always the server's own. */
export type RsvpFields = {
  name: string;
  party: Party;
  householdName: string | null;
  attending: boolean;
  adults: number;
  children: number;
  total: number;
};

/** What an authorised guest gets back. No record id, no token, no hashes. */
export type RsvpView = RsvpFields & { revision: number; updatedAt: string };

export type FieldErrors = Partial<Record<"name" | "party" | "householdName" | "attending" | "adults" | "children" | "createKey", string>>;

export type RsvpErrorCode = "invalid" | "closed" | "not_found" | "unauthorised" | "rate_limited";

export class RsvpError extends Error {
  constructor(
    public code: RsvpErrorCode,
    message: string,
    public fields?: FieldErrors,
    /** Seconds until a rate-limited caller may try again. */
    public retryAfter?: number,
  ) {
    super(message);
  }
}
