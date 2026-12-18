import nodemailer from "nodemailer";
import type { RsvpFields } from "./types";

export type Mail = { to: string; subject: string; text: string; messageId: string };

export interface Mailer {
  send(mail: Mail): Promise<void>;
}

export type Snapshot = { current: RsvpFields; previous: RsvpFields | null };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Authenticated SMTP. With a Gmail account and an app password this sends from
 * that Gmail address, so no custom website domain is needed.
 * Without the settings it refuses to send; the RSVP is still saved and the
 * notification stays owed for a later retry.
 */
export function createSmtpMailer(env: NodeJS.ProcessEnv = process.env): Mailer {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM } = env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    return {
      async send() {
        throw new Error("Email is not configured (SMTP_HOST, SMTP_USER, SMTP_PASS).");
      },
    };
  }
  const port = Number(SMTP_PORT) || 465;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port,
    secure: port === 465,
    // Credentials never travel unencrypted, except to a mail catcher on this machine.
    requireTLS: port !== 465 && !LOCAL_HOSTS.has(SMTP_HOST),
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 6000,
    greetingTimeout: 6000,
    socketTimeout: 8000,
  });
  const from = EMAIL_FROM || SMTP_USER;
  return {
    async send(mail) {
      try {
        await transport.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, messageId: mail.messageId });
      } catch (error) {
        throw Object.assign(error instanceof Error ? error : new Error("send failed"), { uncertain: deliveryUncertain(error) });
      }
    },
  };
}

/**
 * SMTP cannot promise exactly-once. If the connection breaks after the message
 * body was handed over but before the server's answer arrived, nobody knows
 * whether it was accepted. Failures before that point (connecting, signing in,
 * naming sender and recipient) are certain non-deliveries.
 */
export function deliveryUncertain(error: unknown): boolean {
  const e = (error ?? {}) as { code?: string; command?: string; responseCode?: number };
  if (typeof e.responseCode === "number") return false; // the server answered, and refused
  if (e.code === "EAUTH" || e.code === "EDNS" || e.code === "EENVELOPE" || e.code === "ECONNECTION") return false;
  if (e.command && /^(CONN|EHLO|HELO|STARTTLS|AUTH|MAIL|RCPT)/i.test(e.command)) return false;
  return e.command === "DATA" || e.code === "ETIMEDOUT" || e.code === "ESOCKET" || e.code === "ECONNRESET";
}

/**
 * For setup checks only (RSVP_EMAIL_TEST_LABEL=1): every notice is marked as a
 * test in its subject and first line. Never set this on the live site.
 */
export function labelledAsTest(mailer: Mailer): Mailer {
  return {
    send: (mail) =>
      mailer.send({
        ...mail,
        subject: `[TEST] ${mail.subject}`,
        text: `[TEST] This is a test from the JE27 website setup. It is NOT a real RSVP.\n\n${mail.text}`,
      }),
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const attendance = (f: RsvpFields) => (f.attending ? "Attending" : "Declining");
const partyLabel = (f: RsvpFields) => (f.party === "household" ? "Household" : "Individual");

function changes(previous: RsvpFields, current: RsvpFields): string[] {
  const rows: Array<[string, string, string]> = [
    ["Respondent", previous.name, current.name],
    ["Replying as", partyLabel(previous), partyLabel(current)],
    ["Household name", previous.householdName ?? "(none)", current.householdName ?? "(none)"],
    ["Attendance", attendance(previous), attendance(current)],
    ["Adults", String(previous.adults), String(current.adults)],
    ["Children", String(previous.children), String(current.children)],
    ["Total attending", String(previous.total), String(current.total)],
  ];
  return rows.filter(([, before, after]) => before !== after).map(([label, before, after]) => `- ${label}: ${before} -> ${after}`);
}

/** The notification for one saved revision. The Message-ID is fixed per revision. */
export function composeNotification(args: { rsvpId: string; revision: number; kind: "new" | "updated"; snapshot: Snapshot; to: string }): Mail {
  const { current, previous } = args.snapshot;
  const kindLabel = args.kind === "new" ? "New RSVP" : "Updated RSVP";
  const lines = [
    `${kindLabel} for Jennifer & Edward (JE27)`,
    "",
    `Status: ${args.kind === "new" ? "NEW response" : `UPDATED response (revision ${args.revision})`}`,
    `Respondent: ${current.name}`,
    `Replying as: ${partyLabel(current)}`,
    ...(current.party === "household" ? [`Household name: ${current.householdName ?? "(not given)"}`] : []),
    `Attendance: ${attendance(current)}`,
    `Adults (including the respondent): ${current.adults}`,
    `Children: ${current.children}`,
    `Total attending: ${current.total}`,
  ];
  if (args.kind === "updated" && previous) {
    lines.push("", "What changed:", ...changes(previous, current));
  }
  lines.push("", "Sent automatically by the JE27 wedding website.");
  const who = current.party === "household" && current.householdName ? `${current.name} (${current.householdName})` : current.name;
  const summary = current.attending ? `attending, ${plural(current.total, "guest", "guests")}` : "declining";
  return {
    to: args.to,
    subject: `JE27 RSVP ${args.kind === "new" ? "new" : "updated"}: ${who}, ${summary}`,
    text: lines.join("\n"),
    messageId: `<rsvp-${args.rsvpId}-r${args.revision}@je27.invalid>`,
  };
}
