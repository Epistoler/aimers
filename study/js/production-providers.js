const labels = { cloudflare: "Cloudflare", openrouter: "OpenRouter" };
const supported = name => Object.hasOwn(labels, name);

export function providerChoiceNames(choices) {
  const selected = [...new Set(Object.values(choices).flat())];
  return selected.filter(supported).map(name => labels[name]).join(" and ") || "the selected providers";
}

export function providerChoiceMarkup(available, choices = {}, locked = false) {
  const families = [...new Set(available.filter(supported))];
  if (!families.length) return "";
  const chosen = Object.values(choices).some(list => list.length);
  const stages = [["draft", "Draft provider"], ["review", "Review provider"]];
  return `<details class="ai-provider-choice" data-provider-choices ${chosen ? "open" : ""}>
    <summary>${chosen ? "Provider selection" : "Providers · Automatic"}</summary>
    <p class="small mut">Leave a group empty for automatic selection. Review always uses a different model from the draft.</p>
    ${stages.map(([stage, label]) => `<fieldset ${locked ? "disabled" : ""}><legend>${label}</legend>
      ${families.map(family => `<label class="connection-check"><input type="checkbox" data-stage="${stage}" value="${family}" ${choices[stage]?.includes(family) ? "checked" : ""}> ${labels[family]}</label>`).join("")}
    </fieldset>`).join("")}
  </details>`;
}
