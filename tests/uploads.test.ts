import test from "node:test";
import assert from "node:assert/strict";
import { valid, webmBytes } from "./fixtures";
import { MemoryGreetingRepository } from "../src/lib/repo/memory";
import { MemoryVoiceRepository } from "../src/lib/repo/voice-memory";
import { createGreeting, toPublic } from "../src/lib/service";
import { validateGreeting } from "../src/lib/domain/validation";
import { AUDIO_LIMITS, handleVoiceGet, handleVoiceUpload } from "../src/lib/voice";

const up = (body: Buffer, headers: Record<string, string> = {}) =>
  new Request("https://x.ng/api/voice", { method: "POST", body: body as any, headers: { "x-duration-ms": "30000", ...headers } });
const music = (extra: Record<string, string> = {}) => ({ "x-audio-kind": "music", "x-rights-confirmed": "true", ...extra });
const mp3 = (n = 4000) => Buffer.concat([Buffer.from("ID3"), Buffer.alloc(20), Buffer.alloc(n, 3)]);

test("music upload: accepted with the rights confirmation, stored as kind=music", async () => {
  const voices = new MemoryVoiceRepository();
  const res = await handleVoiceUpload(up(mp3(), music()), { voices });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.kind, "music");
  assert.equal((await voices.meta(body.id))?.kind, "music");
});

test("music upload: refused without the rights confirmation, whatever else is right", async () => {
  const voices = new MemoryVoiceRepository();
  for (const h of [{ "x-audio-kind": "music" }, { "x-audio-kind": "music", "x-rights-confirmed": "false" }, { "x-audio-kind": "music", "x-rights-confirmed": "yes" }]) {
    const res = await handleVoiceUpload(up(mp3(), h), { voices });
    assert.equal(res.status, 422);
    assert.match((await res.json()).error, /permission/);
  }
});

test("limits are per kind: music may be larger/longer, voice may not", async () => {
  const voices = new MemoryVoiceRepository();
  const big = mp3(AUDIO_LIMITS.voice.maxBytes + 500_000);
  assert.equal((await handleVoiceUpload(up(big, music()), { voices })).status, 201, "2 MB music is fine");
  assert.equal((await handleVoiceUpload(up(big, { "x-audio-kind": "voice" }), { voices })).status, 413, "2 MB voice note is not");
  assert.equal((await handleVoiceUpload(up(mp3(AUDIO_LIMITS.music.maxBytes + 10), music()), { voices })).status, 413);
  assert.equal((await handleVoiceUpload(up(mp3(), music({ "x-duration-ms": "120000" })), { voices })).status, 201);
  assert.equal((await handleVoiceUpload(up(mp3(), music({ "x-duration-ms": "121000" })), { voices })).status, 422);
  assert.equal((await handleVoiceUpload(up(mp3(), music({ "x-duration-ms": "3000" })), { voices })).status, 422, "music needs at least 5 s");
  assert.equal((await handleVoiceUpload(up(webmBytes(), { "x-duration-ms": "46000" }), { voices })).status, 422, "voice still capped at 45 s");
  assert.equal((await handleVoiceUpload(up(mp3(), { "x-audio-kind": "podcast" }), { voices })).status, 422);
});

test("an uploaded file must really be audio, whatever its name or declared type", async () => {
  const voices = new MemoryVoiceRepository();
  for (const bytes of [Buffer.from("<html><script>alert(1)</script></html>".padEnd(40)), Buffer.from("PK\u0003\u0004" + "x".repeat(40)), Buffer.from("MZ" + "x".repeat(40))]) {
    const res = await handleVoiceUpload(up(bytes, music({ "content-type": "audio/mpeg" })), { voices });
    assert.equal(res.status, 415);
    assert.match((await res.json()).error, /audio file/);
  }
});

test("a greeting with custom music: music becomes 'custom', the track is claimed and served via musicUrl", async () => {
  const repo = new MemoryGreetingRepository(); const voices = new MemoryVoiceRepository();
  const { id } = await (await handleVoiceUpload(up(mp3(), music()), { voices })).json();
  const r = await createGreeting({ ...valid, music: "soft-piano", customMusicId: id }, { repo, voices });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.greeting.music, "custom", "an uploaded track overrides the built-in choice");
    assert.equal((await voices.meta(id))?.claimed, true);
    const pub = toPublic(r.greeting) as any;
    assert.equal(pub.musicUrl, `/api/voice/${id}`);
    assert.equal(pub.hasUploadedAudio, true);
    assert.ok(!("customMusicId" in pub));
  }
});

test("built-in music gets a static URL; no music gets none", async () => {
  const repo = new MemoryGreetingRepository();
  const a = await createGreeting({ ...valid, music: "soft-piano" }, { repo });
  const b = await createGreeting(valid, { repo });
  assert.ok(a.ok && b.ok);
  if (a.ok && b.ok) {
    assert.equal((toPublic(a.greeting) as any).musicUrl, "/audio/soft-piano.mp3");
    assert.equal((toPublic(b.greeting) as any).musicUrl, undefined);
    assert.equal((toPublic(a.greeting) as any).hasUploadedAudio, false);
  }
});

test("'custom' without an uploaded track is rejected; bad ids are rejected", () => {
  const r = validateGreeting({ ...valid, music: "custom" });
  assert.ok(!r.ok && r.errors.music);
  assert.ok(!validateGreeting({ ...valid, customMusicId: "../etc/passwd" }).ok);
});

test("audio ids can't be swapped between slots: a voice note isn't music and vice versa", async () => {
  const repo = new MemoryGreetingRepository(); const voices = new MemoryVoiceRepository();
  const v = await (await handleVoiceUpload(up(webmBytes(), { "x-audio-kind": "voice", "x-duration-ms": "8000" }), { voices })).json();
  const m = await (await handleVoiceUpload(up(mp3(), music()), { voices })).json();
  const a = await createGreeting({ ...valid, customMusicId: v.id }, { repo, voices });
  assert.ok(!a.ok && a.errors.customMusicId);
  const b = await createGreeting({ ...valid, voiceNoteId: m.id }, { repo, voices });
  assert.ok(!b.ok && b.errors.voiceNoteId);
});

test("a track can't be reused by a second greeting", async () => {
  const repo = new MemoryGreetingRepository(); const voices = new MemoryVoiceRepository();
  const { id } = await (await handleVoiceUpload(up(mp3(), music()), { voices })).json();
  assert.ok((await createGreeting({ ...valid, customMusicId: id }, { repo, voices })).ok);
  const again = await createGreeting({ ...valid, customMusicId: id }, { repo, voices });
  assert.ok(!again.ok && /already used/.test(again.errors.customMusicId!));
});

test("takedown: removed audio is 410 Gone, can't be attached, and frees its memory", async () => {
  const repo = new MemoryGreetingRepository(); const voices = new MemoryVoiceRepository();
  const { id } = await (await handleVoiceUpload(up(mp3(50_000), music()), { voices })).json();
  const before = voices.totalBytes;
  assert.ok(before >= 50_000);
  assert.equal(await voices.remove(id, new Date()), true);
  assert.equal(voices.totalBytes, 0);
  const res = await handleVoiceGet(id, new Request("https://x.ng/x"), { voices });
  assert.equal(res.status, 410);
  const g = await createGreeting({ ...valid, customMusicId: id }, { repo, voices });
  assert.ok(!g.ok && g.errors.customMusicId);
  assert.equal(await voices.claim(id, "abcd2345"), false);
  assert.equal(await voices.remove("00000000-0000-4000-8000-000000000000", new Date()), false);
});

test("takedown after publishing: the greeting stays up but its audio answers 410", async () => {
  const repo = new MemoryGreetingRepository(); const voices = new MemoryVoiceRepository();
  const { id } = await (await handleVoiceUpload(up(mp3(), music()), { voices })).json();
  const r = await createGreeting({ ...valid, customMusicId: id }, { repo, voices });
  assert.ok(r.ok);
  await voices.remove(id, new Date());
  assert.equal((await handleVoiceGet(id, new Request("https://x.ng/x"), { voices })).status, 410);
  assert.ok(await repo.findBySlug((r as any).greeting.slug));
});
