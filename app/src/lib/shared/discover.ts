import type { AuthorDto, PersonDto } from "./types";

/** A contribution or a tip, read from a confirmed transaction (the feed's "Live on-chain"). */
export type LiveEventDto = {
  signature: string;
  blockTime: number;
  kind: "contribution" | "tip";
  amount: string;
  supporter: AuthorDto;
  creator: AuthorDto;
  post: string | null;
  postTitle: string | null;
};

/** A creator worth following, with the figures that ranked them. */
export type SuggestionDto = PersonDto & { totalReceived: string; trackRecord: number };
