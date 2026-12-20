import type { BLESSING_EFFECTS, BLESSING_THEMES, PERSONALITIES, REQUEST_STYLES } from "./blessing-options";
import type { Season } from "./types";

type V<T extends readonly { value: string }[]> = T[number]["value"];

export interface NewBlessingInput {
  displayName: string;
  location?: string;
  personality: V<typeof PERSONALITIES>;
  requestStyle: V<typeof REQUEST_STYLES>;
  requestMessage: string;
  theme: V<typeof BLESSING_THEMES>;
  effects: V<typeof BLESSING_EFFECTS>[];
  givingEnabled: boolean;
  suggestedAmounts: number[]; // naira
}

export type BlessingStatus = "active" | "disabled";

export interface NewBlessing extends NewBlessingInput {
  slug: string;
  editTokenHash: string;
  season: Season;
  createdAt: Date;
}

export interface Blessing extends NewBlessing {
  id: string;
  status: BlessingStatus;
  updatedAt: Date;
}

export type ContributionStatus = "pending" | "confirmed" | "failed";

export interface NewContribution {
  blessingId: string;
  reference: string;
  amountKobo: number;
  provider: string;
  createdAt: Date;
}

export interface Contribution extends NewContribution {
  id: string;
  currency: "NGN";
  status: ContributionStatus;
  confirmedAt: Date | null;
}

export type BlessingErrors = Partial<Record<keyof NewBlessingInput, string>>;
