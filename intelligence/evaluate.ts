import { analyze, ask } from "./engine.ts";
import { models } from "./models.ts";
// Fixed synthetic smoke suite. These examples are visible during development.
const samples = [
  ["The monthly membership costs 49 dollars.", "Pricing & value", "neutral"],
  [
    "A surprise surcharge made this too expensive.",
    "Pricing & value",
    "negative",
  ],
  [
    "The discount was excellent value for money.",
    "Pricing & value",
    "positive",
  ],
  [
    "My parcel arrived six days late. Very frustrating.",
    "Delivery & waiting",
    "negative",
  ],
  [
    "The promised delivery time was three hours.",
    "Delivery & waiting",
    "neutral",
  ],
  [
    "My shipment arrived early. I loved the speedy delivery!",
    "Delivery & waiting",
    "positive",
  ],
  [
    "The app crashes constantly and loses my data.",
    "Quality & reliability",
    "negative",
  ],
  [
    "Our new appliance broke after a week. Totally disappointed.",
    "Quality & reliability",
    "negative",
  ],
  ["Support replied in 20 minutes.", "Support & service", "neutral"],
  [
    "Your agents were wonderful and resolved my issue immediately.",
    "Support & service",
    "positive",
  ],
  [
    "I hate that the help desk never answers calls.",
    "Support & service",
    "negative",
  ],
  [
    "The login screen keeps rejecting my password. Terrible!",
    "Purchase & access",
    "negative",
  ],
  ["Registration requires an email address.", "Purchase & access", "neutral"],
  [
    "I cannot complete my purchase because the card payment fails.",
    "Purchase & access",
    "negative",
  ],
  [
    "I wish the software supported more integrations.",
    "Product capabilities",
    "negative",
  ],
  [
    "We cancelled our renewal and switched providers.",
    "Retention & switching",
    "neutral",
  ],
  [
    "Their new advertising campaign targets college students.",
    "Acquisition & positioning",
    "neutral",
  ],
] as const;
const docs = samples.map(([body], i) => ({
  body,
  id: i + 1,
  source: "Test",
  title: "Example " + (i + 1),
  channel: "upload" as const,
  seen: 0,
  published: "",
  url: "",
  delta: "",
}));
const { report, vectors } = await analyze(
  docs,
  "Reduce customer churn",
  "Renewal rate",
);
const questions = [
  ["How much does the monthly membership cost?", 1, "49"],
  ["How many days late did my parcel arrive?", 4, "six"],
  ["How long did support take to reply?", 9, "20"],
  ["Who does the advertising campaign target?", 17, "college students"],
  ["Who founded the company?", 0, ""],
  ["What city is headquarters in?", 0, ""],
  ["What was our net profit last year?", 0, ""],
] as const;
const errors: string[] = [];
let topic = 0,
  sentiment = 0,
  qa = 0,
  refused = 0;
for (const f of report.findings) {
  const i = f.source.id - 1;
  if (f.theme === samples[i][1]) topic++;
  else errors.push("Theme " + (i + 1) + " → " + f.theme);
  if (f.sentiment === samples[i][2]) sentiment++;
  else errors.push("Sentiment " + (i + 1) + " → " + f.sentiment);
}
for (const [q, id, needle] of questions) {
  const a = await ask(q, vectors);
  if (!id && !a.answer) refused++;
  else if (
    id &&
    id === a.citation &&
    a.answer.toLowerCase().includes(needle) &&
    docs[id - 1].body.includes(a.answer)
  )
    qa++;
  else errors.push(q + " → " + (a.answer || "abstained"));
}
console.log(
  JSON.stringify(
    {
      models,
      records: samples.length,
      topic,
      sentiment,
      qa,
      answerable: 4,
      refused,
      unanswerable: 3,
      errors,
    },
    null,
    2,
  ),
);
