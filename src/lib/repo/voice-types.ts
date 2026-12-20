export type AudioKind = "voice" | "music";
export interface VoiceMeta { id: string; kind: AudioKind; mime: string; durationMs: number; claimed: boolean; removed: boolean }
export interface VoiceNote extends VoiceMeta { bytes: Buffer }

/** Stores uploaded/recorded audio (voice messages and custom background music). */
export interface VoiceRepository {
  insert(v: { kind: AudioKind; mime: string; durationMs: number; bytes: Buffer; createdAt: Date; rightsConfirmedAt?: Date }): Promise<{ id: string }>;
  get(id: string): Promise<VoiceNote | null>;
  meta(id: string): Promise<VoiceMeta | null>;
  /** Attach to a greeting. True only if it was still unclaimed. */
  claim(id: string, greetingSlug: string): Promise<boolean>;
  /** Takedown: after this the audio is served as 410 Gone and can't be attached. */
  remove(id: string, at: Date): Promise<boolean>;
}
