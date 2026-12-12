// Teacher chapter jobs share Crew Control's OpenAI-compatible LiteLLM proxy.
import { estimate, validate } from "./gateway.js";

const failure = (message, status) => Object.assign(new Error(message), {status});
const MAX_MODELS = 3;

export function configuredModels(raw) {
  const models = JSON.parse(raw || "{}");
  return Object.entries(models).map(([id, spec]) => {
    if (!/^[\w@./:-]{1,160}$/.test(id) || id === "auto" || !spec ||
        !Number.isInteger(spec.level) || spec.level < 1 || spec.level > 4 ||
        !Number.isInteger(spec.context) || !Number.isInteger(spec.output) ||
        spec.output < 512 || spec.context <= spec.output) {
      throw failure("Invalid Crew Control authoring model configuration.", 503);
    }
    return {id, level:spec.level, context:spec.context, output:spec.output};
  });
}

export function selectModels(models, task, selected) {
  return models.filter(model => (selected === "auto" || selected === model.id) &&
    model.level >= task.level && model.output >= task.output &&
    model.context >= task.input + task.output)
    .sort((a,b) => a.level - b.level || a.id.localeCompare(b.id));
}

export function crewProxy(env, request = fetch) {
  const endpoint = env("AIMERS_CREW_LITELLM_URL").trim();
  const secret = env("AIMERS_CREW_LITELLM_KEY").trim();
  const configured = configuredModels(env("AIMERS_CREW_LITELLM_MODELS"));
  const base = endpoint && new URL(endpoint);
  if (base && (base.protocol !== "https:" || base.username || base.password || base.search || base.hash)) {
    throw failure("Crew Control requires a private, authenticated HTTPS gateway configuration.", 503);
  }
  const url = base && base.href.replace(/\/$/, "");
  const active = Boolean(url && secret && configured.length);
  async function call(path, timeout, body) {
    const response = await request(url + path, {
      method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(timeout),
      headers: {Authorization: "Bearer " + secret, "Content-Type": "application/json"},
      body: body && JSON.stringify(body)
    });
    if (!response.ok) throw failure("Crew Control gateway HTTP " + response.status, response.status);
    return response.json();
  }
  async function models() {
    if (!active) return [];
    const result = await call("/models", 5000);
    if (!Array.isArray(result?.data)) throw failure("Crew Control returned an invalid model list.", 503);
    const aliases = new Set(result.data.map(model => model.id));
    return configured.filter(model => aliases.has(model.id));
  }
  async function generate(kind, prompt, meta, selected) {
    if (!active) throw failure("Connect the shared Crew Control LiteLLM gateway before creating chapters.", 503);
    // The estimates come from AIMERS; quotas, provider keys and cooldowns stay in LiteLLM.
    const task = estimate(kind, prompt, meta);
    task.output = kind === "review" ? 1024 : kind === "plan" ? 3072 : 4096;
    const eligible = selectModels(await models(), task, selected).slice(0, MAX_MODELS);
    if (!eligible.length) throw failure("No connected model meets this batch's complexity and context requirements. Select Auto or approve a stronger alias.", 422);
    let retryable = false;
    for (const model of eligible) {
      try {
        const result = await call("/chat/completions", 22000, {
          model: model.id, messages: [{role:"user", content:prompt}], max_tokens:task.output
        });
        const choice = result?.choices?.[0];
        if (!choice || choice.finish_reason === "length") throw failure("Incomplete model output.", 422);
        const data = JSON.parse(validate(kind, choice.message?.content, {...meta, structured:true}));
        return {data, model:model.id, level:task.level};
      } catch (error) {
        if ([401,403].includes(error.status)) throw failure("Crew Control rejected the AIMERS worker credential or model access.", 422);
        if ([408,429,500,502,503,504].includes(error.status) || ["TimeoutError","TypeError"].includes(error.name)) retryable = true;
      }
    }
    throw failure(retryable ? "Crew Control is rate limited or temporarily unavailable." :
      "The selected model(s) did not return a valid batch. Try Auto or a stronger model.", retryable ? 429 : 422);
  }
  return {active, models, generate};
}
