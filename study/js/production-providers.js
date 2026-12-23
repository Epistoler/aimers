const labels = {
  cloudflare: "Cloudflare", openrouter: "OpenRouter", groq: "Groq", gemini: "Gemini",
  codex: "Codex", antigravity: "Antigravity", copilot: "GitHub Copilot", kiro: "Kiro",
};
const supported = name => Object.hasOwn(labels, name);

export function providerChoiceNames(choices) {
  const selected = [...new Set(Object.values(choices).flat())];
  return selected.filter(supported).map(name => labels[name]).join(" and ") || "the selected providers";
}

export function providerChoiceMarkup(available, choices = {}, locked = false, planners = []) {
  const families = [...new Set(available.filter(supported))];
  const privateFamilies = [...new Set(planners.filter(supported))];
  if (!families.length && !privateFamilies.length) return "";
  const chosen = Object.values(choices).some(list => list.length);
  const stages = [
    ["plan", "Private planner", privateFamilies],
    ["draft", "Draft provider", families],
    ["review", "Review provider", families],
  ].filter(([, , options]) => options.length);
  return `<details class="ai-provider-choice" data-provider-choices ${chosen ? "open" : ""}>
    <summary>${chosen ? "Provider selection" : "Providers · Automatic"}</summary>
    <p class="small mut">Choose a private planner to outline the chapter through your PC. Draft and review use Automatic when left empty.</p>
    ${stages.map(([stage, label, options]) => `<fieldset ${locked ? "disabled" : ""}><legend>${label}</legend>
      ${options.map(family => `<label class="connection-check"><input type="checkbox" data-stage="${stage}" value="${family}" ${choices[stage]?.includes(family) ? "checked" : ""}> ${labels[family]}</label>`).join("")}
    </fieldset>`).join("")}
  </details>`;
}
