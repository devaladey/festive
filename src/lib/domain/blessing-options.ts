export const PERSONALITIES = [
  { value: "funny-playful", label: "Funny and playful" },
  { value: "dramatic-humorous", label: "Dramatic and humorous" },
  { value: "sweet-charming", label: "Sweet and charming" },
  { value: "respectful-polite", label: "Respectful and polite" },
  { value: "prayerful-inspirational", label: "Prayerful and inspirational" },
  { value: "bold-confident", label: "Bold and confident" },
] as const;

export const REQUEST_STYLES = [
  { value: "general", label: "General festive blessing" },
  { value: "something-special", label: "Help me with something special" },
  { value: "christmas-celebration", label: "Support my Christmas celebration" },
  { value: "new-year-celebration", label: "Support my New Year celebration" },
  { value: "custom", label: "Let me write my own request" },
] as const;

export const BLESSING_THEMES = [
  { value: "nigerian-christmas-celebration", label: "Nigerian Christmas Celebration" },
  { value: "luxury-festive", label: "Luxury Festive Vibes" },
  { value: "funny-dramatic", label: "Funny and Dramatic" },
  { value: "minimal-elegant", label: "Minimal and Elegant" },
  { value: "new-year-celebration", label: "New Year Celebration" },
] as const;

export const BLESSING_EFFECTS = [
  { value: "confetti", label: "Confetti" },
  { value: "sparkles", label: "Sparkles" },
  { value: "fireworks", label: "Fireworks" },
  { value: "lights", label: "Festive lights" },
] as const;

/** Suggested amounts in naira. Visitors can always type a custom amount too. */
export const PRESET_AMOUNTS_NAIRA = [2000, 5000, 10000, 20000] as const;
