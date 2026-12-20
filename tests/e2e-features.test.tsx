import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright";
import { startHarness } from "./e2e/harness";
import type { AiClient } from "../src/lib/ai/client";

const NOW = () => new Date("2026-12-18T10:00:00+01:00");
let browser: Browser;
let h: Awaited<ReturnType<typeof startHarness>>;
const aiCalls: any[] = [];
const ai: AiClient = { complete: async (a) => { aiCalls.push(a); return a.user.includes("<draft>") ? "Merry Christmas, Tunde! Wishing you and yours joy, peace and plenty jollof." : "Dear Tunde, may your Christmas overflow with laughter and good food. Love, Amaka."; } };

before(async () => {
  h = await startHarness({ now: NOW, ai });
  browser = await chromium.launch({ args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
});
after(async () => { await browser?.close(); await h?.close(); });

const newPage = async (opts: Parameters<Browser["newContext"]>[0] = {}) => {
  const ctx = await browser.newContext({ permissions: ["microphone"], ...opts });
  ctx.setDefaultTimeout(8000);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return { ctx, page, errors };
};
const ignorable = (e: string) => /audio|mp3|404|Failed to load resource/i.test(e);

async function fillGreetingToStep3(page: Page) {
  await page.goto(`${h.base}/create/greeting`);
  await page.getByLabel("Who are you sending this to?").fill("Tunde Bakare");
  await page.getByLabel("And who is sending the greeting?").fill("Amaka Okafor");
  await page.getByLabel("Friend", { exact: true }).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByLabel(/Funny & Playful/).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
}

test("AI: generate writes into the message, Undo restores, improve sends the draft", async () => {
  const { ctx, page, errors } = await newPage();
  await fillGreetingToStep3(page);
  await page.locator("textarea").fill("my own words here, please keep");
  await page.getByRole("button", { name: /Write it with AI/ }).click();
  await page.getByText(/Done! Edit anything/).waitFor();
  assert.match(await page.locator("textarea").inputValue(), /^Dear Tunde, may your Christmas overflow/);
  await page.getByRole("button", { name: /Undo/ }).click();
  assert.equal(await page.locator("textarea").inputValue(), "my own words here, please keep");

  await page.locator("textarea").fill("hapy xmas tunde, hope u enjoy");
  await page.getByRole("button", { name: /Improve my draft/ }).click();
  await page.getByText(/plenty jollof/).waitFor({ state: "attached" }).catch(() => {});
  await page.waitForFunction(() => (document.querySelector("textarea") as HTMLTextAreaElement).value.includes("jollof"));
  const last = aiCalls.at(-1);
  assert.match(last.user, /<draft>hapy xmas tunde, hope u enjoy<\/draft>/);
  assert.match(last.user, /Recipient: Tunde Bakare/);
  assert.match(last.user, /Style: Funny & Playful/);

  await page.locator("textarea").fill("short");
  assert.equal(await page.getByRole("button", { name: /Improve my draft/ }).isDisabled(), true, "needs at least 10 characters");
  assert.deepEqual(errors.filter((e) => !ignorable(e)), []);
  await ctx.close();
});

test("AI unavailable: generate falls back to a template and says so; improve reports an error", async () => {
  const noAi = await startHarness({ now: NOW, ai: null });
  const { ctx, page } = await newPage();
  await page.goto(`${noAi.base}/create/greeting`);
  await page.getByLabel("Who are you sending this to?").fill("Tunde");
  await page.getByLabel("And who is sending the greeting?").fill("Amaka");
  await page.getByLabel("Friend", { exact: true }).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByLabel(/Funny & Playful/).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByRole("button", { name: /Write it with AI/ }).click();
  await page.getByText(/AI isn't available right now/).waitFor();
  assert.match(await page.locator("textarea").inputValue(), /Dear Tunde/);
  await page.getByRole("button", { name: /Improve my draft/ }).click();
  await page.getByText(/AI is unavailable right now/).waitFor();
  await ctx.close(); await noAi.close();
});

test("voice: record in a real browser, preview, publish, and the recipient can play it", async () => {
  const { ctx, page, errors } = await newPage();
  await page.goto(`${h.base}/create/greeting`);
  await page.getByLabel("Who are you sending this to?").fill("Ngozi");
  await page.getByLabel("And who is sending the greeting?").fill("Emeka");
  await page.getByLabel("Friend", { exact: true }).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByLabel(/Heartfelt/).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.locator("textarea").fill("Merry Christmas Ngozi, listen to my voice note too!");
  await page.getByRole("button", { name: "Continue →", exact: true }).click();

  // Step 4: record ~1.5 seconds from the fake microphone
  await page.getByRole("button", { name: /Record a voice message/ }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).waitFor();
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  const audio = page.getByLabel("Your recorded voice message");
  await audio.waitFor();
  const src = await audio.getAttribute("src");
  assert.match(src!, /^\/api\/voice\/[0-9a-f-]{36}$/);
  const id = src!.split("/").pop()!;
  const meta = await h.voices.meta(id);
  assert.ok(meta && meta.durationMs >= 1000 && meta.durationMs <= 3500, `duration ${meta?.durationMs}`);
  assert.ok(["audio/webm", "audio/ogg", "audio/mp4"].includes(meta!.mime), meta!.mime);
  assert.equal(meta!.claimed, false);

  // Re-record then remove works
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: /Record a voice message/ }).waitFor();
  await page.getByRole("button", { name: /Record a voice message/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await audio.waitFor();
  const finalId = (await audio.getAttribute("src"))!.split("/").pop()!;

  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByLabel("Classic Christmas").check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByRole("button", { name: /Publish/ }).click();
  await page.getByTestId("published").waitFor();
  const link = await page.getByLabel("Greeting link").inputValue();
  assert.equal((await h.voices.meta(finalId))?.claimed, true, "voice note is claimed by the greeting");

  const r = await ctx.newPage();
  r.on("pageerror", (e) => errors.push(e.message));
  await r.goto(link);
  await r.getByRole("button", { name: "Open an Envelope" }).click();
  const player = r.getByLabel("Voice message from Emeka");
  await player.waitFor();
  assert.equal(await player.getAttribute("src"), `/api/voice/${finalId}`);
  // the browser can actually decode it
  const ok = await r.evaluate(async (u) => {
    const a = new Audio(u); a.preload = "metadata";
    return await new Promise<boolean>((res) => { a.onloadedmetadata = () => res(true); a.onerror = () => res(false); setTimeout(() => res(false), 5000); });
  }, `/api/voice/${finalId}`);
  assert.equal(ok, true, "audio element loads metadata for the recorded file");
  const range = await fetch(`${h.base}/api/voice/${finalId}`, { headers: { range: "bytes=0-9" } });
  assert.equal(range.status, 206);
  assert.deepEqual(errors.filter((e) => !ignorable(e)), []);
  await ctx.close();
});

test("voice: microphone permission denied shows a helpful message", async () => {
  const ctx = await browser.newContext(); // no mic permission; fake UI flag would auto-accept, so stub the failure
  ctx.setDefaultTimeout(8000);
  await ctx.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
  });
  const page = await ctx.newPage();
  await page.goto(`${h.base}/create/greeting`);
  await page.getByLabel("Who are you sending this to?").fill("A");
  await page.getByLabel("And who is sending the greeting?").fill("B");
  await page.getByLabel("Friend", { exact: true }).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByLabel(/Heartfelt/).check();
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.locator("textarea").fill("Merry Christmas to you and yours!");
  await page.getByRole("button", { name: "Continue →", exact: true }).click();
  await page.getByRole("button", { name: /Record a voice message/ }).click();
  assert.match(await page.getByRole("alert").innerText(), /Microphone access was blocked/);
  await ctx.close();
});

// ---------- blessing pages ----------

async function publishBlessing(page: Page, over: { name?: string; amounts?: boolean } = {}) {
  await page.goto(`${h.base}/create/blessing`);
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  assert.match(await page.locator(".err").first().innerText(), /required/i);
  await page.getByLabel("Display name or nickname").fill(over.name ?? "Chinedu ChiBoy");
  await page.getByLabel(/Location/).fill("Lekki, Lagos");
  await page.getByLabel("Funny and playful").check();
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByLabel("General festive blessing").check();
  await page.getByRole("button", { name: /Insert sample/ }).click();
  assert.match(await page.locator("textarea").inputValue(), /Lekki/);
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByLabel("Luxury Festive Vibes").check();
  await page.getByLabel("Confetti").check();
  await page.getByLabel("Sparkles").check();
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  assert.equal(await page.getByRole("checkbox", { name: "₦5,000" }).isChecked(), true);
  await page.getByRole("checkbox", { name: "₦20,000" }).uncheck();
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByRole("button", { name: "Publish My Page" }).click();
  await page.getByTestId("blessing-published").waitFor();
  return {
    url: await page.getByLabel("Public link").inputValue(),
    editUrl: await page.getByLabel("Private edit link").inputValue(),
  };
}

test("blessing: create page, visitor gives, provider confirms, owner sees the total", async () => {
  const { ctx, page, errors } = await newPage();
  const { url, editUrl } = await publishBlessing(page);
  const slug = url.split("/bless/")[1];
  assert.match(slug, /^chinedulekki|^chineduchiboy-[2-9a-hj-km-np-z]{4}$/);
  assert.match(editUrl, new RegExp(`/bless/edit/${slug}\\?token=[A-Za-z0-9_-]{24}$`));
  const stored = await h.blessings.findBySlug(slug);
  assert.deepEqual(stored?.suggestedAmounts, [2000, 5000, 10000]);
  assert.deepEqual(stored?.effects, ["confetti", "sparkles"]);
  assert.ok(!editUrl.includes(stored!.editTokenHash), "only a hash is stored");

  // Visitor (fresh context)
  const v = await newPage();
  await v.page.goto(url);
  assert.match(await v.page.getByTestId("blessing-card").innerText(), /Chinedu ChiBoy/);
  assert.equal(await v.page.getByText("100% Voluntary").count(), 1);
  assert.equal(await v.page.getByLabel("₦20,000").count(), 0, "unticked amount isn't offered");
  await v.page.getByLabel("₦10,000").check();
  await v.page.getByRole("button", { name: "Bless Chinedu (₦10,000)" }).click();
  await v.page.waitForURL(/\/pay\/dcfm-/);
  const ref = v.page.url().split("/pay/")[1];
  assert.equal((await h.blessings.findContribution(ref))?.status, "pending", "nothing is counted before the provider confirms");
  assert.equal((await h.blessings.findContribution(ref))?.amountKobo, 1_000_000);

  await v.page.locator("#pay").click();
  await v.page.getByTestId("state-confirmed").waitFor();
  assert.match(await v.page.getByTestId("state-confirmed").innerText(), /Blessing confirmed/);
  assert.equal((await h.blessings.findContribution(ref))?.status, "confirmed");

  // Owner dashboard via the private link
  const o = await newPage();
  await o.page.goto(editUrl);
  await o.page.getByTestId("manage").waitFor();
  assert.equal(await o.page.getByTestId("count").innerText(), "1");
  assert.equal(await o.page.getByTestId("total").innerText(), "₦10,000");
  // a wrong token shows nothing
  await o.page.goto(editUrl.replace(/token=.*/, "token=wrongwrongwrongwrongwrong"));
  await o.page.getByText(/couldn't open that edit link/).waitFor();
  for (const c of [ctx, v.ctx, o.ctx]) await c.close();
  assert.deepEqual([...errors, ...v.errors, ...o.errors].filter((e) => !ignorable(e)), []);
});

test("blessing: failed payment shows the failed state; nothing is recorded; Try Again resets", async () => {
  const { ctx, page } = await newPage();
  const { url } = await publishBlessing(page, { name: "Ada" });
  const v = await newPage();
  await v.page.goto(url);
  await v.page.getByRole("button", { name: /^Bless Ada/ }).click();
  await v.page.waitForURL(/\/pay\//);
  const ref = v.page.url().split("/pay/")[1];
  await v.page.locator("#fail").click();
  await v.page.getByTestId("state-failed").waitFor();
  assert.match(await v.page.getByTestId("state-failed").innerText(), /No blessing was recorded/);
  assert.equal((await h.blessings.findContribution(ref))?.status, "failed");
  await v.page.getByRole("button", { name: "Try Again" }).click();
  await v.page.getByTestId("give-box").waitFor();
  for (const c of [ctx, v.ctx]) await c.close();
});

test("blessing: leaving checkout without paying stays pending; 'Cancel & return' goes back", async () => {
  const { ctx, page } = await newPage();
  const { url } = await publishBlessing(page, { name: "Bisi" });
  const v = await newPage();
  await v.page.goto(url);
  await v.page.getByRole("button", { name: /^Bless Bisi/ }).click();
  await v.page.waitForURL(/\/pay\//);
  await v.page.locator("#back").click();
  await v.page.getByTestId("state-pending").waitFor();
  assert.match(await v.page.getByTestId("state-pending").innerText(), /We will only mark this blessing complete once the provider confirms it/);
  await v.page.getByRole("button", { name: /Cancel & return/ }).click();
  await v.page.getByTestId("give-box").waitFor();
  for (const c of [ctx, v.ctx]) await c.close();
});

test("blessing: custom amount is validated in the browser and by the server", async () => {
  const { ctx, page } = await newPage();
  const { url } = await publishBlessing(page, { name: "Chioma" });
  const v = await newPage();
  await v.page.goto(url);
  await v.page.getByLabel(/custom amount/i).fill("100");
  await v.page.getByRole("button", { name: /^Bless Chioma/ }).click();
  assert.match(await v.page.getByRole("alert").innerText(), /minimum blessing is ₦500/);
  assert.equal(v.page.url(), url, "no navigation to checkout");
  await v.page.getByLabel(/custom amount/i).fill("7,500");
  await v.page.getByRole("button", { name: "Bless Chioma (₦7,500)" }).click();
  await v.page.waitForURL(/\/pay\//);
  const ref = v.page.url().split("/pay/")[1];
  assert.equal((await h.blessings.findContribution(ref))?.amountKobo, 750_000);
  const bad = await fetch(`${h.base}/api/blessings/${url.split("/bless/")[1]}/contributions`, { method: "POST", body: JSON.stringify({ amountNaira: 5 }) });
  assert.equal(bad.status, 422);
  for (const c of [ctx, v.ctx]) await c.close();
});

test("blessing: owner can pause the page (visitors see unavailable) and turn giving off", async () => {
  const { ctx, page } = await newPage();
  const { url, editUrl } = await publishBlessing(page, { name: "Dayo" });
  const o = await newPage();
  await o.page.goto(editUrl);
  await o.page.locator("textarea").fill("Updated: abeg do Christmas for me, no pressure at all!");
  await o.page.getByRole("button", { name: "Save message" }).click();
  await o.page.getByText("Saved!").waitFor();
  const v = await newPage();
  await v.page.goto(url);
  assert.match(await v.page.getByTestId("blessing-card").innerText(), /Updated: abeg do Christmas/);

  await o.page.getByLabel("Accept voluntary blessings").uncheck();
  await o.page.getByText("Blessings are off.").waitFor();
  await v.page.reload();
  assert.equal(await v.page.getByTestId("give-box").count(), 0, "no giving UI when giving is off");

  await o.page.getByRole("button", { name: "Pause this page" }).click();
  await o.page.getByText(/Page paused/).waitFor();
  const res = await fetch(url);
  assert.equal(res.status, 404);
  assert.match(await res.text(), /unavailable/);
  for (const c of [ctx, v.ctx, o.ctx]) await c.close();
});

test("blessing: payments not configured gives a clear error instead of a broken checkout", async () => {
  const off = await startHarness({ now: NOW, payments: false });
  const { ctx, page } = await newPage();
  await page.goto(`${off.base}/create/blessing`);
  await page.getByLabel("Display name or nickname").fill("Efe");
  await page.getByLabel("Bold and confident").check();
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByLabel("General festive blessing").check();
  await page.locator("textarea").fill("Christmas is here and I am feeling blessed already!");
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByRole("button", { name: "Next →", exact: true }).click();
  await page.getByRole("button", { name: "Publish My Page" }).click();
  await page.getByTestId("blessing-published").waitFor();
  const url = await page.getByLabel("Public link").inputValue();
  await page.goto(url);
  await page.getByRole("button", { name: /^Bless Efe/ }).click();
  assert.match(await page.getByRole("alert").innerText(), /Payments aren't available right now/);
  await ctx.close(); await off.close();
});

test("blessing: a blessing in January is 'odun' and branded accordingly", async () => {
  const odun = await startHarness({ now: () => new Date("2026-12-29T10:00:00+01:00") });
  const res = await fetch(`${odun.base}/api/blessings`, { method: "POST", body: JSON.stringify({
    displayName: "Kemi", personality: "sweet-charming", requestStyle: "new-year-celebration",
    requestMessage: "Happy new year my people, bless me if you feel led!", theme: "new-year-celebration" }) });
  const { url } = await res.json();
  const { ctx, page } = await newPage();
  await page.goto(url.replace(/^https?:\/\/[^/]+/, odun.base));
  assert.match(await page.getByTestId("blessing-card").innerText(), /Do Odun for Me!/);
  await ctx.close(); await odun.close();
});
