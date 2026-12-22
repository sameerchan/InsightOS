import { clauseLabels, explicitTone, issueClauses, multilingualLabels, multilingualCue } from "./issues.ts";

export type ReviewedExample = { id: number; body: string; theme: string };
type Example = ReviewedExample & { vectors: number[][]; broad: string[] };
export type Calibration = {
  language: "english" | "multilingual";
  examples: number;
  threshold: number;
  tested: number;
  accepted: number;
  correct: number;
  calibrated: boolean;
};
const dot = (a: number[], b: number[]) => a.reduce((sum,x,i)=>sum+x*b[i],0);
const similarity = (a: number[][], b: number[][]) => Math.max(...a.flatMap(v=>b.map(w=>dot(v,w))));
const fingerprint = (body: string) => body.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

export async function prepareLearning(examples: ReviewedExample[], encode: (texts: string[])=>Promise<number[][]>, multilingual = false) {
  // Keep at most 40 distinct, human-reviewed examples for bounded leave-one-out evaluation.
  const distinct = [...new Map(examples.map(e=>[fingerprint(e.body),e])).values()].slice(0,40);
  const labels = multilingual ? multilingualLabels : clauseLabels;
  const cue = multilingual ? multilingualCue : explicitTone;
  const passages = (body: string) => [...new Set([body.slice(0,620), ...issueClauses(body).filter(t=>t.length>=24&&(labels(t).length||cue(t))).slice(0,4)])];
  const texts = distinct.map(e=>passages(e.body));
  const all = texts.length ? await encode(texts.flat()) : [];
  let offset = 0;
  const training: Example[] = distinct.map((e,i)=>{
    const vectors=all.slice(offset,offset+texts[i].length);
    offset+=texts[i].length;
    return {...e,vectors,broad:labels(e.body)};
  });
  function neighbors(vectors: number[][], excluded: number) {
    return training.filter(e=>e.id!==excluded).map(e=>({...e,similarity:similarity(vectors,e.vectors)})).sort((a,b)=>b.similarity-a.similarity);
  }
  function agreement(matches: ReturnType<typeof neighbors>, threshold: number) {
    const first=matches[0];
    if (!first || first.similarity<threshold) return undefined;
    const agreeing=matches.filter(e=>e.theme===first.theme&&e.similarity>=threshold);
    if (agreeing.length<2 || matches.some(e=>e.theme!==first.theme&&e.similarity>=first.similarity-0.06)) return undefined;
    return {theme:first.theme,examples:agreeing.slice(0,3).map(e=>e.id),similarity:agreeing[1].similarity,broad:agreeing.flatMap(e=>e.broad)};
  }
  const stats: Calibration={language:multilingual?"multilingual":"english",examples:training.length,threshold:0.8,tested:training.length,accepted:0,correct:0,calibrated:false};
  const heldOut = training.map(e=>({theme:e.theme,neighbors:neighbors(e.vectors,e.id)}));
  for (const threshold of [0.8,0.74,0.68,0.62]) {
    const evaluated=heldOut.flatMap(e=>{const prediction=agreement(e.neighbors,threshold);return prediction?[{expected:e.theme,predicted:prediction.theme}]:[]});
    const correct=evaluated.filter(e=>e.expected===e.predicted).length;
    if (threshold===0.8) Object.assign(stats,{accepted:evaluated.length,correct});
    const supportedThemes=[...new Set(evaluated.filter(e=>e.expected===e.predicted).map(e=>e.expected))].filter(t=>evaluated.filter(e=>e.expected===t&&e.predicted===t).length>=3);
    if (training.length>=12&&evaluated.length>=8&&correct/evaluated.length>=0.9&&supportedThemes.length>=2)
      Object.assign(stats,{threshold,accepted:evaluated.length,correct,calibrated:true});
  }
  return {
    stats,
    async predict(id: number, body: string, inferred: string, explicit: boolean) {
      if (training.length<2) return {};
      const matches=neighbors(await encode(passages(body)),id);
      const candidate=agreement(matches,0.40);
      if(!candidate||candidate.theme===inferred)return {};
      const strong=agreement(matches,stats.threshold);
      // Broader rule labels may be specialized only after calibration and matching issue context.
      const compatible=strong && (inferred==="Needs review"||!explicit||
        (stats.calibrated&&strong.broad.filter(t=>t===inferred).length>=2));
      if (strong&&compatible) return {theme:strong.theme,learnedFrom:strong.examples};
      return {suggestion:{theme:candidate.theme,examples:candidate.examples,similarity:Math.round(candidate.similarity*100)/100}};
    },
  };
}
