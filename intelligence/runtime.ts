import { pipeline, env } from "@huggingface/transformers";
import { modelDir, models } from "./models.ts";

env.allowRemoteModels = false;
env.localModelPath = modelDir;
const opts = {
  dtype: "q8" as const,
  device: "cpu" as const,
  local_files_only: true,
  session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
};
const lazy = <T>(load: () => Promise<T>) => {
  let value: Promise<T> | undefined;
  return () =>
    (value ??= load().catch((e) => {
      value = undefined;
      throw e;
    }));
};
const encoder = lazy(() =>
  pipeline("feature-extraction", models.embeddings[0], opts),
);
const classifier = lazy(() =>
  pipeline("text-classification", models.sentiment[0], opts),
);
const multilingualEncoder = lazy(() =>
  pipeline("feature-extraction", models.multilingualEmbeddings[0], opts),
);
const multilingualClassifier = lazy(() =>
  pipeline("text-classification", models.multilingualSentiment[0], opts),
);
const reader = lazy(() =>
  pipeline("question-answering", models.answer[0], opts),
);

const vectors = new Map<string, number[]>();
const multilingualVectors = new Map<string, number[]>();
const tones = new Map<string, string>();
const multilingualTones = new Map<string, string>();
function remember<T>(cache: Map<string, T>, key: string, value: T) {
  if (cache.size >= 12000) cache.delete(cache.keys().next().value!);
  cache.set(key, value);
  return value;
}
async function encode(texts: string[], vectors: Map<string, number[]>, getEncoder: typeof encoder): Promise<number[][]> {
  const existing = new Map(
    texts.filter((t) => vectors.has(t)).map((t) => [t, vectors.get(t)!]),
  );
  const missing = [...new Set(texts.filter((t) => !existing.has(t)))];
  if (!missing.length) return texts.map((t) => vectors.get(t)!);
  const run = await getEncoder();
  const output: number[][] = [];
  for (let i = 0; i < missing.length; i += 8) {
    const tensor = await run(missing.slice(i, i + 8), {
      pooling: "mean",
      normalize: true,
    });
    output.push(...(tensor.tolist() as number[][]));
    tensor.dispose();
  }
  const fresh = new Map(
    missing.map((t, i) => [t, remember(vectors, t, output[i])]),
  );
  return texts.map((t) => fresh.get(t) ?? existing.get(t)!);
}
export const embed = (texts: string[]) => encode(texts, vectors, encoder);
export const multilingualEmbed = (texts: string[]) => encode(texts, multilingualVectors, multilingualEncoder);
export async function tone(text: string) {
  if (tones.has(text)) return tones.get(text)!;
  const run = await classifier();
  const [result] = (await run(text.slice(0, 450))) as {
    label: string;
    score: number;
  }[];
  return remember(
    tones,
    text,
    result.score < 0.55 ? "uncertain" : result.label.toLowerCase(),
  );
}
export async function multilingualTone(text: string) {
  if (multilingualTones.has(text)) return multilingualTones.get(text)!;
  const run = await multilingualClassifier();
  const scores = await run(text.slice(0,450), {top_k:5}) as {label:string;score:number}[];
  const bins = {negative:0,neutral:0,positive:0};
  for (const result of scores) {
    const stars = Number(result.label.match(/[1-5]/)?.[0]);
    if (stars >= 1 && stars <= 5) bins[stars<3?"negative":stars>3?"positive":"neutral"] += result.score;
  }
  const ordered = Object.entries(bins).sort((a,b)=>b[1]-a[1]);
  const value = bins.negative>=0.25 && bins.positive>=0.25 ? "mixed" : ordered[0][1]>=0.55 ? ordered[0][0] : "uncertain";
  return remember(multilingualTones,text,value);
}
export async function extract(question: string, context: string) {
  const run = await reader();
  const result = (await run(question, context)) as {
    answer: string;
    score: number;
  };
  return result;
}
