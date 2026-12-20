import test from "node:test";
import assert from "node:assert/strict";
import { valid, webmBytes } from "./fixtures";
import { MemoryGreetingRepository } from "../src/lib/repo/memory";
import { MemoryVoiceRepository } from "../src/lib/repo/voice-memory";
import { createGreeting, toPublic } from "../src/lib/service";

const setup = async () => {
  const repo = new MemoryGreetingRepository(); const voices = new MemoryVoiceRepository();
  const { id } = await voices.insert({ kind: "voice", mime: "audio/webm", durationMs: 9000, bytes: webmBytes(), createdAt: new Date() });
  return { repo, voices, id };
};

test("a greeting can carry a recorded voice note, which then becomes claimed", async () => {
  const { repo, voices, id } = await setup();
  const r = await createGreeting({ ...valid, voiceNoteId: id }, { repo, voices });
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.greeting.voiceNoteId, id);
    assert.equal((await voices.meta(id))?.claimed, true);
    const pub = toPublic(r.greeting) as any;
    assert.equal(pub.voiceUrl, `/api/voice/${id}`);
    assert.ok(!("voiceNoteId" in pub));
  }
});

test("unknown, malformed or already-used voice notes are rejected", async () => {
  const { repo, voices, id } = await setup();
  const missing = await createGreeting({ ...valid, voiceNoteId: "00000000-0000-4000-8000-000000000000" }, { repo, voices });
  assert.ok(!missing.ok && missing.errors.voiceNoteId);
  const junk = await createGreeting({ ...valid, voiceNoteId: "../x" }, { repo, voices });
  assert.ok(!junk.ok && junk.errors.voiceNoteId);
  assert.ok((await createGreeting({ ...valid, voiceNoteId: id }, { repo, voices })).ok);
  const reuse = await createGreeting({ ...valid, voiceNoteId: id }, { repo, voices });
  assert.ok(!reuse.ok && /already used/.test(reuse.errors.voiceNoteId!));
});

test("greetings without voice are unaffected", async () => {
  const { repo, voices } = await setup();
  const r = await createGreeting(valid, { repo, voices });
  assert.ok(r.ok && (toPublic((r as any).greeting) as any).voiceUrl === undefined);
});
