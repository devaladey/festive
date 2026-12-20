export const valid = {
  recipientName: "Tunde Bakare",
  senderName: "Amaka Okafor",
  relationship: "friend",
  style: "nigerian-festive-humour",
  message: "Merry Christmas Tunde! Wishing you joy and plenty chop.",
  theme: "nigerian-christmas",
  opening: "envelope",
};

export const validBlessing = {
  displayName: "Chinedu \"ChiBoy\"",
  location: "Lekki, Lagos",
  personality: "funny-playful",
  requestStyle: "general",
  requestMessage: "My people! Christmas is here, if you feel led, do Christmas for me!",
  theme: "nigerian-christmas-celebration",
  effects: ["confetti", "sparkles"],
};

// A tiny but valid WebM/EBML header followed by filler, enough for container sniffing.
export const webmBytes = (n = 4000) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01]), Buffer.alloc(n, 7)]);
