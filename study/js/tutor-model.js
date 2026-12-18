import { env, pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = new URL("../model/", import.meta.url).href;
env.backends.onnx.wasm.numThreads = 1;

const model = "Xenova/all-MiniLM-L6-v2";
let encoder;
let lastCorpus;
let lastVectors;

self.onmessage = async ({data}) => {
  try {
    const {id, question, passages} = data;
    if (!encoder) {
      self.postMessage({id, phase: "loading"});
      encoder = await pipeline("feature-extraction", model, {device: "wasm", dtype: "q8"});
    }
    const corpus = JSON.stringify(passages);
    if (corpus !== lastCorpus) {
      const output = await encoder(passages, {pooling: "mean", normalize: true});
      lastVectors = output.tolist();
      lastCorpus = corpus;
    }
    const [query] = (await encoder([question], {pooling: "mean", normalize: true})).tolist();
    const matches = lastVectors.map((vector, index) => ({index,
      score: vector.reduce((sum, x, k) => sum + x * query[k], 0),
    })).sort((a,b) => b.score-a.score).filter(row => row.score >= 0.32).slice(0,2).map(row => row.index);
    self.postMessage({id, matches});
  } catch {
    self.postMessage({id: data.id, failed: true});
  }
};
