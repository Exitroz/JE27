// Checks a deployed Vercel Preview of the site, or (VERIFY_TARGET=production)
// a staged Production deployment before it is promoted. In production mode it
// reads the database from .env.production-db, sends exactly two real notices
// (one new, one updated) for a reply labelled [TEST], never bursts new replies,
// and with VERIFY_KEEP_LINK=<file> leaves that one reply in place for a final
// check on the live address (remove it afterwards).
//   node scripts/verify-preview.mjs https://<preview>.vercel.app
// Needs VERCEL_AUTOMATION_BYPASS_SECRET in the environment (to pass preview
// protection) and, in .env.local, the DATABASE_URL of the same isolated
// database the preview uses. It creates "ZZ Preview Check" replies and removes
// them, and only them, at the end. It never prints secrets or edit links.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomBytes } from "node:crypto";

const require = createRequire(process.cwd() + "/");
const pg = require("pg");
const puppeteer = require("puppeteer-core");

const P = (process.argv[2] || "").replace(/\/$/, "");
const SECRET = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
if (!/^https:\/\/[\w.-]+\.vercel\.app$/.test(P) || !SECRET) {
  console.error("Usage: VERCEL_AUTOMATION_BYPASS_SECRET=... node scripts/verify-preview.mjs https://<preview>.vercel.app");
  process.exit(2);
}
const CHROME = process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PROD = process.env.VERIFY_TARGET === "production";
const KEEP = PROD ? process.env.VERIFY_KEEP_LINK : "";
const WANT = PROD ? "sent" : "suppressed";
const ATTEMPTS = PROD ? 1 : 0;
const SHOTS = PROD ? "docs/screenshots/stage-5" : "docs/screenshots/stage-4";
mkdirSync(SHOTS, { recursive: true });

const run = randomBytes(3).toString("hex");
const NAME = PROD ? `[TEST] ZZ Verification ${run}` : `ZZ Preview Check ${run}`;
const HOUSEHOLD = PROD ? "NOT a real RSVP" : "Preview check";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hide = (s) => String(s).replaceAll(SECRET, "[hidden]").replace(/edit=[\w-]+/g, "edit=[hidden]").replace(/postgres(ql)?:\/\/\S+/gi, "[hidden]");

let passed = 0;
let failed = 0;
function check(label, ok, detail = "") {
  ok ? passed++ : failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? `  (${hide(detail)})` : ""}`);
}

const api = (path, init = {}) =>
  fetch(P + path, { ...init, redirect: "manual", headers: { "x-vercel-protection-bypass": SECRET, ...(init.headers || {}) } });
const json = (r) => r.json().catch(() => ({}));

const dbUrl = new URL(parseEnv(readFileSync(PROD ? ".env.production-db" : ".env.local", "utf8")).DATABASE_URL.trim());
dbUrl.searchParams.set("sslmode", "verify-full");
const db = new pg.Client({ connectionString: dbUrl.toString() });
await db.connect();
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
const counts = async () =>
  (await rows("SELECT (SELECT count(*) FROM rsvps)::int AS replies, (SELECT count(*) FROM rsvp_notifications)::int AS notices, (SELECT count(*) FROM rsvp_rate_limits)::int AS counters"))[0];
const mine = async () => ({
  records: await rows("SELECT respondent_name AS name, revision, adults::int, children::int, total::int FROM rsvps WHERE respondent_name LIKE $1 ORDER BY created_at", [NAME + "%"]),
  notices: await rows(
    "SELECT n.revision, n.kind, n.status, n.attempts, n.sent_at IS NOT NULL AS has_sent_time FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name LIKE $1 ORDER BY r.created_at, n.revision",
    [NAME + "%"],
  ),
});

let browser;
try {
  console.log("Preview:", P);
  console.log("Database before:", JSON.stringify(await counts().catch(() => "tables not created yet")));

  // ---- Access protection and the production address ----
  const open = await fetch(P + "/", { redirect: "manual" });
  const openApi = await fetch(P + "/api/rsvp", { redirect: "manual" });
  check("Preview protection: without signing in, the page and the API are not served", open.status !== 200 && openApi.status !== 200, `page ${open.status}, API ${openApi.status}`);
  const prodHost = "https://je27.vercel.app";
  const prod = await fetch(prodHost).then((r) => r.text());
  const prodApi = await fetch(prodHost + "/api/rsvp");
  check("Production address still shows only the holding page, with no RSVP service", /being prepared/.test(prod) && !/rsvp/i.test(prod) && prodApi.status === 404, `API ${prodApi.status}`);

  // ---- Status and cutoff ----
  const status = await json(await api("/api/rsvp"));
  check("RSVP service: database connected and replies open", status.available === true && status.open === true);
  check("Cutoff from the deployed server is 2027-01-10T06:00:00.000Z (midnight in Calgary, UTC-6)", status.closesAt === "2027-01-10T06:00:00.000Z", status.closesAt);

  // ---- Retry endpoint credentials ----
  const retry = [];
  for (const method of ["GET", "POST"]) {
    retry.push((await api("/api/rsvp/notifications", { method })).status);
    retry.push((await api("/api/rsvp/notifications", { method, headers: { Authorization: "Bearer wrong-secret-wrong-secret-wrong" } })).status);
  }
  check("Retry endpoint rejects a missing or incorrect secret (GET and POST)", retry.every((s) => s === 401), retry.join(", "));

  // ---- Unauthorised access to replies ----
  const guess = randomBytes(32).toString("base64url");
  const body = JSON.stringify({ name: "Intruder", party: "individual", attending: true, adults: 1, children: 0 });
  const jsonHeaders = { "Content-Type": "application/json" };
  const readGuess = await api("/api/rsvp", { headers: { Authorization: `Bearer ${guess}` } });
  const readGuessBody = await json(readGuess);
  const editGuess = await api("/api/rsvp", { method: "PUT", headers: { ...jsonHeaders, Authorization: `Bearer ${guess}` }, body });
  const editNone = await api("/api/rsvp", { method: "PUT", headers: jsonHeaders, body });
  const editBad = await api("/api/rsvp", { method: "PUT", headers: { ...jsonHeaders, Authorization: "Bearer short" }, body });
  check("A guessed edit token reads nothing", [401, 404].includes(readGuess.status) && !("response" in readGuessBody), String(readGuess.status));
  check("Editing with a guessed, missing or malformed token is refused", [editGuess, editNone, editBad].every((r) => [401, 404].includes(r.status)), [editGuess, editNone, editBad].map((r) => r.status).join(", "));
  const noList = await json(await api("/api/rsvp?name=" + encodeURIComponent("ZZ")));
  check("No public list or name search: the plain status answer carries no replies", !("response" in noList) && !("responses" in noList) && Object.keys(noList).sort().join() === "available,closesAt,open", Object.keys(noList).join());

  // ---- Browser ----
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const start = await browser.newPage();
  await start.goto(`${P}/api/rsvp?x-vercel-protection-bypass=${SECRET}&x-vercel-set-bypass-cookie=true`, { waitUntil: "networkidle2" });
  await start.close();

  const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 500))));
  const showSection = async (page, id) => {
    await page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: "start", behavior: "instant" }), id);
    await settle(page);
  };

  for (const view of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "mobile", width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  ]) {
    const page = await browser.newPage();
    await page.setViewport(view);
    const res = await page.goto(P + "/", { waitUntil: "networkidle2" });
    check(`${view.name}: the deployed page loads`, [200, 304].includes(res.status()) && new URL(page.url()).origin === P, String(res.status()));
    await settle(page);
    const sealed = await page.evaluate(() => {
      const e = document.querySelector(".entrance");
      return { shown: getComputedStyle(e).display !== "none", inert: document.querySelector(".site").inert, overflowX: e.scrollWidth > e.clientWidth, names: /Jennifer/.test(e.innerText) && /Edward/.test(e.innerText) };
    });
    check(`${view.name}: opens on the sealed invitation, with the page behind it held back`, sealed.shown && sealed.inert && sealed.names && !sealed.overflowX);
    await page.screenshot({ path: `${SHOTS}/${view.name}-1-sealed.png` });

    await page.click(".envelope");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".entrance")).display === "none", { timeout: 15000 });
    await settle(page);
    check(`${view.name}: the envelope opens to the invitation`, await page.evaluate(() => !document.querySelector(".site").inert && document.querySelector(".photo-main img").naturalWidth > 0));
    await page.screenshot({ path: `${SHOTS}/${view.name}-2-invitation.png` });

    await page.evaluate(() => document.querySelector(".colophon button").click());
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".entrance")).display !== "none", { timeout: 15000 });
    await settle(page);
    const replayed = await page.evaluate(() => document.querySelector(".site").inert);
    await page.click(".envelope");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".entrance")).display === "none", { timeout: 15000 });
    check(`${view.name}: "replay" brings the sealed invitation back, and it opens again`, replayed);

    const landed = [];
    for (const id of ["invitation", "story", "the-day", "moments", "rsvp"]) {
      if (view.isMobile) {
        await page.click(".nav-toggle");
        await settle(page);
      }
      await page.click(`.nav-links a[href="#${id}"]`);
      const at = () => page.evaluate((id) => ({ hash: location.hash === `#${id}`, top: Math.round(document.getElementById(id).getBoundingClientRect().top) }), id);
      let where = await at();
      for (let i = 0; i < 16 && !(where.hash && Math.abs(where.top) < 140); i++) {
        await sleep(300);
        where = await at();
      }
      landed.push(where.hash && Math.abs(where.top) < 140 ? "ok" : `${id} at ${where.top}px`);
    }
    check(`${view.name}: navigation reaches all five sections`, landed.every((x) => x === "ok"), landed.join(" "));

    await showSection(page, "story");
    check(`${view.name}: the story is shown in full, with "Chukwuebuka"`, await page.evaluate(() => document.querySelector(".story-text").innerText.includes("Chukwuebuka") && document.querySelectorAll(".story-text p").length >= 3));
    await page.screenshot({ path: `${SHOTS}/${view.name}-3-story.png` });

    await showSection(page, "the-day");
    await sleep(2500);
    const maps = await page.evaluate(() => [...document.querySelectorAll(".event")].map((e) => ({ src: e.querySelector("iframe").getAttribute("src") || "", h: Math.round(e.querySelector("iframe").getBoundingClientRect().height), filter: getComputedStyle(e.querySelector("iframe")).filter, link: e.querySelector("a.button").href, address: e.querySelector(".event-address").innerText.trim().length > 10 })));
    for (const e of await page.$$(".event")) {
      await e.evaluate((n) => n.scrollIntoView({ block: "center", behavior: "instant" }));
      await sleep(1500);
    }
    const mapFrames = page.frames().filter((f) => /google\.[a-z.]+\/maps/.test(f.url())).length;
    check(`${view.name}: both maps load, uncoloured, each with its address and a directions link`, maps.length === 2 && maps.every((m) => /google\.com\/maps/.test(m.src) && m.h > 150 && m.filter === "none" && /^https:\/\/(maps\.app\.goo\.gl|www\.google\.com\/maps)\//.test(m.link) && m.address) && mapFrames === 2, `${mapFrames} map frames loaded`);
    await showSection(page, "the-day");
    await page.screenshot({ path: `${SHOTS}/${view.name}-4-the-day.png` });

    await showSection(page, "moments");
    for (const img of await page.$$(".moment img")) {
      await img.evaluate((n) => n.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForFunction((n) => n.complete && n.naturalWidth > 0, { timeout: 20000 }, img).catch(() => {});
    }
    const photos = await page.evaluate(() => [...document.querySelectorAll(".moment img")].map((i) => ({ ok: i.naturalWidth > 0, optimised: i.currentSrc.includes("/_next/image"), ratio: Math.abs(i.naturalWidth / i.naturalHeight - i.getBoundingClientRect().width / i.getBoundingClientRect().height) < 0.03, alt: i.alt.length > 10 })));
    check(`${view.name}: all eight photographs load, optimised, in their natural proportions`, photos.length === 8 && photos.every((p) => p.ok && p.optimised && p.ratio && p.alt), `${photos.filter((p) => p.ok).length} of ${photos.length} loaded`);
    await showSection(page, "moments");
    await page.screenshot({ path: `${SHOTS}/${view.name}-5-moments.png` });

    await showSection(page, "rsvp");
    const rsvp = await page.evaluate(() => ({ text: document.getElementById("rsvp").innerText, overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }));
    check(`${view.name}: the RSVP section shows the confirmed deadline wording`, /9 January 2027/.test(rsvp.text) && /11:59\s*p\.m\./.test(rsvp.text) && /Calgary time/.test(rsvp.text));
    check(`${view.name}: no sideways scrolling`, !rsvp.overflow);
    await page.screenshot({ path: `${SHOTS}/${view.name}-6-rsvp.png` });
    await page.close();
  }

  // ---- Create, refresh, edit through the private link ----
  const idle = (page) => page.waitForFunction(() => document.querySelector(".rsvp-form")?.getAttribute("aria-busy") !== "true", { timeout: 30000 });
  let page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.goto(P + "/#rsvp", { waitUntil: "networkidle2" });
  if (await page.evaluate(() => getComputedStyle(document.querySelector(".entrance")).display !== "none")) {
    await page.click(".envelope");
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".entrance")).display === "none", { timeout: 15000 });
  }
  await idle(page);
  await page.click('input[name="party"][value="household"]');
  await page.type('input[name="name"]', NAME);
  await page.type('input[name="household"]', HOUSEHOLD);
  await page.click('button[aria-label="One adult more"]');
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForFunction(() => document.querySelector(".rsvp-saved") || document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent.trim(), { timeout: 45000 });
  const saved = await page.evaluate(() => ({ title: document.querySelector(".rsvp-saved-title")?.textContent ?? "", link: document.querySelector(".edit-link input")?.value ?? "", problem: document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent ?? "" }));
  const linkOk = saved.link.startsWith(P + "/#edit=") && /#edit=[\w-]{43}$/.test(saved.link) && !/localhost|127\.0\.0\.1/.test(saved.link);
  check("Form on the deployed preview: a test reply is saved and confirmed", /RSVP is saved/.test(saved.title), saved.title || saved.problem);
  check("The private edit link uses the deployed preview address, not localhost", linkOk, saved.link ? new URL(saved.link).origin : "no link");
  let s = await mine();
  check("Database: exactly one record for it, revision 1, total 2", s.records.length === 1 && s.records[0].revision === 1 && s.records[0].total === 2, JSON.stringify(s.records));
  const firstOk = s.notices.length === 1 && s.notices[0].kind === "new" && s.notices[0].status === WANT && s.notices[0].attempts === ATTEMPTS && s.notices[0].has_sent_time === PROD;
  check(PROD ? 'Its "new" notice is recorded as sent on the first attempt' : 'Its "new" notice is recorded as suppressed, never sent: 0 attempts, no sent time', firstOk, JSON.stringify(s.notices));
  if (KEEP && linkOk) writeFileSync(KEEP, saved.link);
  if (PROD && !firstOk) console.log("STOPPED: the first notice is not recorded as sent. No edit made and no further email attempted.");
  await page.evaluate(() => {
    const i = document.querySelector(".edit-link input");
    i.value = location.origin + "/#edit=(hidden for this screenshot)";
    document.querySelector(".rsvp-saved").scrollIntoView({ block: "center", behavior: "instant" });
  });
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/mobile-7-rsvp-saved.png` });
  await page.close();

  if (linkOk && (firstOk || !PROD)) {
    page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(saved.link, { waitUntil: "networkidle2" });
    await page.waitForSelector(".rsvp-saved", { timeout: 30000 });
    await idle(page);
    await page.reload({ waitUntil: "networkidle2" });
    await page.waitForSelector(".rsvp-saved", { timeout: 30000 });
    await idle(page);
    const loaded = await page.evaluate(() => ({ name: document.querySelector('input[name="name"]').value, adults: document.querySelector('input[name="adults"]').value, children: document.querySelector('input[name="children"]').value, button: document.querySelector(".rsvp-form button[type=submit]").textContent.trim(), entrance: getComputedStyle(document.querySelector(".entrance")).display }));
    check("After a refresh, the private link reopens the saved reply ready to edit", loaded.name === NAME && loaded.adults === "2" && loaded.children === "0" && loaded.button === "Save changes", JSON.stringify({ ...loaded, name: loaded.name === NAME }));
    await page.click('button[aria-label="One child more"]');
    await page.click(".rsvp-form button[type=submit]");
    await page.waitForFunction(() => /changes are saved/.test(document.querySelector(".rsvp-saved-title")?.textContent ?? "") || document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent.trim(), { timeout: 45000 });
    const edited = await page.evaluate(() => document.querySelector(".rsvp-saved-title")?.textContent ?? document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent ?? "");
    s = await mine();
    check("Editing through the link updates the same record: still one, revision 2, total 3", /changes are saved/.test(edited) && s.records.length === 1 && s.records[0].revision === 2 && s.records[0].total === 3 && s.records[0].children === 1, JSON.stringify(s.records));
    check(PROD ? 'Its "updated" notice is also recorded as sent on the first attempt' : 'Its "updated" notice is also recorded as suppressed, never sent', s.notices.length === 2 && s.notices[1].kind === "updated" && s.notices.every((n) => n.status === WANT && n.attempts === ATTEMPTS && n.has_sent_time === PROD), JSON.stringify(s.notices));
    await page.reload({ waitUntil: "networkidle2" });
    await page.waitForSelector(".rsvp-saved", { timeout: 30000 });
    await idle(page);
    check("Refreshing again shows the edited reply (it persists)", await page.evaluate(() => document.querySelector('input[name="children"]').value === "1" && document.querySelector('input[name="adults"]').value === "2"));
    await page.evaluate(() => {
      const i = document.querySelector(".edit-link input");
      if (i) i.value = location.origin + "/#edit=(hidden for this screenshot)";
      history.replaceState(null, "", "/#rsvp");
      document.getElementById("rsvp").scrollIntoView({ block: "start", behavior: "instant" });
    });
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/desktop-7-rsvp-edit.png` });
    await page.close();
  }

  // ---- Rate limiting (default limits: 10 new replies an hour, 60 requests in 10 minutes) ----
  if (!PROD) {
  const tries = [];
    for (let i = 1; i <= 13; i++) {
      const r = await api("/api/rsvp", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ createKey: randomBytes(24).toString("base64url"), name: `${NAME} burst ${i}`, party: "individual", attending: false, adults: 0, children: 0 }) });
      tries.push({ status: r.status, retryAfter: r.headers.get("retry-after") });
      if (r.status === 429) break;
    }
    const accepted = tries.filter((t) => t.status === 201).length;
    const stop = tries.at(-1);
    s = await mine();
    check("New replies are rate limited: after the hourly allowance, the next is refused with 429 and a Retry-After", stop.status === 429 && Number(stop.retryAfter) > 0 && [9, 10].includes(accepted), `${accepted} more accepted, then ${stop.status}`);
    check("The refused reply was not saved", s.records.length === 1 + accepted, `${s.records.length} test records`);
  }
  // The plain status check is not counted; creating, reading and editing are.
  let gets = 0;
  let limited = null;
  for (; gets < 75 && !limited; gets++) {
    const r = await api("/api/rsvp", { headers: { Authorization: `Bearer ${randomBytes(32).toString("base64url")}` } });
    if (r.status === 429) limited = r.headers.get("retry-after");
  }
  check("Token guessing is rate limited: reads are refused with 429 and a Retry-After once the allowance is used", Number(limited) > 0, limited ? `after ${gets} further guesses` : "never limited");
  s = await mine();
  if (PROD) check("Exactly two notices exist for the test reply, and no other reply was created", s.notices.length === 2 && s.records.length === 1, `${s.notices.length} notices, ${s.records.length} record`);
  else check("No email was sent by any of this: every notice is suppressed, none sent or pending", s.notices.length > 0 && s.notices.every((n) => n.status === "suppressed" && !n.has_sent_time), `${s.notices.length} notices, all ${[...new Set(s.notices.map((n) => n.status))].join("/")}`);
} catch (e) {
  failed++;
  console.log("ERROR:", hide(e.message).slice(0, 300));
} finally {
  if (browser) await browser.close();
  const del = KEEP ? { rowCount: 0 } : await db.query("DELETE FROM rsvps WHERE respondent_name LIKE $1", [NAME + "%"]);
  const lim = await db.query("DELETE FROM rsvp_rate_limits");
  if (KEEP) console.log("The one test reply is kept for the live-address check; remove it afterwards.");
  console.log(`Clean-up: removed ${del.rowCount} test replies (their notices go with them) and ${lim.rowCount} rate-limit counters. Database after: ${JSON.stringify(await counts())}`);
  await db.end();
  console.log(`\n${passed} of ${passed + failed} checks passed.`);
  process.exit(failed ? 1 : 0);
}
