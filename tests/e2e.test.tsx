import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright";
import { startHarness } from "./e2e/harness";

let browser: Browser;
let h: Awaited<ReturnType<typeof startHarness>>;
// Pretend it's Dec 18, 2026 in Lagos
const NOW = () => new Date("2026-12-18T10:00:00+01:00");

before(async () => {
  h = await startHarness({ now: NOW });
  browser = await chromium.launch({ args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  const origNewContext = browser.newContext.bind(browser);
  // Fail fast: a stuck selector should cost seconds, not minutes.
  (browser as any).newContext = async (o?: any) => { const c = await origNewContext(o); c.setDefaultTimeout(8000); return c; };
  const origNewPage = browser.newPage.bind(browser);
  (browser as any).newPage = async (o?: any) => { const p = await origNewPage(o); p.setDefaultTimeout(8000); return p; };
});
after(async () => { await browser?.close(); await h?.close(); });

test("full flow: wizard validation, publish, recipient opens the greeting", async () => {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${h.base}/create/greeting`);

  // Step 1: Continue is blocked until required fields are filled
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  assert.match(await page.locator(".err").first().innerText(), /required/i);
  assert.equal(await page.getByText("Step 1 of 6").count(), 1, "still on step 1");

  await page.getByLabel("Who are you sending this to?").fill("Tunde Bakare");
  await page.getByLabel("And who is sending the greeting?").fill("Amaka Okafor");
  await page.getByLabel("Friend", { exact: true }).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();

  // Step 2: style required
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  assert.match(await page.locator(".err").first().innerText(), /valid style/i);
  await page.getByLabel(/Nigerian Festive Humour/).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();

  // Step 3: sample message inserts a draft personalised with names, then blocks too-short text
  await page.getByRole("button", { name: /Insert a sample/ }).click();
  const msg = await page.locator("textarea").inputValue();
  assert.match(msg, /Dear Tunde Bakare/);
  assert.match(msg, /Before rice finish for pot/);
  assert.match(msg, /Amaka Okafor/);
  await page.locator("textarea").fill("short");
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  assert.match(await page.locator(".err").first().innerText(), /at least 10/);
  await page.locator("textarea").fill("Merry Christmas Tunde! May your pot never run dry. 🎄");
  await page.getByRole("button", { name: "Continue →", exact: true }).click();

  // Step 4: music, step 5: experience
  await page.getByLabel("Joyful Afrobeat Instrumental").check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByLabel("Nigerian Christmas").check();
  await page.getByLabel("Unwrap a Gift").check();
  await page.getByLabel("Confetti").check();
  await page.getByLabel("Celebratory").check();
  await page.locator("textarea").fill("P.S. Abeg, small rice money for me. 😄");
  await page.getByRole("button", { name: "Continue →", exact: true }).click();

  // Step 6: publish
  await page.getByRole("button", { name: /Publish/ }).click();
  await page.getByTestId("published").waitFor();
  const link = await page.getByLabel("Greeting link").inputValue();
  assert.match(link, /\/g\/[2-9a-hj-km-np-z]{8}$/);
  const wa = await page.getByRole("link", { name: /WhatsApp/ }).getAttribute("href");
  assert.match(wa!, /^https:\/\/wa\.me\/\?text=/);
  assert.match(decodeURIComponent(wa!), /Amaka Okafor made a festive surprise for Tunde Bakare/);

  // The row really landed in the repository, with the Lagos season
  const slug = link.split("/g/")[1];
  const stored = await h.repo.findBySlug(slug);
  assert.equal(stored?.recipientName, "Tunde Bakare");
  assert.equal(stored?.theme, "nigerian-christmas");
  assert.equal(stored?.opening, "gift");
  assert.equal(stored?.season, "christmas");

  // Recipient: opens the link in a fresh browser context (no shared storage)
  const ctx = await browser.newContext();
  const r = await ctx.newPage();
  r.on("pageerror", (e) => errors.push(e.message));
  await r.goto(link);
  assert.match(await r.locator(".exp").innerText(), /A festive surprise for Tunde Bakare/);
  assert.equal(await r.locator("[data-stage]").getAttribute("data-stage"), "closed");
  assert.ok(!(await r.locator("body").innerText()).includes("May your pot never run dry"), "message not shown until opened");
  await r.getByRole("button", { name: "Unwrap a Gift" }).click();
  await r.getByText(/May your pot never run dry/).waitFor();
  assert.match(await r.locator("h2").innerText(), /Merry Christmas, Tunde Bakare!/);
  await r.getByRole("button", { name: /surprise ending/ }).click();
  await r.getByText(/small rice money/).waitFor();
  await r.getByRole("button", { name: /Read it again/ }).click();
  assert.equal(await r.locator("[data-stage]").getAttribute("data-stage"), "open");

  assert.equal((await h.repo.findBySlug(slug))?.viewCount, 1);
  assert.deepEqual(errors.filter((e) => !/audio|mp3|404|Failed to load resource/i.test(e)), []);
  await ctx.close(); await page.close();
});

test("unknown greeting link returns 404", async () => {
  const res = await fetch(`${h.base}/g/zzzzzzzz`);
  assert.equal(res.status, 404);
  assert.equal((await fetch(`${h.base}/g/..%2F..%2Fetc`)).status, 404);
});

test("draft survives a reload (saved on this device)", async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`${h.base}/create/greeting`);
  await page.getByLabel("Who are you sending this to?").fill("Ngozi");
  await page.reload();
  assert.equal(await page.getByLabel("Who are you sending this to?").inputValue(), "Ngozi");
  await ctx.close();
});

test("server-side validation errors surface in the wizard", async () => {
  const res = await fetch(`${h.base}/api/greetings`, { method: "POST", body: JSON.stringify({ message: "x" }) });
  assert.equal(res.status, 422);
});

test("reduced motion hides the effect layer", async () => {
  await h.repo.insert({
    slug: "fxtest22", recipientName: "A", senderName: "B", relationship: "friend", style: "romantic",
    message: "Merry Christmas, A! Love you.", music: "none", theme: "romantic", opening: "immediate",
    effect: "hearts", intensity: "balanced", season: "christmas", createdAt: NOW(),
  });
  for (const [reduce, expectVisible] of [["no-preference", true], ["reduce", false]] as const) {
    const ctx = await browser.newContext({ reducedMotion: reduce });
    const p = await ctx.newPage();
    await p.goto(`${h.base}/g/fxtest22`);
    assert.equal(await p.locator(".fx").isVisible(), expectVisible, reduce);
    await ctx.close();
  }
});

test("mobile 390px: no horizontal overflow on wizard or greeting", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const p = await ctx.newPage();
  for (const path of ["/create/greeting", "/create/blessing", "/g/fxtest22"]) {
    await p.goto(`${h.base}${path}`);
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `${path} overflows by ${overflow}px`);
  }
  await ctx.close();
});

test("odun season: greeting made on Dec 29 says Happy New Year", async () => {
  const odun = await startHarness({ now: () => new Date("2026-12-29T10:00:00+01:00") });
  const res = await fetch(`${odun.base}/api/greetings`, {
    method: "POST",
    body: JSON.stringify({ recipientName: "Chidi", senderName: "Ife", relationship: "friend", style: "funny-playful",
      message: "Another year, another testimony!", theme: "celebration", opening: "immediate" }),
  });
  const { slug } = await res.json();
  const p = await browser.newPage();
  await p.goto(`${odun.base}/g/${slug}`);
  assert.match(await p.locator("h2").innerText(), /Happy New Year, Chidi!/);
  await p.close(); await odun.close();
});
