import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { startHarness } from "./e2e/harness";
import { MUSIC, values } from "../src/lib/domain/options";

let browser: Browser;
let h: Awaited<ReturnType<typeof startHarness>>;
const NOW = () => new Date("2026-12-18T10:00:00+01:00");
const MUSIC_IDS = values(MUSIC).filter((m) => m !== "none");

before(async () => {
  h = await startHarness({ now: NOW });
  browser = await chromium.launch({ args: ["--no-sandbox"] }); // default autoplay policy: sound needs a user gesture
});
after(async () => { await browser?.close(); await h?.close(); });

const base = { slug: "", recipientName: "Ngozi", senderName: "Emeka", relationship: "friend", style: "heartfelt-emotional", message: "Merry Christmas, Ngozi! Enjoy the music.", theme: "classic-christmas", opening: "envelope", effect: "none", intensity: "balanced", season: "christmas" as const, createdAt: NOW() };
let n = 0;
const slugFor = () => `tracks${"abcdefghjk"[n++]}2`;
async function greeting(over: Record<string, unknown>) {
  const slug = slugFor();
  await h.repo.insert({ ...base, slug, ...over } as any);
  return slug;
}
const state = (page: Page, sel = "audio[aria-label^='Background']") =>
  page.evaluate((s) => { const a = document.querySelector(s) as HTMLAudioElement; return { paused: a.paused, t: a.currentTime, d: a.duration, loop: a.loop, err: a.error?.code ?? null }; }, sel);

test("every music option ships a real audio file that the browser can decode", async () => {
  assert.equal(MUSIC_IDS.length, 5);
  for (const id of MUSIC_IDS) {
    const res = await fetch(`${h.base}/audio/${id}.mp3`);
    assert.equal(res.status, 200, `${id}.mp3 is served`);
    assert.equal(res.headers.get("content-type"), "audio/mpeg");
    assert.ok(Number(res.headers.get("content-length")) > 100_000, `${id}.mp3 isn't a stub`);
  }
  const page = await browser.newPage();
  await page.goto(h.base + "/create/greeting");
  for (const id of MUSIC_IDS) {
    const d = await page.evaluate((u) => new Promise<number>((res) => {
      const a = new Audio(u); a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(-1); setTimeout(() => res(-2), 8000);
    }), `/audio/${id}.mp3`);
    assert.ok(d > 20 && d < 120, `${id}: duration ${d}`);
  }
  await page.close();
});

test("music starts when the recipient opens the envelope, and keeps playing through the ending", async () => {
  const slug = await greeting({ music: "soft-piano" });
  const page = await browser.newPage(); page.setDefaultTimeout(8000);
  await page.goto(`${h.base}/g/${slug}`);
  assert.equal(await page.locator("audio[aria-label^='Background']").isVisible(), false, "controls hidden on the closed envelope");

  await page.getByRole("button", { name: "Open an Envelope" }).click();
  await page.waitForFunction(() => { const a = document.querySelector("audio") as HTMLAudioElement; return !a.paused && a.currentTime > 0.4; });
  let s = await state(page);
  assert.equal(s.paused, false); assert.equal(s.loop, true); assert.equal(s.err, null);
  assert.equal(await page.locator("audio[aria-label^='Background']").isVisible(), true);

  const before = s.t;
  await page.getByRole("button", { name: /surprise ending/ }).click();
  await page.getByText("One more thing…").waitFor();
  await page.waitForTimeout(700);
  s = await state(page);
  assert.equal(s.paused, false, "music is not cut when moving to the ending");
  assert.ok(s.t > before, "and it is still advancing");

  await page.getByRole("button", { name: /Read it again/ }).click();
  assert.equal((await state(page)).paused, false);
  await page.close();
});

test("a greeting with no music has no player at all", async () => {
  const slug = await greeting({ music: "none" });
  const page = await browser.newPage();
  await page.goto(`${h.base}/g/${slug}`);
  await page.getByRole("button", { name: "Open an Envelope" }).click();
  assert.equal(await page.locator("audio").count(), 0);
  await page.close();
});

test("a missing music file is reported to the recipient instead of failing silently", async () => {
  const slug = await greeting({ music: "not-a-real-track" });
  const page = await browser.newPage(); page.setDefaultTimeout(8000);
  await page.goto(`${h.base}/g/${slug}`);
  await page.getByRole("button", { name: "Open an Envelope" }).click();
  await page.getByText("Music couldn't be loaded").waitFor();
  await page.close();
});

test("music pauses while the voice message plays and resumes afterwards", async () => {
  const mp3 = readFileSync("public/audio/soft-piano.mp3"); // a real, decodable file standing in for a voice note
  const { id } = await h.voices.insert({ kind: "voice", mime: "audio/mpeg", durationMs: 5000, bytes: mp3.subarray(0, 60_000), createdAt: NOW() });
  const slug = await greeting({ music: "afrobeat-instrumental", voiceNoteId: id });
  const page = await browser.newPage(); page.setDefaultTimeout(8000);
  await page.goto(`${h.base}/g/${slug}`);
  await page.getByRole("button", { name: "Open an Envelope" }).click();
  await page.waitForFunction(() => { const a = document.querySelector("audio") as HTMLAudioElement; return !a.paused && a.currentTime > 0.3; });

  await page.evaluate(() => (document.querySelector("audio[aria-label^='Voice']") as HTMLAudioElement).play());
  await page.waitForFunction(() => (document.querySelector("audio[aria-label^='Background']") as HTMLAudioElement).paused);
  assert.equal((await state(page, "audio[aria-label^='Voice']")).paused, false, "voice is playing");

  await page.evaluate(() => (document.querySelector("audio[aria-label^='Voice']") as HTMLAudioElement).pause());
  await page.waitForFunction(() => !(document.querySelector("audio[aria-label^='Background']") as HTMLAudioElement).paused);
  await page.close();
});

test("a user who pauses the music themselves is not overridden by the voice message ending", async () => {
  const mp3 = readFileSync("public/audio/soft-piano.mp3");
  const { id } = await h.voices.insert({ kind: "voice", mime: "audio/mpeg", durationMs: 5000, bytes: mp3.subarray(0, 60_000), createdAt: NOW() });
  const slug = await greeting({ music: "calm-emotional", voiceNoteId: id });
  const page = await browser.newPage(); page.setDefaultTimeout(8000);
  await page.goto(`${h.base}/g/${slug}`);
  await page.getByRole("button", { name: "Open an Envelope" }).click();
  await page.waitForFunction(() => !(document.querySelector("audio") as HTMLAudioElement).paused);
  await page.evaluate(() => (document.querySelector("audio[aria-label^='Background']") as HTMLAudioElement).pause());
  await page.evaluate(() => (document.querySelector("audio[aria-label^='Voice']") as HTMLAudioElement).play());
  await page.waitForTimeout(400);
  await page.evaluate(() => (document.querySelector("audio[aria-label^='Voice']") as HTMLAudioElement).pause());
  await page.waitForTimeout(400);
  assert.equal((await state(page)).paused, true, "music stays paused because the user paused it");
  await page.close();
});
