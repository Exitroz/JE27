// Sends ONE clearly labelled test notification through the SMTP settings in
// .env.local, using the website's own mail code. Run: npm run verify:email
// It prints the sending address and the outcome, never the password.
import { existsSync } from "node:fs";
import { rsvp } from "../content/site";
import { composeNotification, createSmtpMailer, deliveryUncertain } from "../lib/rsvp/mailer";

if (!existsSync(".env.local")) {
  console.error("No .env.local file found in the project folder.");
  process.exit(2);
}
process.loadEnvFile(".env.local");
const missing = ["SMTP_HOST", "SMTP_USER", "SMTP_PASS"].filter((k) => !process.env[k]);
if (missing.length) {
  console.error(`.env.local is missing: ${missing.join(", ")}`);
  process.exit(2);
}
const to = process.env.RSVP_NOTIFY_TO || rsvp.notifyEmail;
const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
const mail = composeNotification({
  rsvpId: `verification-${stamp}`,
  revision: 1,
  kind: "new",
  to,
  snapshot: { previous: null, current: { name: "TEST ONLY, not a real guest", party: "household", householdName: "Website email check", attending: true, adults: 2, children: 1, total: 3 } },
});
mail.subject = `[TEST] ${mail.subject}`;
mail.text = `This is a test from the JE27 website setup. It is not a real RSVP.\n\n${mail.text}`;
console.log(`Sending one test email from ${process.env.SMTP_USER} via ${process.env.SMTP_HOST}:${process.env.SMTP_PORT || 465} to ${to} ...`);
try {
  await createSmtpMailer().send(mail);
  console.log(`PASS  The mail server accepted the message. Subject: "${mail.subject}"`);
  console.log("Now check that inbox (and its Spam folder) to confirm it arrived.");
} catch (error) {
  const e = error as { code?: string; responseCode?: number; message?: string };
  console.log(`FAIL  ${e.code ?? "error"}${e.responseCode ? ` ${e.responseCode}` : ""}: ${(e.message ?? "").slice(0, 200)}`);
  console.log(deliveryUncertain(error) ? "Delivery is uncertain: the connection broke after the message was handed over." : "Nothing was sent.");
  process.exit(1);
}
