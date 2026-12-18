// End-to-end RSVP checks: the built site (next start) + a disposable PostgreSQL in
// Docker + a local mail catcher speaking authenticated SMTP + a real Chrome.
// Run: npm run build && npm run test:http
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import puppeteer from "puppeteer-core";
import { createTestDatabase, ensurePostgres, startMailCatcher, startPostgres, stopPostgres } from "./helpers.mjs";

const PORT = 3028;
const BASE = `http://localhost:${PORT}`;
const SMTP_PORT = 2527;
const CRON_SECRET = "local-test-cron-secret-0001";
const SHOTS = "docs/screenshots/stage-3";
const CHROME = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
mkdirSync(SHOTS, { recursive: true });

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = () => crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");

const work = mkdtempSync(join(tmpdir(), "je27-"));
const clockFile = join(work, "clock.txt");
const setClock = (iso) => (iso ? writeFileSync(clockFile, iso) : rmSync(clockFile, { force: true }));

let serverLog = "";
function startServer(env, port = PORT) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => (serverLog += d));
  child.stderr.on("data", (d) => (serverLog += d));
  return child;
}
async function waitForServer(port = PORT) {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`http://localhost:${port}/api/rsvp`)).ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error("The site did not start.");
}
const stopServer = (child) => new Promise((resolve) => (child.once("exit", resolve), child.kill()));

const api = async (method, { token, body, headers } = {}) => {
  const res = await fetch(`${BASE}/api/rsvp`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
};

await ensurePostgres();
const database = await createTestDatabase();
let mail = await startMailCatcher(SMTP_PORT);
const env = {
  DATABASE_URL: database.url,
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: String(SMTP_PORT),
  SMTP_USER: mail.user,
  SMTP_PASS: mail.pass,
  EMAIL_FROM: "JE27 RSVP <test-sender@example.test>",
  CRON_SECRET,
  RSVP_NOTIFICATIONS: "send",
  RSVP_NOTIFY_TO: "edwardezeanaka@gmail.com", // delivered only to the local mail catcher
  RSVP_EMAIL_TEST_LABEL: "",
  RSVP_RATE_REQUESTS: "off",
  RSVP_RATE_CREATES: "off",
  RSVP_RATE_EDITS: "off",
  RSVP_TEST_MODE: "1",
  RSVP_TEST_CLOCK_FILE: clockFile,
};
const sql = async (text, params) => {
  const c = new pg.Client({ connectionString: database.url });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
};
const rsvpCount = async () => Number((await sql("SELECT count(*) AS n FROM rsvps"))[0].n);

let server = startServer(env);
let browser;
const tokens = [];
try {
  await waitForServer();

  // ---------- Status ----------
  let r = await api("GET");
  check("Status: open, cutoff 2027-01-10T06:00:00Z (midnight in Calgary), database available", r.status === 200 && r.data.open === true && r.data.closesAt === "2027-01-10T06:00:00.000Z" && r.data.available === true && !("response" in r.data), JSON.stringify(r.data));

  // ---------- Create, duplicate, read ----------
  const k1 = key();
  const first = { createKey: k1, name: "Http Individual", party: "individual", attending: true, adults: 1, children: 0 };
  r = await api("POST", { body: first });
  const t1 = r.data?.editToken;
  tokens.push(t1);
  check("Create individual: 201, saved, total 1, private token returned", r.status === 201 && r.data.saved && r.data.created && r.data.response.total === 1 && /^[\w-]{43}$/.test(t1));
  check("Create response exposes no record id or hash", !/"id"|hash|salt/i.test(JSON.stringify(r.data)));
  await sleep(200);
  check("Email: new-response notice delivered over authenticated SMTP to edwardezeanaka@gmail.com", mail.messages.length === 1 && mail.messages[0].to[0] === "edwardezeanaka@gmail.com" && mail.messages[0].from === "test-sender@example.test" && /JE27 RSVP new: Http Individual, attending, 1 guest/.test(mail.messages[0].subject) && /Status: NEW response/.test(mail.messages[0].text), mail.messages[0]?.subject);

  const again = await Promise.all([api("POST", { body: first }), api("POST", { body: first }), api("POST", { body: { ...first, adults: 9 } })]);
  check("Repeated and retried create: no new record, same token, no second email", again.every((a) => a.status === 200 && a.data.created === false && a.data.editToken === t1 && a.data.response.adults === 1) && (await rsvpCount()) === 1 && mail.messages.length === 1);

  r = await api("POST", { body: { createKey: key(), name: "Http Household", party: "household", householdName: "The Http Family", attending: true, adults: 2, children: 3, total: 50 } });
  const t2 = r.data?.editToken;
  tokens.push(t2);
  check("Create household with children: server total 5 (client total ignored)", r.status === 201 && r.data.response.total === 5 && r.data.response.householdName === "The Http Family");
  r = await api("POST", { body: { createKey: key(), name: "Http Decline", party: "individual", attending: false, adults: 3, children: 2 } });
  tokens.push(r.data?.editToken);
  check("Create decline: zero attending", r.status === 201 && r.data.response.total === 0 && r.data.response.adults === 0);
  r = await api("POST", { body: { createKey: key(), name: "Http Large", party: "household", attending: true, adults: 500, children: 21 } });
  tokens.push(r.data?.editToken);
  check("No 20-person limit: 500 adults and 21 children accepted, total 521", r.status === 201 && r.data.response.total === 521);

  const before = await rsvpCount();
  const bad = [];
  for (const patch of [{ adults: -1 }, { adults: 2.5 }, { adults: "3" }, { adults: 0 }, { adults: 9007199254740993 }, { children: -1 }, { name: "" }, { createKey: "short" }]) {
    bad.push((await api("POST", { body: { ...first, createKey: key(), ...patch } })).status);
  }
  const form = await fetch(`${BASE}/api/rsvp`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "name=x" });
  check("Invalid input refused with 422 and nothing stored", bad.every((s) => s === 422) && form.status === 422 && (await rsvpCount()) === before, bad.join(","));

  // ---------- Authorisation ----------
  r = await api("GET", { token: t1 });
  check("Read with the edit token returns that reply", r.status === 200 && r.data.response.name === "Http Individual" && r.data.response.revision === 1);
  const [{ id }] = await sql("SELECT id FROM rsvps WHERE respondent_name = 'Http Individual'");
  const change = { name: "Intruder", party: "individual", attending: false };
  const flipped = t1.slice(0, -1) + (t1.endsWith("A") ? "B" : "A");
  const denied = [
    (await api("PUT", { body: change })).status,
    (await api("PUT", { token: flipped, body: change })).status,
    (await api("PUT", { token: id, body: change })).status,
    (await api("GET", { token: flipped })).status,
    (await api("GET", { token: id })).status,
    (await api("GET", { token: "Http Individual" })).status,
    (await fetch(`${BASE}/api/rsvp?id=${id}`).then((x) => x.json())).response === undefined ? 200 : 0,
    (await fetch(`${BASE}/api/rsvp?name=Http`).then((x) => x.json())).response === undefined ? 200 : 0,
    (await fetch(`${BASE}/api/rsvp/${id}`)).status,
    (await fetch(`${BASE}/api/rsvp/notifications`)).status,
    (await fetch(`${BASE}/api/rsvp/notifications`, { headers: { Authorization: "Bearer wrong" } })).status,
  ];
  check("Unauthorised read/update refused: no token 401, wrong token or record id 404, no list, search or id route", denied.join(",") === "401,404,404,404,404,404,200,200,404,401,401", denied.join(","));
  r = await api("GET", { token: t1 });
  check("After the refused attempts the reply is unchanged", r.data.response.name === "Http Individual" && r.data.response.revision === 1);

  // ---------- Edit ----------
  const sentBefore = mail.messages.length;
  r = await api("PUT", { token: t1, body: { name: "Http Individual", party: "individual", attending: true, adults: 2, children: 1 } });
  await sleep(200);
  const upd = mail.messages.at(-1);
  check("Edit updates the existing record (revision 2, total 3, same row count)", r.status === 200 && r.data.changed && r.data.response.revision === 2 && r.data.response.total === 3 && (await rsvpCount()) === before);
  check("Email: update notice lists the changes", mail.messages.length === sentBefore + 1 && /JE27 RSVP updated/.test(upd.subject) && /UPDATED response \(revision 2\)/.test(upd.text) && /- Adults: 1 -> 2/.test(upd.text) && /- Total attending: 1 -> 3/.test(upd.text));
  r = await api("PUT", { token: t1, body: { name: "Http Individual", party: "individual", attending: true, adults: 2, children: 1 } });
  check("Identical edit: nothing changed, no new revision, no email", r.status === 200 && r.data.changed === false && r.data.response.revision === 2 && mail.messages.length === sentBefore + 1);

  // ---------- Persistence across restarts ----------
  await stopServer(server);
  server = startServer(env);
  await waitForServer();
  r = await api("GET", { token: t1 });
  check("Persistence: reply intact after the web server restarts", r.status === 200 && r.data.response.total === 3 && r.data.response.revision === 2);
  stopPostgres();
  await startPostgres();
  await sleep(500);
  r = await api("GET", { token: t2 });
  if (r.status !== 200) r = await api("GET", { token: t2 });
  check("Persistence: reply intact after the database server restarts", r.status === 200 && r.data.response.total === 5);

  // ---------- Email failure and retry ----------
  await mail.close();
  const kept = mail.messages;
  r = await api("POST", { body: { createKey: key(), name: "Http MailDown", party: "individual", attending: true, adults: 1, children: 1 } });
  const t3 = r.data?.editToken;
  tokens.push(t3);
  let note = (await sql("SELECT n.status, n.attempts FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Http MailDown'"))[0];
  check("Email service down: the RSVP is still saved and confirmed", r.status === 201 && r.data.saved && (await api("GET", { token: t3 })).data.response.total === 2);
  check("Email service down: delivery recorded as failed, 1 attempt", note?.status === "failed" && note?.attempts === 1, JSON.stringify(note));
  mail = await startMailCatcher(SMTP_PORT);
  const retryCall = () => fetch(`${BASE}/api/rsvp/notifications`, { method: "POST", headers: { Authorization: `Bearer ${CRON_SECRET}` } }).then((x) => x.json());
  const countBefore = await rsvpCount();
  const [ra, rb] = await Promise.all([retryCall(), retryCall()]);
  const rc = await retryCall();
  await sleep(200);
  note = (await sql("SELECT n.status, n.attempts FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Http MailDown'"))[0];
  check("Retry: the owed email is sent exactly once, even with two retries at once", ra.sent + rb.sent === 1 && mail.messages.filter((m) => m.subject.includes("Http MailDown")).length === 1 && note.status === "sent", JSON.stringify([ra, rb]));
  check("Retry again: nothing to send, no duplicate RSVP or email", rc.attempted === 0 && rc.sent === 0 && mail.messages.length === 1 && (await rsvpCount()) === countBefore, JSON.stringify(rc));
  check("Retry endpoint returns counts only, no guest details", Object.keys(ra).sort().join(",") === "attempted,exhausted,failed,ran,sent,suppressed");
  mail.messages.push(...kept);

  // ---------- Database failure ----------
  stopPostgres();
  const kd = key();
  const downBody = { createKey: kd, name: "Http DbDown", party: "individual", attending: true, adults: 1, children: 0 };
  const mailsBefore = mail.messages.length;
  r = await api("POST", { body: downBody });
  const downRead = await api("GET", { token: t1 });
  const stillUp = await fetch(BASE + "/");
  check("Database down: create answers 503 'not saved', no confirmation, no email", r.status === 503 && r.data.error === "unavailable" && !r.data.saved && /Nothing was recorded/.test(r.data.message) && mail.messages.length === mailsBefore, `${r.status}`);
  check("Database down: reading a reply answers 503; the invitation page still loads", downRead.status === 503 && stillUp.status === 200);
  await startPostgres();
  await sleep(500);
  r = await api("POST", { body: downBody });
  if (r.status === 503) r = await api("POST", { body: downBody });
  tokens.push(r.data?.editToken);
  check("Database back: the same request retried is saved once", r.status === 201 && Number((await sql("SELECT count(*) AS n FROM rsvps WHERE respondent_name = 'Http DbDown'"))[0].n) === 1);

  // ---------- Cutoff over HTTP ----------
  setClock("2027-01-10T05:59:59.000Z");
  r = await api("POST", { body: { createKey: key(), name: "Http LastMinute", party: "individual", attending: true, adults: 1, children: 0 } });
  const t4 = r.data?.editToken;
  tokens.push(t4);
  const lastEdit = await api("PUT", { token: t4, body: { name: "Http LastMinute", party: "individual", attending: true, adults: 2, children: 0 } });
  check("11:59:59 p.m. on 9 January, Calgary: create and edit accepted", r.status === 201 && lastEdit.status === 200 && lastEdit.data.response.total === 2);
  setClock("2027-01-10T06:00:00.000Z");
  const n = await rsvpCount();
  const lateCreate = await api("POST", { body: { createKey: key(), name: "Http Late", party: "individual", attending: true, adults: 1, children: 0 } });
  const lateEdit = await api("PUT", { token: t4, body: { name: "Http LastMinute", party: "individual", attending: false } });
  const lateStatus = await api("GET");
  const lateRead = await api("GET", { token: t4 });
  check("Midnight, 10 January, Calgary: create and edit refused (403 closed), nothing stored", lateCreate.status === 403 && lateCreate.data.error === "closed" && lateEdit.status === 403 && (await rsvpCount()) === n);
  check("After the cutoff: status says closed; the owner can still read the unchanged reply", lateStatus.data.open === false && lateRead.status === 200 && lateRead.data.response.total === 2 && lateRead.data.response.revision === 2);
  setClock(null);

  // ---------- Browser ----------
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const outside = [];
  const openPage = async (url, width = 390, height = 844) => {
    const page = await browser.newPage();
    await page.setViewport({ width, height });
    page.errors = [];
    page.on("pageerror", (e) => page.errors.push(String(e)));
    page.on("request", (q) => {
      if (!q.url().startsWith(BASE)) outside.push(q.url() + " | " + (q.headers().referer ?? ""));
    });
    await page.goto(url, { waitUntil: "networkidle2" });
    return page;
  };
  const read = (page) =>
    page.evaluate(() => ({
      name: document.querySelector('input[name="name"]')?.value,
      household: document.querySelector('input[name="household"]')?.value ?? null,
      adults: document.querySelector('input[name="adults"]')?.value ?? null,
      children: document.querySelector('input[name="children"]')?.value ?? null,
      total: document.querySelector(".rsvp-total output")?.textContent.trim(),
      saved: document.querySelector(".rsvp-saved")?.innerText ?? "",
      link: document.querySelector(".edit-link input")?.value ?? "",
      problem: document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent.trim() ?? "",
      button: document.querySelector(".rsvp-form button[type=submit]")?.textContent.trim() ?? "",
      notice: document.querySelector(".rsvp-notice")?.innerText ?? "",
      hash: location.hash,
    }));
  const waitIdle = (page) => page.waitForFunction(() => document.querySelector(".rsvp-form")?.getAttribute("aria-busy") !== "true", { timeout: 15000 });
  const fillHousehold = async (page, name) => {
    await page.click('input[name="party"][value="household"]');
    await page.type('input[name="name"]', name);
    await page.type('input[name="household"]', "The Browser Family");
    await page.click('button[aria-label="One adult more"]');
    await page.click('button[aria-label="One child more"]');
    await page.click('button[aria-label="One child more"]');
  };

  let page = await openPage(`${BASE}/#rsvp`);
  await waitIdle(page);
  let v = await read(page);
  check("Browser: deadline line reads 'Please respond by 9 January 2027, 11:59 p.m. Calgary time.'", await page.evaluate(() => document.getElementById("rsvp").innerText.includes("Please respond by 9 January 2027, 11:59 p.m. Calgary time.")));
  check("Browser: form open, no 'not open yet' notice, no confirmation before saving", v.button === "Send RSVP" && v.saved === "" && !v.notice);
  const typed = await page.evaluate(() => {
    const i = document.querySelector('input[name="adults"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "250");
    i.dispatchEvent(new Event("input", { bubbles: true }));
    const out = [i.value, i.max, document.querySelector(".rsvp-total output").textContent.trim()];
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, "1");
    i.dispatchEvent(new Event("input", { bubbles: true }));
    return out;
  });
  check("Browser: no 20-person limit in the form (250 adults stays 250, total 250)", typed.join("|") === "250||250", typed.join("|"));
  await fillHousehold(page, "Browser Guest");
  v = await read(page);
  check("Browser: 2 adults + 2 children shows 'Total attending, including you' 4", v.total === "4" && v.adults === "2" && v.children === "2");
  const nBefore = await rsvpCount();
  // Three rapid clicks on the button.
  await page.evaluate(() => {
    const b = document.querySelector(".rsvp-form button[type=submit]");
    b.click();
    b.click();
    b.click();
  });
  await page.waitForSelector(".rsvp-saved", { timeout: 15000 });
  v = await read(page);
  const browserToken = v.link.split("#edit=")[1];
  tokens.push(browserToken);
  check("Browser: three rapid clicks save one record", (await rsvpCount()) === nBefore + 1);
  check("Browser: confirmation appears after the save, with the details and server total", /Your RSVP is saved/.test(v.saved) && /Browser Guest \(The Browser Family\)/.test(v.saved) && /Total attending, including you: 4/.test(v.saved));
  check("Browser: private edit link shown with advice to keep it", v.link.startsWith(`${BASE}/#edit=`) && /^[\w-]{43}$/.test(browserToken) && /keep this link somewhere safe/i.test(v.saved) && v.hash === `#edit=${browserToken}`);
  await page.evaluate(() => document.querySelector(".rsvp-saved").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: join(SHOTS, "mobile-390-rsvp-saved.jpg"), type: "jpeg", quality: 86 });
  // Headless Chrome has no readable system clipboard, so record what the page hands to it.
  await page.evaluate(() => {
    window.__copied = null;
    navigator.clipboard.writeText = async (text) => void (window.__copied = text);
  });
  await page.click(".edit-link button");
  await sleep(200);
  const clip = await page.evaluate(() => ({ text: window.__copied, hint: document.querySelector(".edit-link .field-hint").textContent }));
  check("Browser: Copy link hands the full edit link to the clipboard and says 'Copied'", clip.text === v.link && clip.hint.startsWith("Copied."));

  await page.reload({ waitUntil: "networkidle2" });
  await waitIdle(page);
  await page.waitForSelector(".rsvp-saved");
  v = await read(page);
  check("Persistence after reload: the saved reply is loaded back into the form for editing", v.name === "Browser Guest" && v.household === "The Browser Family" && v.adults === "2" && v.children === "2" && v.total === "4" && v.button === "Save changes" && /This is your saved RSVP/.test(v.saved));
  check("Edit link opens the invitation directly (envelope skipped)", await page.evaluate(() => getComputedStyle(document.querySelector(".entrance")).display === "none"));
  await page.click('button[aria-label="One child fewer"]');
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForFunction(() => /changes are saved/.test(document.querySelector(".rsvp-saved")?.innerText ?? ""), { timeout: 15000 });
  v = await read(page);
  const row = (await sql("SELECT revision, total FROM rsvps WHERE respondent_name = 'Browser Guest'"))[0];
  check("Browser edit: 'Your changes are saved', same record now revision 2, total 3", /Total attending, including you: 3/.test(v.saved) && row.revision === 2 && Number(row.total) === 3 && (await rsvpCount()) === nBefore + 1);
  await page.close();

  page = await openPage(`${BASE}/#edit=${"x".repeat(43)}`);
  await waitIdle(page);
  v = await read(page);
  const invalidText = await page.evaluate(() => document.getElementById("rsvp").innerText);
  check("Browser: an invalid edit link shows no guest data and says the link is not valid", /This edit link is not valid/.test(invalidText) && v.name === "" && v.saved === "");
  await page.close();

  // Errors keep the guest's input.
  page = await openPage(`${BASE}/#rsvp`);
  await waitIdle(page);
  await fillHousehold(page, "Browser Outage");
  stopPostgres();
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForFunction(() => document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent.trim(), { timeout: 30000 });
  v = await read(page);
  check("Database down in the browser: clear 'not saved' message, no confirmation, input kept", /Nothing was recorded/.test(v.problem) && /edwardezeanaka@gmail.com/.test(v.problem) && v.saved === "" && v.name === "Browser Outage" && v.household === "The Browser Family" && v.adults === "2" && v.children === "2", v.problem.slice(0, 80));
  await page.evaluate(() => document.querySelector(".rsvp-submit").scrollIntoView({ block: "center" }));
  await page.screenshot({ path: join(SHOTS, "mobile-390-rsvp-not-saved.jpg"), type: "jpeg", quality: 86 });
  await startPostgres();
  await sleep(500);
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForFunction(() => document.querySelector(".rsvp-saved") || document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent.trim(), { timeout: 30000 });
  if (!(await read(page)).saved) {
    await page.click(".rsvp-form button[type=submit]");
    await page.waitForSelector(".rsvp-saved", { timeout: 30000 });
  }
  v = await read(page);
  tokens.push(v.link.split("#edit=")[1]);
  check("Database back: pressing Send again saves the kept input once", /Your RSVP is saved/.test(v.saved) && Number((await sql("SELECT count(*) AS n FROM rsvps WHERE respondent_name = 'Browser Outage'"))[0].n) === 1);
  await page.close();

  // A form opened before the deadline, sent after it.
  setClock("2027-01-10T05:59:00.000Z");
  page = await openPage(`${BASE}/#rsvp`);
  await waitIdle(page);
  await fillHousehold(page, "Browser TooLate");
  const openBefore = (await read(page)).button === "Send RSVP";
  setClock("2027-01-10T06:00:00.000Z");
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForSelector('.rsvp-notice[data-state="closed"]', { timeout: 15000 });
  v = await read(page);
  check("Form opened before the cutoff, sent at it: refused by the server, closed notice with the enquiry email, nothing saved", openBefore && /RSVP replies are now closed/.test(v.notice) && /edwardezeanaka@gmail.com/.test(v.notice) && v.saved === "" && Number((await sql("SELECT count(*) AS n FROM rsvps WHERE respondent_name = 'Browser TooLate'"))[0].n) === 0);
  await page.close();

  page = await openPage(`${BASE}/`, 1440, 900);
  await page.click(".envelope");
  await sleep(1900);
  await waitIdle(page).catch(() => {});
  const closed = await page.evaluate(() => ({
    notice: document.querySelector('.rsvp-notice[data-state="closed"]')?.innerText ?? "",
    form: !!document.querySelector("form.rsvp-form"),
    title: document.getElementById("page-title").innerText,
    story: document.querySelectorAll(".story-text p").length,
    day: document.getElementById("the-day").innerText.includes("Holy Name Catholic Church"),
    mail: !!document.querySelector('.rsvp a[href="mailto:edwardezeanaka@gmail.com"]'),
  }));
  check("After the deadline: the invitation stays available; RSVP shows closed with the enquiry email and no form", /closed/.test(closed.notice) && !closed.form && /Jennifer/.test(closed.title) && closed.story === 8 && closed.day && closed.mail);
  await page.evaluate(() => (document.documentElement.style.scrollBehavior = "auto", document.getElementById("rsvp").scrollIntoView()));
  await sleep(300);
  await page.screenshot({ path: join(SHOTS, "desktop-1440-rsvp-closed.jpg"), type: "jpeg", quality: 86 });
  await page.close();
  page = await openPage(`${BASE}/#edit=${browserToken}`);
  await page.waitForSelector(".rsvp-saved", { timeout: 15000 });
  v = await read(page);
  check("After the deadline: an edit link shows the saved reply read-only", /This is your saved RSVP/.test(v.saved) && /Browser Guest/.test(v.saved) && v.button === "" && v.link === "");
  await page.close();
  setClock(null);

  // Desktop confirmation screenshot.
  page = await openPage(`${BASE}/#rsvp`, 1440, 900);
  await waitIdle(page);
  await page.type('input[name="name"]', "Desktop Guest");
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForSelector(".rsvp-saved", { timeout: 15000 });
  tokens.push((await read(page)).link.split("#edit=")[1]);
  await page.evaluate(() => document.querySelector(".rsvp-total").scrollIntoView({ block: "start" }));
  await sleep(300);
  await page.screenshot({ path: join(SHOTS, "desktop-1440-rsvp-saved.jpg"), type: "jpeg", quality: 86 });
  // Let the lazy maps and gallery load with the edit link in the address bar.
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = "auto";
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 150));
    }
  });
  await sleep(3000);
  check("No console or page errors in the browser flow", page.errors.length === 0, page.errors.join("; ").slice(0, 160));
  await page.close();

  // ---------- Secrets stay out of logs and third-party requests ----------
  const secrets = tokens.filter(Boolean);
  check("Edit tokens appear in no server log line", secrets.length >= 8 && !secrets.some((t) => serverLog.includes(t)), `${secrets.length} tokens checked`);
  check("Edit tokens appear in no request to another site (URL or Referer), including Google Maps", outside.length > 0 && !outside.some((line) => secrets.some((t) => line.includes(t))), `${outside.length} outside requests checked`);
  const dump = JSON.stringify([...(await sql("SELECT * FROM rsvps")), ...(await sql("SELECT * FROM rsvp_notifications"))]);
  check("Edit tokens are stored only as hashes", !secrets.some((t) => dump.includes(t)));
  check("No email contains an edit token", !mail.messages.some((m) => secrets.some((t) => m.raw.includes(t))));

  // ---------- No database configured ----------
  const bare = startServer({ DATABASE_URL: "", POSTGRES_URL: "", RSVP_NOTIFICATIONS: "suppress", SMTP_HOST: "127.0.0.1", SMTP_PORT: "9", SMTP_USER: "none@example.invalid", SMTP_PASS: "not-a-real-password" }, PORT + 1);
  await waitForServer(PORT + 1);
  const s = await fetch(`http://localhost:${PORT + 1}/api/rsvp`).then((x) => x.json());
  const p = await fetch(`http://localhost:${PORT + 1}/api/rsvp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...first, createKey: key() }) });
  page = await openPage(`http://localhost:${PORT + 1}/#rsvp`);
  await page.waitForSelector('.rsvp-notice[data-state="unavailable"]', { timeout: 15000 }).catch(() => {});
  const un = (await read(page)).notice;
  check("Without a database configured: status says unavailable, create answers 503, the page says replies cannot be saved", s.available === false && p.status === 503 && /cannot be saved at the moment/.test(un));
  await page.close();
  await stopServer(bare);
} finally {
  setClock(null);
  if (browser) await browser.close();
  await stopServer(server).catch(() => {});
  await mail.close().catch(() => {});
  await startPostgres().catch(() => {});
  await database.drop().catch(() => {});
  rmSync(work, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
if (failed.length) {
  console.log("Failed:\n- " + failed.map((f) => `${f.name}${f.detail ? ` (${f.detail})` : ""}`).join("\n- "));
  process.exit(1);
}
