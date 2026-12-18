// Real-browser checks for the JE27 page, driven through an installed Chrome or Edge.
// Usage: start the built site (npm run build && npm run start -- --port 3027), then
//   node scripts/verify.mjs [http://localhost:3027] [screenshot-dir]
// It emulates each viewport, prefers-reduced-motion and a browser with JavaScript off.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const BASE = process.argv[2] || "http://localhost:3027";
const SHOTS = process.argv[3] || "docs/screenshots/stage-3";
const CHROME = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
mkdirSync(SHOTS, { recursive: true });

const EXPECT = {
  church: {
    embed: "!1s0x53716e26992da1f9%3A0xa7bccdafe4f2f659!2sHoly%20Name%20Catholic%20Parish",
    directions: "https://maps.app.goo.gl/cGBn1zMKVjz3tXQ57?g_st=aw",
    address: "2223 34 St SW",
  },
  reception: {
    embed: "!1s0x53717041f45469bd%3A0x15b15fb5d7fe5f31!2sQuality%20Inn",
    directions: "https://maps.app.goo.gl/ovFVtttpzSNqL4a76?g_st=aw",
    address: "4206 Macleod Trl SE",
  },
};

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });

async function newPage(width, height, { js = true, reducedMotion = false } = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  await page.setJavaScriptEnabled(js);
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: reducedMotion ? "reduce" : "no-preference" }]);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.errors = errors;
  await page.goto(BASE + "/", { waitUntil: "networkidle2" });
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const e = document.querySelector(".entrance");
    const de = document.documentElement;
    return {
      entranceShown: getComputedStyle(e).display !== "none",
      phase: e.dataset.phase,
      focus: document.activeElement?.id || document.activeElement?.className || "",
      sealed: de.classList.contains("is-sealed"),
      inert: document.querySelector(".site").inert,
      overflowY: getComputedStyle(de).overflowY,
      scrollY: Math.round(scrollY),
    };
  });

const layout = (page) =>
  page.evaluate(() => {
    const de = document.documentElement;
    const past = [...document.querySelectorAll(".sheet *")].filter((n) => {
      const r = n.getBoundingClientRect();
      return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1);
    });
    return {
      overflowX: de.scrollWidth > de.clientWidth,
      past: past.length,
      pastSample: past.slice(0, 3).map((n) => n.className || n.tagName).join(" | "),
      minText: Math.min(
        ...[...document.querySelectorAll(".sheet p, .sheet a, .sheet li, .sheet label, .sheet figcaption, .sheet button, .sheet address")]
          .filter((n) => n.getBoundingClientRect().width > 0)
          .map((n) => parseFloat(getComputedStyle(n).fontSize)),
      ),
      minTap: Math.min(
        ...[...document.querySelectorAll(".sheet a, .sheet button, .sheet .choice label")]
          .filter((n) => n.getBoundingClientRect().width > 0)
          .map((n) => Math.round(n.getBoundingClientRect().height)),
      ),
    };
  });

async function scrollThrough(page) {
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = "auto";
    for (let y = 0; y < document.body.scrollHeight; y += Math.round(innerHeight * 0.8)) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    scrollTo(0, 0);
  });
  await sleep(600);
}

async function shotSection(page, selector, file) {
  await page.evaluate((sel) => {
    document.documentElement.style.scrollBehavior = "auto";
    const el = sel ? document.querySelector(sel) : null;
    if (el) el.scrollIntoView({ block: "start" });
    else scrollTo(0, 0);
  }, selector);
  await sleep(350);
  await page.screenshot({ path: join(SHOTS, file), type: "jpeg", quality: 86 });
}

// ---------- 1. Opening, repeat activation, focus, replay (mouse and keyboard) ----------
{
  const page = await newPage(1440, 900);
  let s = await state(page);
  check("Sealed on load: entrance shown, page inert, scroll locked", s.entranceShown && s.inert && s.overflowY === "hidden");
  await page.screenshot({ path: join(SHOTS, "desktop-1440-1-sealed.jpg"), type: "jpeg", quality: 86 });

  await page.keyboard.press("Tab");
  s = await state(page);
  check("Keyboard: first Tab lands on the envelope button", s.focus === "envelope", s.focus);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // repeated activation must be ignored
  await sleep(450);
  const mid = await page.evaluate(() => ({
    phase: document.querySelector(".entrance").dataset.phase,
    flap: getComputedStyle(document.querySelector(".envelope-flap")).transform !== "none",
  }));
  check("Keyboard Enter starts the flap animation", mid.phase === "opening" && mid.flap);
  await sleep(1500);
  s = await state(page);
  check("Opening completes once: entrance hidden, scroll unlocked, page not inert", !s.entranceShown && !s.sealed && !s.inert && s.overflowY !== "hidden");
  check("Focus moves to the page heading; page stays at the top", s.focus === "page-title" && s.scrollY === 0, s.focus);

  await page.evaluate(() => document.querySelector(".colophon button").click());
  await sleep(300);
  s = await state(page);
  check("Replay re-seals at the top and focuses the envelope", s.entranceShown && s.phase === "sealed" && s.focus === "envelope" && s.scrollY === 0 && s.inert);
  await page.keyboard.press("Space");
  await sleep(1900);
  s = await state(page);
  check("Keyboard Space opens after a replay", !s.entranceShown && s.focus === "page-title");

  await page.evaluate(() => document.querySelector(".colophon button").click());
  await sleep(300);
  await page.click(".envelope-seal");
  await sleep(1900);
  check("Mouse click on the seal opens", !(await state(page)).entranceShown);

  await page.evaluate(() => document.querySelector(".colophon button").click());
  await sleep(300);
  await page.click(".entrance-fallback");
  await sleep(1900);
  s = await state(page);
  check("Text fallback link opens without leaving a hash", !s.entranceShown && (await page.evaluate(() => location.hash)) === "");
  check("No console or page errors (opening flow)", page.errors.length === 0, page.errors.join("; ").slice(0, 200));
  await page.close();
}

// ---------- 2. Reduced motion (real media-feature emulation) ----------
{
  const page = await newPage(1440, 900, { reducedMotion: true });
  const matches = await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  check("Browser reports prefers-reduced-motion: reduce", matches);
  const t = await page.evaluate(async () => {
    const t0 = performance.now();
    document.querySelector(".envelope").click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return {
      ms: Math.round(performance.now() - t0),
      hidden: getComputedStyle(document.querySelector(".entrance")).display === "none",
      focus: document.activeElement.id,
      smooth: getComputedStyle(document.documentElement).scrollBehavior,
    };
  });
  check("Reduced motion: revealed immediately, no animation", t.hidden && t.ms < 200 && t.focus === "page-title", `${t.ms} ms`);
  check("Reduced motion: smooth scrolling is off", t.smooth === "auto", t.smooth);
  await page.evaluate(() => document.querySelector(".colophon button").click());
  await sleep(200);
  const r = await state(page);
  check("Reduced motion: replay still re-seals and focuses the envelope", r.entranceShown && r.focus === "envelope");
  await page.close();
}

// ---------- 3. JavaScript genuinely disabled ----------
for (const [w, h, tag] of [[1440, 900, "desktop-1440"], [390, 844, "mobile-390"]]) {
  const page = await newPage(w, h, { js: false });
  const r = await page.evaluate(() => {
    const vis = (sel) => {
      const n = document.querySelector(sel);
      if (!n) return false;
      const b = n.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && getComputedStyle(n).visibility !== "hidden";
    };
    const de = document.documentElement;
    return {
      entranceHidden: getComputedStyle(document.querySelector(".entrance")).display === "none",
      scrollable: getComputedStyle(de).overflowY !== "hidden" && de.scrollHeight > innerHeight,
      inert: document.querySelector(".site").inert,
      h1: vis("#page-title"),
      parents: document.body.innerText.includes("Engr Sylvester Oghenemurokor Oru") && document.body.innerText.includes("Dr Patricia OGHENEKEVWE Oru") && document.body.innerText.includes("Mrs Ifeoma Grace Ezeanaka"),
      story: vis(".story-text") && document.querySelector(".story-text").innerText.includes("Chukwuebuka"),
      storyParagraphs: document.querySelectorAll(".story-text p").length,
      navLinks: [...document.querySelectorAll(".nav-links a")].filter((a) => a.getBoundingClientRect().width > 0).length,
      toggleShown: vis(".nav-toggle"),
      directions: [...document.querySelectorAll(".event a.button")].map((a) => a.href),
      addresses: [...document.querySelectorAll(".event-address")].every((a) => a.getBoundingClientRect().height > 0),
      heroImg: document.querySelector(".photo-main img").naturalWidth > 0,
      submitDisabled: document.querySelector(".rsvp-form button[type=submit]").disabled,
      notice: /needs JavaScript/.test(document.querySelector(".rsvp noscript")?.textContent ?? "") && /edwardezeanaka@gmail.com/.test(document.querySelector(".rsvp noscript")?.textContent ?? ""),
      overflowX: de.scrollWidth > de.clientWidth,
    };
  });
  check(`No JavaScript ${tag}: entrance not shown, page scrollable and not inert`, r.entranceHidden && r.scrollable && !r.inert);
  check(`No JavaScript ${tag}: names, parents and all 8 story paragraphs readable`, r.h1 && r.parents && r.story && r.storyParagraphs === 8);
  check(`No JavaScript ${tag}: all five section links visible without the menu button`, r.navLinks === 5 && !r.toggleShown, `${r.navLinks} links`);
  check(`No JavaScript ${tag}: addresses and both directions links present`, r.addresses && r.directions[0] === EXPECT.church.directions && r.directions[1] === EXPECT.reception.directions);
  check(`No JavaScript ${tag}: RSVP says the form needs JavaScript, gives the email, submit disabled`, r.notice && r.submitDisabled);
  check(`No JavaScript ${tag}: hero photo loads, no horizontal overflow`, r.heroImg && !r.overflowX);
  await page.screenshot({ path: join(SHOTS, `${tag}-nojs.jpg`), type: "jpeg", quality: 86 });
  await page.close();
}

// ---------- 4. Layout at each width, with screenshots at 1440 and 390 ----------
for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
  const page = await newPage(w, h);
  const tag = w === 1440 ? "desktop-1440" : w === 390 ? "mobile-390" : null;
  const ent = await page.evaluate(() => {
    const e = document.querySelector(".entrance");
    const seal = document.querySelector(".envelope-seal").getBoundingClientRect();
    return { overflowX: e.scrollWidth > e.clientWidth, seal: Math.round(seal.width), fallback: Math.round(document.querySelector(".entrance-fallback").getBoundingClientRect().height) };
  });
  check(`${w}px entrance: no sideways overflow, seal ${ent.seal}px, text link ${ent.fallback}px tall`, !ent.overflowX && ent.seal >= 44 && ent.fallback >= 44);
  if (tag === "mobile-390") await page.screenshot({ path: join(SHOTS, "mobile-390-1-sealed.jpg"), type: "jpeg", quality: 86 });

  await page.click(".envelope");
  await sleep(1900);
  const fold = await page.evaluate(() => ({
    cta: Math.round(document.querySelector(".hero .button").getBoundingClientRect().bottom),
    tagline: Math.round(document.querySelector(".hero-tagline").getBoundingClientRect().bottom),
    vh: innerHeight,
  }));
  if (w >= 1280) check(`${w}x${h} hero: names, tagline and RSVP action inside the first screen`, fold.cta <= fold.vh, `button bottom ${fold.cta} of ${fold.vh}`);
  await scrollThrough(page);
  const l = await layout(page);
  check(`${w}px page: no horizontal overflow, nothing past the edges`, !l.overflowX && l.past === 0, l.pastSample);
  check(`${w}px page: smallest text ${l.minText}px (14 or more), smallest tap target ${l.minTap}px (44 or more)`, l.minText >= 14 && l.minTap >= 44);
  const imgs = await page.evaluate(() => [...document.images].map((i) => i.complete && i.naturalWidth > 0));
  check(`${w}px page: all ${imgs.length} photographs load`, imgs.length === 11 && imgs.every(Boolean));
  const lazy = await page.evaluate(() => [...document.querySelectorAll(".moment img")].every((i) => i.loading === "lazy" && i.srcset.includes("/_next/image")));
  check(`${w}px Moments: gallery images are lazy-loaded and served resized`, lazy);
  const ratios = await page.evaluate(() =>
    [...document.querySelectorAll(".moment img")].map((i) => {
      const b = i.getBoundingClientRect();
      return Math.abs(b.width / b.height - i.naturalWidth / i.naturalHeight);
    }),
  );
  check(`${w}px Moments: 8 photographs at their natural proportions (uncropped)`, ratios.length === 8 && ratios.every((d) => d < 0.02), ratios.map((d) => d.toFixed(3)).join(" "));

  if (tag) {
    const sections = [[null, "2-hero"], ["#invitation", "3-invitation"], ["#story", "4-story"], ["#the-day", "5-the-day"], [".dress", "5b-dress-code"], ["#moments", "6-moments"], ["#rsvp", "7-rsvp"], [".rsvp-total", "7b-rsvp-total"], ["#contact", "8-contact"]];
    if (tag === "mobile-390") sections.splice(4, 0, [".event + .event", "5a-reception"]);
    for (const [sel, name] of sections) await shotSection(page, sel, `${tag}-${name}.jpg`);
    await page.evaluate(() => scrollTo(0, 0));
    await page.screenshot({ path: join(SHOTS, `${tag}-full-page.jpg`), type: "jpeg", quality: 80, fullPage: true });
  }
  check(`${w}px: no console or page errors`, page.errors.length === 0, page.errors.join("; ").slice(0, 200));
  await page.close();
}

// ---------- 5. Navigation (desktop inline, phone menu) ----------
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const page = await newPage(w, h);
  await page.click(".envelope");
  await sleep(1900);
  await page.evaluate(() => (document.documentElement.style.scrollBehavior = "auto"));
  const labels = await page.evaluate(() => [...document.querySelectorAll(".nav-links a")].map((a) => a.textContent.trim()));
  check(`${w}px nav: Invitation, Our Story, The Day, Moments, RSVP in order`, labels.join(",") === "Invitation,Our Story,The Day,Moments,RSVP", labels.join(","));
  const mobile = w < 640;
  if (mobile) {
    const before = await page.evaluate(() => getComputedStyle(document.querySelector(".nav-links")).display);
    await page.click(".nav-toggle");
    const after = await page.evaluate(() => ({ d: getComputedStyle(document.querySelector(".nav-links")).display, x: document.querySelector(".nav-toggle").getAttribute("aria-expanded") }));
    check("Phone menu: closed by default, opens with the button (aria-expanded true)", before === "none" && after.d === "flex" && after.x === "true");
    await page.screenshot({ path: join(SHOTS, "mobile-390-2b-menu-open.jpg"), type: "jpeg", quality: 86 });
    await page.keyboard.press("Escape");
    check("Phone menu: Escape closes it", (await page.evaluate(() => getComputedStyle(document.querySelector(".nav-links")).display)) === "none");
  }
  let ok = true;
  const detail = [];
  for (const id of ["invitation", "story", "the-day", "moments", "rsvp"]) {
    await page.evaluate(() => scrollTo(0, 0));
    if (mobile) await page.click(".nav-toggle");
    await page.click(`.nav-links a[href="#${id}"]`);
    await sleep(250);
    const r = await page.evaluate((id) => ({ hash: location.hash, top: Math.round(document.getElementById(id).getBoundingClientRect().top), menu: getComputedStyle(document.querySelector(".nav-links")).position === "absolute" ? getComputedStyle(document.querySelector(".nav-links")).display : "inline" }), id);
    const good = r.hash === `#${id}` && r.top >= -2 && r.top <= 80 && (!mobile || r.menu === "none");
    ok &&= good;
    detail.push(`${id}:${r.top}`);
  }
  check(`${w}px nav: each link scrolls its section to the top${mobile ? " and closes the menu" : ""}`, ok, detail.join(" "));
  await page.goto(BASE + "/#rsvp", { waitUntil: "networkidle2" });
  const deep = await state(page);
  check(`${w}px deep link #rsvp skips the entrance`, !deep.entranceShown && !deep.sealed);
  await page.close();
}

// ---------- 6. The Day: times, addresses, maps, directions ----------
{
  const page = await newPage(1440, 900);
  await page.click(".envelope");
  await sleep(1900);
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    document.getElementById("the-day").scrollIntoView();
  });
  await sleep(4000); // let the lazy map iframes request their documents
  const d = await page.evaluate(() => ({
    text: document.getElementById("the-day").innerText,
    events: [...document.querySelectorAll(".event")].map((e) => ({
      text: e.innerText,
      src: e.querySelector("iframe").getAttribute("src"),
      title: e.querySelector("iframe").title,
      lazy: e.querySelector("iframe").loading,
      filter: getComputedStyle(e.querySelector("iframe")).filter,
      h: Math.round(e.querySelector("iframe").getBoundingClientRect().height),
      href: e.querySelector("a.button").href,
      target: e.querySelector("a.button").target,
      rel: e.querySelector("a.button").rel,
      label: e.querySelector("a.button").textContent.trim(),
    })),
  }));
  const [c, r] = d.events;
  const up = (t) => t.toUpperCase();
  check("The Day: Saturday, 10 April 2027, and the Calgary time note", up(d.text).includes("SATURDAY, 10 APRIL 2027") && d.text.includes("Both times are Calgary time"));
  check("Church Mass: 2:00 p.m. Calgary time, Holy Name Catholic Church, full address", /2:00 p\.m\./.test(c.text) && up(c.text).includes("CALGARY TIME") && c.text.includes("Holy Name Catholic Church") && c.text.includes("2223 34 St SW") && c.text.includes("Calgary, AB T3E 2W2, Canada"));
  check("Reception: 4:00 p.m. Calgary time, Quality Inn venue name, full address", /4:00 p\.m\./.test(r.text) && up(r.text).includes("CALGARY TIME") && r.text.includes("Quality Inn & Conference Centre Calgary - Macleod Trail") && r.text.includes("4206 Macleod Trl SE") && r.text.includes("Calgary, AB T2G 2R7, Canada"));
  check("Church map: verified embed source, lazy, titled, unfiltered, usable height", c.src.includes(EXPECT.church.embed) && c.lazy === "lazy" && c.title.includes("Holy Name Catholic Church") && c.filter === "none" && c.h >= 260, `${c.h}px`);
  check("Reception map: verified embed source, lazy, titled, unfiltered, usable height", r.src.includes(EXPECT.reception.embed) && r.lazy === "lazy" && r.title.includes("Quality Inn") && r.filter === "none" && r.h >= 260, `${r.h}px`);
  check("Get Directions (church): exact supplied link, opens in a new tab safely", c.href === EXPECT.church.directions && c.target === "_blank" && c.rel.includes("noopener") && c.label === "Get Directions");
  check("Get Directions (reception): exact supplied link, opens in a new tab safely", r.href === EXPECT.reception.directions && r.target === "_blank" && r.rel.includes("noopener") && r.label === "Get Directions");
  check("Dress code shows English style", up(d.text).includes("DRESS CODE") && d.text.includes("English style"));

  const frames = page.frames().map((f) => f.url()).filter((u) => u.includes("google.com/maps/embed"));
  check("Both Google map frames loaded in the browser", frames.length === 2, `${frames.length} of 2 frames loaded`);

  // Maps blocked: address and directions must remain.
  const blocked = await browser.newPage();
  await blocked.setViewport({ width: 390, height: 844 });
  await blocked.setRequestInterception(true);
  blocked.on("request", (q) => (q.url().includes("google.com/maps") ? q.abort() : q.continue()));
  await blocked.goto(BASE + "/#the-day", { waitUntil: "networkidle2" });
  await sleep(800);
  const b = await blocked.evaluate(() => [...document.querySelectorAll(".event")].map((e) => ({ addr: e.querySelector(".event-address").innerText, href: e.querySelector("a.button").href, vis: e.querySelector("a.button").getBoundingClientRect().height > 0, fallback: e.querySelector(".map-fallback").getBoundingClientRect().height > 0 })));
  check("With Google Maps blocked: both addresses, fallback notes and directions links remain", b.length === 2 && b.every((x) => x.vis && x.fallback) && b[0].addr.includes(EXPECT.church.address) && b[1].addr.includes(EXPECT.reception.address) && b[0].href === EXPECT.church.directions && b[1].href === EXPECT.reception.directions);
  await blocked.screenshot({ path: join(SHOTS, "mobile-390-maps-blocked.jpg"), type: "jpeg", quality: 86 });
  await blocked.close();
  await page.close();
}

// ---------- 7. Directions links resolve to the right places ----------
for (const [name, e] of Object.entries(EXPECT)) {
  try {
    const res = await fetch(e.directions, { redirect: "follow" });
    const url = decodeURIComponent(res.url);
    const want = name === "church" ? /Holy\+Name\+Catholic\+Parish|Holy Name Catholic Parish/i : /Quality\+Inn|Quality Inn/i;
    check(`Directions link (${name}) resolves to the intended Google Maps place`, want.test(url), url.slice(0, 110));
  } catch (err) {
    check(`Directions link (${name}) resolves to the intended Google Maps place`, false, `could not be fetched: ${err.message}`);
  }
}

// ---------- 8. RSVP form behaviour (saving is covered by tests/rsvp-http.test.mjs) ----------
{
  const page = await newPage(390, 844);
  await page.click(".envelope");
  await sleep(1900);
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = "auto";
    document.getElementById("rsvp").scrollIntoView();
  });
  await page.waitForFunction(() => document.querySelector(".rsvp-form")?.getAttribute("aria-busy") !== "true", { timeout: 15000 });
  const read = () =>
    page.evaluate(() => ({
      total: document.querySelector(".rsvp-total output").textContent.trim(),
      label: document.querySelector(".rsvp-total span").textContent.trim(),
      adults: document.querySelector('input[name="adults"]')?.value ?? null,
      children: document.querySelector('input[name="children"]')?.value ?? null,
      household: !!document.querySelector('input[name="household"]'),
      text: document.getElementById("rsvp").innerText,
    }));
  let v = await read();
  check("RSVP: 'Please respond by 9 January 2027, 11:59 p.m. Calgary time.' is shown", v.text.includes("Please respond by 9 January 2027, 11:59 p.m. Calgary time."));
  check("RSVP default: 1 adult (the respondent), 0 children, total 1", v.adults === "1" && v.children === "0" && v.total === "1" && v.label === "Total attending, including you");
  check("RSVP: adults cannot go below 1 while attending", await page.evaluate(() => document.querySelector('button[aria-label="One adult fewer"]').disabled));
  for (let i = 0; i < 2; i++) await page.click('button[aria-label="One adult more"]');
  for (let i = 0; i < 2; i++) await page.click('button[aria-label="One child more"]');
  v = await read();
  check("RSVP: 3 adults + 2 children gives total 5", v.total === "5", `total ${v.total}`);
  check("RSVP: household name hidden for an individual", !v.household);
  await page.click('input[name="party"][value="household"]');
  check("RSVP: household name (optional) appears for a household", (await read()).household);
  await page.click('input[name="attendance"][value="declining"]');
  v = await read();
  check("RSVP decline: counts removed, total attending 0", v.adults === null && v.total === "0");
  await page.click('input[name="attendance"][value="attending"]');
  check("RSVP: switching back to attending restores the counts", (await read()).total === "5");
  const mail = await page.evaluate(() => document.querySelector(".colophon a[href^='mailto:']")?.getAttribute("href"));
  check("Contact: edwardezeanaka@gmail.com mail link in the footer", mail === "mailto:edwardezeanaka@gmail.com", mail);
  check("Replay control is still in the footer", await page.evaluate(() => document.querySelector(".colophon button")?.textContent.trim() === "Replay the opening"));
  await page.close();
}

await browser.close();
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
if (failed.length) {
  console.log("Failed:\n- " + failed.map((f) => `${f.name}${f.detail ? ` (${f.detail})` : ""}`).join("\n- "));
  process.exit(1);
}
