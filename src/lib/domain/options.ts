// Single source of truth for every choice offered in the wizard.
// Values are what we store in Postgres; labels/blurbs are what people see.

export const RELATIONSHIPS = [
  { value: "friend", label: "Friend" },
  { value: "parent", label: "Parent" },
  { value: "sibling", label: "Sibling" },
  { value: "partner", label: "Partner / Spouse" },
  { value: "child", label: "Child" },
  { value: "relative", label: "Relative" },
  { value: "colleague", label: "Colleague" },
  { value: "boss-mentor", label: "Boss / Mentor" },
  { value: "other", label: "Other" },
] as const;

export const STYLES = [
  { value: "funny-playful", label: "Funny & Playful", blurb: "For jokes, laughter, teasing, and hilarious festive messages." },
  { value: "nigerian-festive-humour", label: "Nigerian Festive Humour", blurb: "Relatable Nigerian expressions, playful drama, family jokes." },
  { value: "heartfelt-emotional", label: "Heartfelt & Emotional", blurb: "Sincere wishes, appreciation, prayers, and touching messages." },
  { value: "romantic", label: "Romantic", blurb: "For partners and loved ones." },
  { value: "family-friends", label: "Family & Friends", blurb: "Warm, joyful messages for people close to you." },
  { value: "professional-respectful", label: "Professional & Respectful", blurb: "For colleagues, clients, bosses, mentors, and business relationships." },
  { value: "prayerful-inspirational", label: "Prayerful & Inspirational", blurb: "Blessings, encouragement, gratitude, and faith-filled wishes." },
] as const;

export const MUSIC = [
  { value: "christmas-instrumental", label: "Christmas Instrumental" },
  { value: "afrobeat-instrumental", label: "Joyful Afrobeat Instrumental" },
  { value: "soft-piano", label: "Soft Piano" },
  { value: "festive-orchestra", label: "Festive Orchestra" },
  { value: "calm-emotional", label: "Calm and Emotional" },
  { value: "none", label: "No Background Music" },
] as const;

/** Stored in greetings.music when the sender uploaded their own track (see customMusicId). */
export const CUSTOM_MUSIC = "custom";

export const THEMES = [
  { value: "classic-christmas", label: "Classic Christmas" },
  { value: "christmas-magic", label: "Christmas Magic" },
  { value: "nigerian-christmas", label: "Nigerian Christmas" },
  { value: "elegant-minimal", label: "Elegant & Minimal" },
  { value: "romantic", label: "Romantic" },
  { value: "celebration", label: "Celebration" },
] as const;

export const OPENINGS = [
  { value: "envelope", label: "Open an Envelope" },
  { value: "gift", label: "Unwrap a Gift" },
  { value: "card", label: "Open a Greeting Card" },
  { value: "magical-reveal", label: "Magical Reveal" },
  { value: "immediate", label: "Show Immediately" },
] as const;

export const EFFECTS = [
  { value: "confetti", label: "Confetti" },
  { value: "lights", label: "Sparkling lights" },
  { value: "snow", label: "Falling snow" },
  { value: "fireworks", label: "Fireworks" },
  { value: "hearts", label: "Floating hearts" },
  { value: "particles", label: "Festive particles" },
  { value: "none", label: "No effects" },
] as const;

export const INTENSITIES = [
  { value: "subtle", label: "Subtle" },
  { value: "balanced", label: "Balanced" },
  { value: "celebratory", label: "Celebratory" },
] as const;

type Opt = readonly { readonly value: string }[];
export const values = <T extends Opt>(o: T) => o.map((x) => x.value) as T[number]["value"][];
export const labelOf = (o: readonly { value: string; label: string }[], v: string) =>
  o.find((x) => x.value === v)?.label ?? v;
