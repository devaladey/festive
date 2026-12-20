import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright";
import { startHarness } from "./e2e/harness";

let browser: Browser;
let h: Awaited<ReturnType<typeof startHarness>>;
const NOW = () => new Date("2026-12-18T10:00:00+01:00");
const VOICE = "tests/assets/voice-3s.mp3";
const TRACK = "public/audio/soft-piano.mp3";      // 40 s
const LONG = "public/audio/calm-emotional.mp3";   // 48 s
const JUNK = "tests/assets/not-audio.mp3";
const next = (p: Page) => p.getByRole("button", { name: "Continue →", exact: true }).click();

before(async () => {
  h = await startHarness({ now: NOW });
  browser = await chromium.launch({ args: ["--no-sandbox"] });
});
after(async () => { await browser?.close(); await h?.close(); });

async function toStep4(page: Page, who = ["Ngozi", "Emeka"]) {
  await page.goto(`${h.base}/create/greeting`);
  await page.getByLabel("Who are you sending this to?").fill(who[0]);
  await page.getByLabel("And who is sending the greeting?").fill(who[1]);
  await page.getByLabel("Friend", { exact: true }).check(); await next(page);
  await page.getByLabel(/Heartfelt/).check(); await next(page);
  await page.locator("textarea").fill("Merry Christmas! Listen to this one."); await next(page);
}
async function finish(page: Page) {
  await next(page);                                   // step 4 -> 5
  await page.getByLabel("Classic Christmas").check(); await next(page);
  await page.getByRole("button", { name: /Publish/ }).click();
  await page.getByTestId("published").waitFor();
  return page.getByLabel("Greeting link").inputValue();
}
const newPage = async () => { const ctx = await browser.newContext(); ctx.setDefaultTimeout(8000); return { ctx, page: await ctx.newPage() }; };

test("voice: upload an existing file instead of recording", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page);
  await page.getByLabel("Choose a voice message file").setInputFiles(VOICE);
  const audio = page.getByLabel("Your recorded voice message");
  await audio.waitFor();
  const id = (await audio.getAttribute("src"))!.split("/").pop()!;
  const meta = await h.voices.meta(id);
  assert.equal(meta?.kind, "voice"); assert.equal(meta?.mime, "audio/mpeg");
  assert.ok(meta!.durationMs > 2500 && meta!.durationMs < 3600, String(meta?.durationMs));

  const link = await finish(page);
  const r = await ctx.newPage();
  await r.goto(link);
  await r.getByRole("button", { name: "Open an Envelope" }).click();
  await r.getByLabel("Voice message from Emeka").waitFor();
  assert.equal(await r.getByRole("button", { name: "Report this greeting" }).count(), 1, "uploaded audio can be reported");
  await ctx.close();
});

test("voice upload errors: too long, too large, not audio", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page);
  const input = page.getByLabel("Choose a voice message file");
  await input.setInputFiles(LONG);
  assert.match(await page.getByRole("alert").innerText(), /48 seconds long\. The maximum is 45 seconds/);
  await input.setInputFiles({ name: "huge.mp3", mimeType: "audio/mpeg", buffer: Buffer.alloc(2_000_000, 1) });
  assert.match(await page.getByRole("alert").innerText(), /too large.*maximum is 1\.5 MB/);
  await input.setInputFiles(JUNK);
  assert.match(await page.getByRole("alert").innerText(), /couldn't read that file/);
  assert.equal(h.voices.totalBytes >= 0, true);
  await ctx.close();
});

test("music: the upload button stays locked until the rights box is ticked", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page);
  const button = page.getByRole("button", { name: /Upload a track/ });
  assert.equal(await button.isDisabled(), true);
  await page.getByLabel(/I own this track or have permission/).check();
  assert.equal(await button.isDisabled(), false);
  await page.getByLabel(/I own this track/).uncheck();
  assert.equal(await button.isDisabled(), true);
  await ctx.close();
});

test("music: upload, publish, recipient hears the custom track; the greeting can be reported", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page, ["Ada", "Chidi"]);
  await page.getByRole("radio", { name: "Soft Piano" }).check();                    // pick a built-in first
  await page.getByLabel(/I own this track/).check();
  await page.getByLabel("Choose a music file").setInputFiles(TRACK);
  await page.getByText(/Using your own track: soft-piano\.mp3/).waitFor();
  assert.equal(await page.getByRole("radio", { name: "Soft Piano" }).isChecked(), false, "custom replaces the built-in choice");
  const trackId = (await page.getByLabel("Your uploaded track").getAttribute("src"))!.split("/").pop()!;
  const meta = await h.voices.meta(trackId);
  assert.equal(meta?.kind, "music"); assert.ok(meta!.durationMs > 38000);

  const link = await finish(page);
  const slug = link.split("/g/")[1];
  const stored = await h.repo.findBySlug(slug);
  assert.equal(stored?.music, "custom"); assert.equal(stored?.customMusicId, trackId);
  assert.equal((await h.voices.meta(trackId))?.claimed, true);

  // Recipient: music starts on open, from the uploaded file, labelled as a custom track
  const r = await ctx.newPage(); r.setDefaultTimeout(8000);
  await r.goto(link);
  await r.getByRole("button", { name: "Open an Envelope" }).click();
  await r.waitForFunction(() => { const a = document.querySelector("audio[aria-label^='Background']") as HTMLAudioElement; return !a.paused && a.currentTime > 0.4; });
  assert.equal(await r.locator("audio[aria-label^='Background']").getAttribute("src"), `/api/voice/${trackId}`);
  await r.getByText("♪ Custom track").waitFor();

  // Reporting
  await r.getByRole("button", { name: "Report this greeting" }).click();
  await r.getByRole("button", { name: "Send report" }).click();
  assert.match(await r.getByRole("alert").innerText(), /required/i);
  await r.getByLabel(/What's wrong/).fill("bad");
  await r.getByRole("button", { name: "Send report" }).click();
  assert.match(await r.getByRole("alert").innerText(), /at least 5/);
  assert.equal(h.reports.items.length, 0, "nothing stored for invalid reports");
  await r.getByLabel(/What's wrong/).fill("This is my song and I didn't give permission");
  await r.getByRole("button", { name: "Send report" }).click();
  await r.getByText(/Thank you\. We'll review this greeting/).waitFor();
  assert.deepEqual(h.reports.items.at(-1)?.greetingSlug, slug);
  assert.match(h.reports.items.at(-1)!.reason, /my song/);
  await ctx.close();
});

test("music: too short, and choosing a built-in track afterwards clears the upload", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page, ["Bola", "Kemi"]);
  await page.getByLabel(/I own this track/).check();
  await page.getByLabel("Choose a music file").setInputFiles(VOICE);               // 3 s
  assert.match(await page.getByRole("alert").innerText(), /too short.*at least 5 seconds/);
  await page.getByLabel("Choose a music file").setInputFiles(TRACK);
  await page.getByText(/Using your own track/).waitFor();
  await page.getByRole("button", { name: "Remove my track" }).click();
  await page.getByRole("radio", { name: "Soft Piano" }).check();
  const link = await finish(page);
  const stored = await h.repo.findBySlug(link.split("/g/")[1]);
  assert.equal(stored?.music, "soft-piano"); assert.equal(stored?.customMusicId, undefined);
  await ctx.close();
});

test("takedown: a removed track shows the 'couldn't be loaded' note and the greeting still works", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page, ["Efe", "Tola"]);
  await page.getByLabel(/I own this track/).check();
  await page.getByLabel("Choose a music file").setInputFiles(TRACK);
  await page.getByText(/Using your own track/).waitFor();
  const id = (await page.getByLabel("Your uploaded track").getAttribute("src"))!.split("/").pop()!;
  const link = await finish(page);
  await h.voices.remove(id, new Date());
  const gone = await fetch(`${h.base}/api/voice/${id}`);
  assert.equal(gone.status, 410);

  const r = await ctx.newPage(); r.setDefaultTimeout(8000);
  await r.goto(link);
  await r.getByRole("button", { name: "Open an Envelope" }).click();
  await r.getByText("♪ Music couldn't be loaded").waitFor();
  await r.getByText(/Merry Christmas! Listen to this one\./).waitFor();
  await ctx.close();
});

test("the wizard's own preview never offers a report button", async () => {
  const { ctx, page } = await newPage();
  await toStep4(page, ["Uche", "Sade"]);
  await page.getByLabel(/I own this track/).check();
  await page.getByLabel("Choose a music file").setInputFiles(TRACK);
  await page.getByText(/Using your own track/).waitFor();
  assert.equal(await page.getByRole("button", { name: "Report this greeting" }).count(), 0);
  await ctx.close();
});
