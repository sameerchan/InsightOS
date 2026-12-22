export const models = {
  embeddings: [
    "Xenova/all-MiniLM-L6-v2",
    "751bff37182d3f1213fa05d7196b954e230abad9",
  ],
  sentiment: [
    "Xenova/twitter-roberta-base-sentiment-latest",
    "f3ec4d0925f90c3ca7ee7814f52d6ee7cf180445",
  ],
  answer: [
    "Xenova/distilbert-base-cased-distilled-squad",
    "bdbb0a5e9c617c3c7ea9f3cbaf2be3ad871bcd7d",
  ],
  multilingualEmbeddings: [
    "Xenova/paraphrase-multilingual-MiniLM-L12-v2",
    "2c4055b12046f11709e9df2c122e59ffbdc2f900",
  ],
  multilingualSentiment: [
    "Xenova/bert-base-multilingual-uncased-sentiment",
    "fad9b372f770c208d2efaf00d02f2cb3b61ec450",
  ],
} as const;
export const artifacts = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "onnx/model_quantized.onnx",
];
export const modelDir = ".data/models/";
export const algorithm = "local-v7";
