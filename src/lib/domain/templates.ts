import type { NewGreetingInput, Season } from "./types";

type Ctx = Pick<NewGreetingInput, "recipientName" | "senderName" | "style" | "nickname">;

const BODY: Record<Season, Record<NewGreetingInput["style"], string>> = {
  christmas: {
    "funny-playful": "I checked Santa's list twice. You barely made it, but Merry Christmas! Eat well, rest well, and don't let anybody finish the jollof before you reach the pot.",
    "nigerian-festive-humour": "Before rice finish for pot, just know say I remember you this December! Wishing you plenty chop, small wahala, and big blessings. Merry Christmas!",
    "heartfelt-emotional": "Thank you for being my steady rock through every season of this year. I'm grateful for you more than I say. May this Christmas fill your home with warmth and peace.",
    romantic: "Every December feels warmer because I get to celebrate it with you. Merry Christmas, my love. Here's to more laughter and more seasons together.",
    "family-friends": "Wishing our favourite person laughter, good food, and endless joy this Christmas. Thank you for always showing up when it matters most.",
    "professional-respectful": "Warmest season's greetings and sincere gratitude for your support and partnership this year. Wishing you a restful Christmas and a prosperous year ahead.",
    "prayerful-inspirational": "May your home overflow with peace, favour, and new testimonies this Christmas. May every door you knock on open, and every prayer find its answer.",
  },
  odun: {
    "funny-playful": "You survived another year. Respect! Happy New Year. May your data last, your NEPA behave, and your resolutions survive past January.",
    "nigerian-festive-humour": "Another year, another testimony! Happy New Year. May your January salary last till the end of the month, and may wahala find another address.",
    "heartfelt-emotional": "Thank you for being there through everything this year. I'm so grateful for you. Wishing you a gentle, joyful New Year full of good things.",
    romantic: "Another year, and I'd still choose you every time. Happy New Year, my love. Here's to everything we're building together.",
    "family-friends": "Happy New Year! Wishing you and yours health, laughter, and plenty to celebrate. Thank you for being part of my year.",
    "professional-respectful": "Wishing you a successful and fulfilling New Year. Thank you for your partnership and support, and I look forward to achieving more together.",
    "prayerful-inspirational": "May this New Year open doors that no man can shut. May you walk in favour, peace, and new beginnings all year long.",
  },
};

/** A deterministic starter draft for "Write it myself" (the AI step plugs in later). */
export function draftMessage(ctx: Ctx, season: Season): string {
  const who = ctx.nickname || ctx.recipientName || "my friend";
  const from = ctx.senderName ? `\n\nWith love,\n${ctx.senderName}` : "";
  return `Dear ${who},\n\n${BODY[season][ctx.style]}${from}`;
}

export function whatsappShareUrl(link: string, recipientName: string, senderName: string): string {
  const text = `🎄 ${senderName} made a festive surprise for ${recipientName}! Open it here: ${link}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

type BlessingCtx = { displayName: string; location?: string; personality: string; requestStyle: string };
const BLESSING_BODY: Record<Season, Record<string, string>> = {
  christmas: {
    "funny-playful": "Christmas is here and your favourite person has survived another year on pure vibes and grace. If you feel led to do Christmas for me, even a small blessing will fund my jollof and joy!",
    "dramatic-humorous": "Dear people, the season of giving has arrived and my pot is looking at me with sadness. If your heart says do Christmas for me, abeg let it be a testimony!",
    "sweet-charming": "Christmas is my favourite time of the year because of people like you. If you'd like to add a little sparkle to my celebration, I'd be so grateful. Your smile alone already counts!",
    "respectful-polite": "Warm Christmas greetings. If it is on your heart and within your means, a small gift towards my celebration would be sincerely appreciated. Thank you for your kindness either way.",
    "prayerful-inspirational": "May this Christmas bring you peace, favour, and open doors. If you feel led to bless my celebration, I receive it with gratitude and I pray it returns to you multiplied.",
    "bold-confident": "I showed up all year and I'm showing up this Christmas. If you've enjoyed having me around, do Christmas for me. Giving is optional, the blessing is mutual!",
  },
  odun: {
    "funny-playful": "New year, same fine person! If you feel led to do Odun for me, even a small blessing will fund my January survival plan and zero stress.",
    "dramatic-humorous": "Another year has begun and my account is giving me the silent treatment. If your heart says do Odun for me, abeg let it be a testimony!",
    "sweet-charming": "A brand-new year and I'm so thankful for you. If you'd like to add some sparkle to my New Year, I'd be so grateful. Your good wishes already mean the world!",
    "respectful-polite": "Happy New Year. If it is on your heart and within your means, a small gift toward my New Year celebration would be sincerely appreciated. Thank you either way.",
    "prayerful-inspirational": "May this New Year open doors that no one can shut. If you feel led to bless my celebration, I receive it gladly and pray every seed returns as harvest.",
    "bold-confident": "New year, big plans. If you believe in what I'm building, do Odun for me. Giving is optional, the good vibes are free!",
  },
};
export function blessingTemplate(ctx: BlessingCtx, season: Season): string {
  const where = ctx.location ? ` your favourite person in ${ctx.location}` : "";
  const body = BLESSING_BODY[season][ctx.personality] ?? BLESSING_BODY[season]["funny-playful"];
  return `My people!${where ? ` It's${where}.` : ""} ${body}`.replace("  ", " ");
}
