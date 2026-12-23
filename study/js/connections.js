import { S, api, esc, isTeacher, need, route } from "./core.js";
import { icon } from "./icons.js";
import { view } from "./shell.js";
import { studioLinks } from "./studio.js?v=relay-hub-v1";

const families = {
  groq: ["Groq", "https://api.groq.com/openai/v1"],
  openrouter: ["OpenRouter", "https://openrouter.ai/api/v1"],
  cloudflare: ["Cloudflare Workers AI", "https://api.cloudflare.com/client/v4/accounts/"],
};
const RELAY_PROVIDERS = [
  ["groq", "Groq", "calculator", "amber"],
  ["openrouter", "OpenRouter (:free)", "globe", "sky"],
  ["gemini", "Google Gemini", "sparkles", "teal"],
  ["cloudflare", "Cloudflare Workers AI", "layers", "teal"],
  ["codex", "Codex", "pencil-line", "sage"],
  ["antigravity", "Antigravity", "compass", "sky"],
  ["copilot", "GitHub Copilot", "box", "amber"],
  ["kiro", "Kiro", "zap", "sage"],
];
const accountPattern = /^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([a-f0-9]{32})\/ai\/v1$/;
const familyOf = base => accountPattern.test(base) ? "cloudflare" :
  Object.keys(families).find(key => families[key][1] === base);

export function registerConnections() {
  route(/^\/connections$/, screen);
}

async function screen() {
  if (!isTeacher()) return;
  const root = view(`<section class="studio-area connection-room">
    ${studioLinks()}
    <h1>Relay &amp; providers</h1>
    <p>All 8 Private Relay providers and Cloud Gateway keys in one place — no terminal needed.</p>
    <div data-relay class="relay-hub" aria-label="Private Relay status"><p class="small mut">Checking Private Relay…</p></div>
    <h2 class="conn-section-title">Cloud Gateway (always-on fallback &amp; student tutor)</h2>
    <p data-status role="status">Loading connections…</p>
    <div data-editor></div><div data-registry></div>
  </section>`).firstElementChild;
  const relayBox = root.querySelector("[data-relay]");
  const status = root.querySelector("[data-status]");
  const editor = root.querySelector("[data-editor]");
  const registry = root.querySelector("[data-registry]");
  let data;
  let relayState = { families: [], relay_models: [], cloud_models: [] };

  function renderRelay(errorText = "") {
    const fams = new Set(relayState.families || []);
    const models = Array.isArray(relayState.relay_models) ? relayState.relay_models : [];
    const online = fams.size > 0;
    const byFam = new Map();
    for (const m of models) {
      if (!byFam.has(m.family)) byFam.set(m.family, []);
      byFam.get(m.family).push(m);
    }
    const known = new Set(RELAY_PROVIDERS.map(([id]) => id));
    const extraFams = [...fams].filter(id => !known.has(id)).map(id => [id, id, "layers", "teal"]);
    const allCards = [...RELAY_PROVIDERS, ...extraFams];

    relayBox.innerHTML = `
      <div class="relay-hero">
        <div class="relay-hero-meta">
          <span class="relay-pill ${online ? "is-online" : "is-offline"}">${online ? `Online · ${fams.size} providers · ${models.length} models` : "Offline · Waiting for your PC"}</span>
          <h2>Private Relay (your PC)</h2>
          <small>${errorText ? esc(errorText) : online
            ? "Auto-starts silently when Windows signs in (Relay Provider + AIMERS PC Host). Every model below is live inside Talk to AIMERS."
            : "Relay auto-starts silently when Windows signs in on your PC. Until it connects, Cloud Gateway models keep answering below."}</small>
        </div>
        <div class="store-toolbar-actions">
          <button type="button" class="store-btn" data-relay-refresh>${icon("rotate-ccw")} Refresh</button>
          <a class="store-btn is-accent" href="#/command/ask">Open Talk to AIMERS ${icon("arrow-right")}</a>
        </div>
      </div>
      <div class="relay-provider-grid">
        ${allCards.map(([id, label, ic, tint]) => {
          const list = byFam.get(id) || [];
          const connected = fams.has(id);
          const cooling = list.filter(m => m.cooling).length;
          const toolsCount = list.filter(m => m.tools).length;
          const maxLv = list.reduce((acc, m) => Math.max(acc, Number(m.level) || 0), 0);
          return `<article class="relay-provider-card ${connected ? "is-online" : "is-offline"}">
            <div class="store-icon is-${tint}">${icon(ic)}</div>
            <div class="relay-provider-info">
              <strong>${esc(label)}</strong>
              <small>${connected ? `${list.length} model${list.length === 1 ? "" : "s"}${maxLv ? ` · up to L${maxLv}` : ""}${toolsCount ? ` · tools` : ""}${cooling ? ` · ${cooling} cooling` : ""}` : "Waiting for PC Relay"}</small>
            </div>
            <span class="store-pill ${connected ? "is-ready" : "is-paused"}">${connected ? "Connected" : "Offline"}</span>
          </article>`;
        }).join("")}
      </div>
      ${models.length ? `<details class="studio-node relay-models-fold">
        <summary>Browse all ${models.length} connected Relay models</summary>
        <input type="search" class="relay-model-search" data-relay-search placeholder="Filter models by name or provider (e.g. gemini, llama, codex)…" aria-label="Filter Relay models">
        <div class="relay-model-list" data-relay-list></div>
      </details>` : ""}`;

    const listEl = relayBox.querySelector("[data-relay-list]");
    const searchEl = relayBox.querySelector("[data-relay-search]");
    const paintModels = (q = "") => {
      if (!listEl) return;
      const needle = q.trim().toLowerCase();
      const filtered = needle
        ? models.filter(m => `${m.family} ${m.model} ${m.alias}`.toLowerCase().includes(needle))
        : models;
      listEl.innerHTML = filtered.length ? filtered.map(m => `
        <div class="relay-model-row">
          <div class="store-main">
            <strong>${esc(m.model)}</strong>
            <small>${esc(m.family)} · L${Number(m.level) || 2}${m.tools ? " · tools" : ""}${m.cooling ? " · cooling" : ""}</small>
          </div>
          <button type="button" class="store-open-btn" data-use-model="relay-model:${esc(m.alias)}">Use in chat</button>
        </div>`).join("") : '<p class="small mut">No models match your filter.</p>';
    };
    paintModels("");
    if (searchEl) searchEl.oninput = () => paintModels(searchEl.value);
  }

  async function loadRelay() {
    try {
      const res = await api("teacher_relay_status", {});
      if (!root.isConnected) return;
      relayState = res || { families: [], relay_models: [], cloud_models: [] };
      renderRelay();
    } catch (err) {
      if (!root.isConnected) return;
      renderRelay(err.message || "Could not read Relay status.");
    }
  }

  relayBox.onclick = async event => {
    const refreshBtn = event.target.closest("[data-relay-refresh]");
    if (refreshBtn) {
      refreshBtn.disabled = true;
      await loadRelay();
      return;
    }
    const useBtn = event.target.closest("[data-use-model]");
    if (useBtn) {
      try { sessionStorage.setItem("aimers_preferred_model", useBtn.dataset.useModel); } catch { /* private mode */ }
      location.hash = "#/command/ask";
    }
  };

  function showEditor(title, fields, submitLabel, save, setup) {
    editor.innerHTML = `<form class="connection-editor">
      <h2>${title}</h2><div class="connection-fields">${fields}</div>
      <p role="alert" data-error></p>
      <div class="flow-strip"><button type="submit" class="flow-action">${submitLabel}</button>
        <button type="button" class="flow-action" data-cancel>Cancel</button></div>
    </form>`;
    const form = editor.querySelector("form");
    setup?.(form);
    form.querySelector("[data-cancel]").onclick = () => {
      editor.replaceChildren();
      registry.querySelector("[data-add]")?.focus();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector("[type=submit]");
      const error = form.querySelector("[data-error]");
      error.textContent = "";
      button.disabled = true;
      try {
        if (await save(form) === false) return;
        editor.replaceChildren();
        await load("Saved.");
      } catch (e) { error.textContent = e.message; }
      finally { button.disabled = false; }
    };
    form.querySelector("input,select")?.focus();
  }

  function connectionForm(connection) {
    const base = connection?.base || "";
    const existingFamily = familyOf(base);
    const options = Object.entries(families).map(([id, [label]]) =>
      `<option value="${id}"${id === (existingFamily || "openrouter") ? " selected" : ""}>${label}</option>`).join("");
    showEditor(connection ? "Edit connection" : "Add a connection", `
      <label>Provider<select name="family" ${connection ? "disabled" : ""}>${options}</select></label>
      <label>Connection name<input name="name" required maxlength="80" value="${esc(connection?.name)}"></label>
      <label data-account>Cloudflare account ID<input name="account" maxlength="32" pattern="[a-fA-F0-9]{32}" value="${esc(base.match(accountPattern)?.[1])}"></label>
      <label>API key${connection ? " (optional when unchanged)" : ""}<input name="secret" type="password" autocomplete="new-password" spellcheck="false" ${connection ? "" : "required"}></label>`,
    "Save connection", async form => {
      const values = new FormData(form);
      const name = String(values.get("name")).trim();
      if (!name) throw Error("Enter a connection name.");
      const secret = String(values.get("secret")).trim();
      if (!connection && !secret) throw Error("Enter a provider API key.");
      const row = {name};
      if (secret) Object.assign(row, {secret, hint:secret.slice(-4)});
      if (connection) {
        need(await S.sb.from("ai_providers").update(row).eq("id", connection.id));
        return;
      }
      const family = values.get("family");
      const endpoint = families[family][1];
      const account = String(values.get("account")).trim().toLowerCase();
      if (family === "cloudflare" && !/^[0-9a-f]{32}$/.test(account)) throw Error("Enter the 32-character Cloudflare account ID.");
      need(await S.sb.from("ai_providers").insert({...row, kind:"openai", level:2, model:"connection", active:true,
        base:family === "cloudflare" ? endpoint + account + "/ai/v1" : endpoint}));
    }, form => {
      const family = form.elements.family, account = form.elements.account;
      const sync = () => {
        account.disabled = Boolean(connection) || family.value !== "cloudflare";
        account.required = !account.disabled;
        account.closest("label").hidden = account.disabled;
      };
      family.onchange = sync;
      sync();
    });
  }

  const quota = [["rpm","Requests per minute",1],["rpd","Requests per day",1],
    ["tpm","Tokens per minute",1],["tpd","Tokens per day",1]];
  const numberFields = (fields, row) => fields.map(([key,label,min,step = 1]) =>
    `<label>${label}<input name="${key}" type="number" min="${min}" step="${step}" required value="${esc(row[key])}"></label>`).join("");
  const check = (name, label, enabled) => `<label class="connection-check"><input name="${name}" type="checkbox" ${enabled ? "checked" : ""}> ${label}</label>`;
  const approvals = row => check("approved","I verified the free plan and quota limits",row.approved) +
    check("student_allowed","I verified that student use is allowed and required permissions are in place",row.student_allowed);
  const fieldsFrom = (form, fields) => Object.fromEntries([
    ...fields.map(([key]) => [key, Number(form.elements[key].value)]),
    ...["approved","student_allowed","structured"].filter(key => form.elements[key]).map(key => [key,form.elements[key].checked]),
  ]);

  function poolForm(pool) {
    const fields = pool.family === "cloudflare" ? [...quota,["units_daily","Neurons per day (up to 10,000)",1]] : quota;
    showEditor("Provider pool limits", numberFields(fields,pool) + approvals(pool), "Save pool", form =>
      api("gateway_pool_save",{family:pool.family,...fieldsFrom(form,fields)}));
  }

  function modelForm(connection, model, context) {
    const family = familyOf(connection.base);
    const prior = data.models.find(m => m.connection_id === connection.id && m.model === model);
    const row = prior || {rpm:5,rpd:50,tpm:10000,tpd:20000,level:2,context_tokens:context || 32768,
      output_tokens:1024,neuron_input:0,neuron_output:0,structured:false};
    const fields = [["level","Capability level (1–4)",1],["context_tokens","Context window tokens",2048],
      ["output_tokens","Maximum output tokens",256],...quota,
      ...(family === "cloudflare" ? [["neuron_input","Neurons per million input tokens",0,.01],
        ["neuron_output","Neurons per million output tokens",0,.01]] : [])];
    showEditor("Model settings", `<label>Exact model ID<input name="model" required ${prior ? "readonly" : ""} value="${esc(model)}"></label>` +
      numberFields(fields,row) + check("structured","Supports structured output",row.structured) + approvals(row),
    "Save model", form => api("gateway_model_save", {connection_id:connection.id, model:form.elements.model.value.trim(),
      neuron_input:0,neuron_output:0,...fieldsFrom(form,fields)}));
  }

  async function discover(connection) {
    const {models = []} = await api("gateway_discover",{connection_id:connection.id});
    if (!root.isConnected) return;
    if (!models.length) { status.textContent = "No eligible models were returned by this connection."; return; }
    showEditor("Choose a model", `<label>Discovered models<select name="model">${models.map((m,i) =>
      `<option value="${i}">${esc(m.model)}</option>`).join("")}</select></label>`, "Configure model",
    form => {
      const model = models[Number(form.elements.model.value)];
      modelForm(connection,model.model,model.context);
      return false;
    });
  }

  async function load(message = "") {
    data = await api("gateway_dashboard");
    if (!root.isConnected) return;
    status.textContent = message;
    registry.innerHTML = `<button class="flow-action" type="button" data-add>Add a connection</button>
      <div class="connection-list">${data.connections.map(c => {
        const family = familyOf(c.base);
        return `<article><h2>${esc(c.name)}</h2><p>${esc(families[family]?.[0] || "Existing connection")} · ${c.active ? "On" : "Off"}</p>
          <div class="flow-strip">${family ? `<button class="flow-action" data-discover="${esc(c.id)}">Discover models</button>
          <button class="flow-action" data-register="${esc(c.id)}">Register model ID</button>
          <button class="flow-action" data-edit="${esc(c.id)}">Edit connection</button>` : ""}
          <button class="flow-action" data-toggle="${esc(c.id)}">${c.active ? "Turn off" : "Turn on"}</button></div></article>`;
      }).join("")}</div>
      <details class="studio-node"><summary>Provider pools</summary><ul class="studio-list">${data.pools.map(p =>
        `<li>${esc(families[p.family]?.[0] || p.family)} · ${p.student_allowed ? "Student approval recorded" : "Student access off"}
        <button class="flow-action" data-pool="${esc(p.family)}">Configure pool</button></li>`).join("")}</ul></details>
      <details class="studio-node"><summary>Registered models</summary><ul class="studio-list">${data.models.map(m =>
        `<li>${esc(m.model)} · ${m.approved ? "Free-use approval recorded" : "Disabled"} · ${m.student_allowed ? "Student approval recorded" : "Student access off"}
        <button class="flow-action" data-model="${esc(m.id)}">Configure model</button></li>`).join("")}</ul></details>`;
  }
  registry.onclick = async event => {
    const button = event.target.closest("button");
    if (!button) return;
    const {edit, discover:lookup, toggle, pool, model, register} = button.dataset;
    const connection = data.connections.find(c => c.id === (edit || lookup || toggle || register));
    button.disabled = true;
    try {
      if (button.hasAttribute("data-add")) connectionForm();
      else if (edit) connectionForm(connection);
      else if (lookup) await discover(connection);
      else if (register) modelForm(connection,"",null);
      else if (toggle) {
        need(await S.sb.from("ai_providers").update({active:!connection.active}).eq("id",connection.id));
        await load("Connection updated.");
      } else if (pool) poolForm(data.pools.find(p => p.family === pool));
      else if (model) {
        const entry = data.models.find(m => m.id === model);
        const owner = data.connections.find(c => c.id === entry.connection_id);
        if (!owner) throw Error("The connection for this model is unavailable.");
        modelForm(owner,entry.model,entry.context_tokens);
      }
    } catch (err) { status.textContent = err.message; }
    finally { button.disabled = false; }
  };
  loadRelay();
  try { await load(); }
  catch { status.textContent = "Cloud connections could not load. Refresh to try again."; }
}
