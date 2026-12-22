import type { Channel } from "../research/types.ts";
export type Source = {
  id: number;
  channel: Channel;
  source: string;
  url: string;
  title: string;
  seen: number;
  published: string;
  rating?: number | null;
};
export type Correction = {
  theme?: string;
  sentiment?: string;
  excluded?: boolean;
  include?: boolean;
  rejectedThemes?: string[];
};
export type Doc = Source & {
  body: string;
  delta: string;
  correction?: Correction;
};
export type Passage = { source: Source; quote: string };
export type Chunk = Passage & { vector: number[]; multilingual?: boolean };
export type Finding = Passage & {
  correction?: Correction;
  theme: string;
  secondaryThemes?: string[];
  language?: string;
  learnedFrom?: number[];
  aspects?: { theme: string; sentiment: string; quote: string }[];
  suggestion?: { theme: string; examples: number[]; similarity: number };
  similarity: number;
  sentiment: string;
};
export type Topic = {
  name: string;
  ids: number[];
  support: string;
  goalFit: number;
  negative: number;
  action: string;
  proposal?: string;
  score: number;
};
export type Comparison = {
  source: Source;
  prices: string[];
  plans?: import("../research/types.ts").PlanPrice[];
  offers?: import("../research/types.ts").ProductOffer[];
  fees?: import("../research/types.ts").FeeRate[];
  change: string;
  summary: string;
};
export type Report = {
  learning?: import("./learning.ts").Calibration[];
  profile?: { industry: string; ids: number[]; provisional: boolean };
  audit?: ReturnType<typeof import("./critic.ts").critique> & {
    duplicateCandidates?: {
      first: number;
      second: number;
      similarity: number;
    }[];
  };
  topics: Topic[];
  findings: Finding[];
  comparisons: Comparison[];
  passages: number;
  skipped: number;
  duplicates: number;
  goal: string;
  metric: string;
  elapsed: number;
  model: string;
};
export type Answer = {
  question: string;
  answer: string;
  hits: (Passage & { similarity: number })[];
  reason?: string;
  conflicts?: { answer: string; citation: number }[];
  citation?: number;
  synthesis?: boolean;
};
export type State = {
  online: boolean;
  status: string;
  progress: string;
  created: number;
  report?: Report;
  answers: Answer[];
  decisions: Record<string, string>;
  stale: boolean;
};
