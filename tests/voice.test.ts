import test from "node:test";
import assert from "node:assert/strict";
import { webmBytes } from "./fixtures";
import { MemoryVoiceRepository } from "../src/lib/repo/voice-memory";
import { handleVoiceGet, handleVoiceUpload, sniffAudio, VOICE_LIMITS } from "../src/lib/voice";

const up = (body: Buffer | string, headers: Record<string, string> = {}) =>
  new Request("https://x.ng/api/voice", { method: "POST", body: body as any, headers: { "x-duration-ms": "8000", "content-type": "audio/webm", ...headers } });

test("sniffAudio recognises webm, ogg, mp4, mp3 and rejects everything else", () => {
  assert.equal(sniffAudio(webmBytes()), "audio/webm");
  assert.equal(sniffAudio(Buffer.concat([Buffer.from("OggS"), Buffer.alloc(20)])), "audio/ogg");
  assert.equal(sniffAudio(Buffer.concat([Buffer.alloc(4), Buffer.from("ftypM4A "), Buffer.alloc(20)])), "audio/mp4");
  assert.equal(sniffAudio(Buffer.concat([Buffer.from("ID3"), Buffer.alloc(20)])), "audio/mpeg");
  for (const bad of ["<html><script>alert(1)</script></html>", "GIF89a" + "x".repeat(20), "MZ" + "x".repeat(30), "short"]) {
    assert.equal(sniffAudio(Buffer.from(bad)), null, bad);
  }
});

test("upload stores a real recording and returns an id", async () => {
  const voices = new MemoryVoiceRepository();
  const res = await handleVoiceUpload(up(webmBytes()), { voices });
  assert.equal(res.status, 201);
  const { id, durationMs, url } = await res.json();
  assert.equal(durationMs, 8000); assert.equal(url, `/api/voice/${id}`);
  assert.equal((await voices.meta(id))?.mime, "audio/webm");
});

test("the stored type comes from the bytes, not the client header", async () => {
  const voices = new MemoryVoiceRepository();
  const { id } = await (await handleVoiceUpload(up(webmBytes(), { "content-type": "text/html" }), { voices })).json();
  assert.equal((await voices.meta(id))?.mime, "audio/webm");
});

test("upload rejects non-audio, oversize, and bad/missing durations", async () => {
  const voices = new MemoryVoiceRepository();
  assert.equal((await handleVoiceUpload(up("<script>alert(1)</script>".padEnd(50, " ")), { voices })).status, 415);
  assert.equal((await handleVoiceUpload(up(webmBytes(VOICE_LIMITS.maxBytes + 10)), { voices })).status, 413);
  assert.equal((await handleVoiceUpload(up(webmBytes(), { "content-length": "99999999" }), { voices })).status, 413);
  for (const d of ["", "abc", "100", "46000", "8000.5", "-1"]) {
    assert.equal((await handleVoiceUpload(up(webmBytes(), { "x-duration-ms": d }), { voices })).status, 422, `duration ${d}`);
  }
});

test("GET serves the bytes with safe headers", async () => {
  const voices = new MemoryVoiceRepository();
  const bytes = webmBytes(100);
  const { id } = await voices.insert({ kind: "voice", mime: "audio/webm", durationMs: 5000, bytes, createdAt: new Date() });
  const res = await handleVoiceGet(id, new Request("https://x.ng/x"), { voices });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "audio/webm");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("accept-ranges"), "bytes");
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
});

test("GET honours Range requests (needed for Safari/iOS)", async () => {
  const voices = new MemoryVoiceRepository();
  const bytes = Buffer.from(Array.from({ length: 100 }, (_, i) => i));
  const { id } = await voices.insert({ kind: "voice", mime: "audio/webm", durationMs: 5000, bytes, createdAt: new Date() });
  const get = (range: string) => handleVoiceGet(id, new Request("https://x.ng/x", { headers: { range } }), { voices });
  const a = await get("bytes=0-9");
  assert.equal(a.status, 206); assert.equal(a.headers.get("content-range"), "bytes 0-9/100");
  assert.deepEqual([...Buffer.from(await a.arrayBuffer())], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const open = await get("bytes=90-");
  assert.equal(open.headers.get("content-range"), "bytes 90-99/100");
  const tail = await get("bytes=-5");
  assert.deepEqual([...Buffer.from(await tail.arrayBuffer())], [95, 96, 97, 98, 99]);
  assert.equal((await get("bytes=500-600")).status, 416);
  assert.equal((await get("bytes=oops")).status, 200); // malformed range is ignored
});

test("GET: unknown and malformed ids are 404", async () => {
  const voices = new MemoryVoiceRepository();
  for (const id of ["00000000-0000-4000-8000-000000000000", "../../etc/passwd", "nope"]) {
    assert.equal((await handleVoiceGet(id, new Request("https://x.ng/x"), { voices })).status, 404, id);
  }
});
