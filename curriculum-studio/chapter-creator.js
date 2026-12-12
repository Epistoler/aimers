(() => {
  const stageLabel = {plan:"Planning chapter sections",draft:"Writing lesson",review:"Checking lesson",save:"Saving drafts",done:"Drafts ready"};
  const wait = (message, field) => {
    if (field) field.focus();
    throw Error(message);
  };
  async function mount({S, view, need, esc, chapterId}) {
    const routeAtMount = location.hash;
    const [chapter, subjects] = await Promise.all([
      S.sb.from("chapters").select("id,subject_id,title,number").eq("id",chapterId).single(),
      S.sb.from("subjects").select("id,name")
    ]).then(results => results.map(need));
    if (location.hash !== routeAtMount) return () => {};
    const subject = subjects.find(row => row.id === chapter.subject_id);
    const params = {chapter_id:chapterId};
    const page = view(`<section class="cc-workspace">
      <p class="small"><a href="#/lessons/subject/${esc(chapter.subject_id)}">← ${esc(subject?.name || "Chapters")}</a></p>
      <header class="cc-heading"><div><h1>${esc(chapter.title)}</h1><p>Chapter creation</p></div>
        <a class="btn" href="#/lessons/${esc(chapterId)}/parts">Manage lesson parts</a></header>
      <div class="cc-grid">
        <form class="card cc-form">
          <h2>New chapter draft</h2>
          <label for="cc-model">Model</label><div class="cc-inline"><select id="cc-model"><option value="auto">Auto</option></select>
            <button type="button" id="cc-refresh">Refresh</button></div>
          <p id="cc-model-help" class="mut small">Checking Crew Control’s model catalogue…</p>
          <label for="cc-source">Textbook source</label><select id="cc-source"></select><div id="cc-source-fields"></div>
          <label for="cc-instructions">Chapter instructions <span class="mut">(optional)</span></label>
          <textarea id="cc-instructions" rows="5" maxlength="4000" placeholder="For example, use worked examples, emphasize common mistakes, and add a simulation where it fits."></textarea>
          <p class="mut small">Lessons are planned, written and checked in small batches, then saved as drafts.</p>
          <button type="submit" id="cc-create" class="pri" disabled>Create chapter</button>
          <p role="status" id="cc-message"></p>
        </form>
        <section class="card cc-progress"><h2>Chapter runs</h2><div id="cc-runs" aria-live="polite">Loading…</div></section>
      </div></section>`);
    const get = selector => page.querySelector(selector);
    const create = get("#cc-create");
    const model = get("#cc-model");
    const source = get("#cc-source");
    const message = get("#cc-message");
    const fields = get("#cc-source-fields");
    const form = get("form");
    const runs = get("#cc-runs");
    let info, ready = false, busy = false, closed = false, polling = false, lastRunMarkup = "";
    let selected = "";
    let sourceInput = {};
    async function call(action, body = {}) {
      const response = await S.sb.functions.invoke("curriculum-studio",{body:{...params,...body,action}});
      if (!response.error) return response.data;
      const detail = await response.error.context?.json?.().catch(() => null);
      throw Error(detail?.error || response.error.message);
    }
    function updateButtons() {
      create.disabled = busy || !ready || !info;
      get("#cc-refresh").disabled = busy;
    }
    async function models() {
      const previous = model.value;
      ready = false;
      updateButtons();
      const result = await call("chapter_models");
      if (closed || !page.isConnected) return;
      model.innerHTML = '<option value="auto">Auto · match capability to each batch</option>' + result.models.map(entry =>
        `<option value="${esc(entry.id)}">${esc(entry.id)} · Level ${entry.level}</option>`).join("");
      if ([...model.options].some(option => option.value === previous)) model.value = previous;
      ready = result.models.length > 0;
      get("#cc-model-help").textContent = ready ? "A selected model stays fixed until you change it on resume." :
        result.detail || "No approved models are available from the shared Crew Control gateway.";
      updateButtons();
    }
    function paintSource() {
      const doc = info.sources.find(item => item.document_id === source.value);
      fields.innerHTML = source.value === "text" ? '<label for="cc-text">Chapter text</label><textarea id="cc-text" rows="6" maxlength="180000" required></textarea>' :
        doc?.relation_type === "embedded_unit" ? '<div class="cc-inline"><label>First PDF page<input id="cc-from" type="number" min="1" required></label><label>Last PDF page<input id="cc-to" type="number" min="1" required></label></div>' : "";
      for (const [key,selector] of [["text","#cc-text"],["from","#cc-from"],["to","#cc-to"]]) {
        const input = get(selector);
        if (input) {
          input.value = sourceInput[key] || "";
          input.oninput = () => { sourceInput[key] = input.value; };
        }
      }
    }
    function paintRuns() {
      const html = info.runs.map(run => {
        const done = run.stage === "done";
        const leased = run.lease_until && Date.parse(run.lease_until) > Date.now();
        const scheduled = !run.paused && !done && !leased && Date.parse(run.next_at) > Date.now();
        const state = run.paused ? "Paused" : scheduled ? "Retry scheduled" : stageLabel[run.stage];
        const expanded = run.id === selected;
        return `<article class="cc-run"><div class="cc-inline"><strong>${esc(state)}</strong>
          <small>${esc(new Date(run.created_at).toLocaleString())}</small></div>
          <p>${run.plan.length ? run.node_cursor + " / " + run.plan.length + " lessons checked" : run.source_cursor + " source sections planned"} · ${esc(run.model === "auto" ? "Auto" : run.model)}</p>
          ${run.plan.length ? `<progress max="${run.plan.length}" value="${run.node_cursor}" aria-label="Lessons checked"></progress>` : ""}
          ${run.last_model ? `<p class="mut small">Last batch · ${esc(run.last_model)} · Level ${run.last_level}</p>` : ""}
          ${run.error ? `<p class="err">${esc(run.error)}</p>` : ""}
          ${run.plan.length ? `<button type="button" data-run="outline" data-id="${esc(run.id)}" aria-expanded="${expanded}">${expanded ? "Hide outline" : "View outline"}</button>` : ""}
          ${done ? `<a class="btn" href="#/lessons/${esc(chapterId)}/parts">Open drafts</a>` : run.paused ?
            `<button type="button" data-run="resume" data-id="${esc(run.id)}" ${leased ? "disabled" : ""}>Resume with selected model</button>` :
            `<button type="button" data-run="pause" data-id="${esc(run.id)}">Pause</button>`}
          ${expanded ? `<ol class="cc-outline">${run.plan.map((node, index) =>
            `<li><strong>${esc(node.title)}</strong>${index < run.node_cursor ? '<small> Checked</small>' : ""}<br><span>${esc(node.objective)}</span></li>`).join("")}</ol>` : ""}</article>`;
      }).join("") || '<p class="mut">Chapter runs and their progress will appear here.</p>';
      if (html !== lastRunMarkup) { runs.innerHTML = html; lastRunMarkup = html; }
    }
    async function status() {
      if (polling || closed || !page.isConnected) return;
      polling = true;
      try {
        const result = await call("chapter_status");
        if (closed || !page.isConnected) return;
        const initial = !info;
        info = result;
        if (initial) {
          source.innerHTML = (info.saved_source ? '<option value="saved">Saved chapter text</option>' : "") +
            info.sources.map(item => `<option value="${esc(item.document_id)}">${esc(item.academic_documents?.title || "Linked textbook PDF")}${item.relation_type === "embedded_unit" ? " · Page range required" : ""}</option>`).join("") +
            '<option value="text">Paste chapter text</option>';
          paintSource();
        }
        paintRuns();
        updateButtons();
      } finally {
        polling = false;
      }
    }
    const report = error => { if (page.isConnected) message.textContent = error.message; };
    source.onchange = () => { sourceInput = {}; paintSource(); };
    get("#cc-refresh").onclick = () => {
      message.textContent = "";
      Promise.all([models(),status()]).catch(report);
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy || !ready) return;
      busy = true;
      updateButtons();
      message.textContent = "Preparing textbook source…";
      try {
        const body = {model:model.value,instructions:get("#cc-instructions").value};
        if (source.value === "text") {
          body.text = sourceInput.text?.trim();
          if (!body.text || body.text.length < 100) wait("Paste at least 100 characters of chapter text.",get("#cc-text"));
        } else if (source.value !== "saved") {
          body.document_id = source.value;
          if (get("#cc-from")) {
            body.from = Number(sourceInput.from);
            body.to = Number(sourceInput.to);
            if (!body.from || body.to < body.from) wait("Enter the exact first and last PDF pages for this unit.",get("#cc-from"));
          }
        }
        const result = await call("chapter_create",body);
        selected = result.id;
        await status();
        message.textContent = "Run saved. You can leave this page while batches work in the background.";
      } catch (error) { report(error); }
      finally { busy = false; updateButtons(); }
    };
    runs.onclick = async event => {
      const button = event.target.closest("[data-run]");
      if (!button) return;
      const {run:command,id} = button.dataset;
      if (command === "outline") {
        selected = selected === id ? "" : id;
        paintRuns();
        [...runs.querySelectorAll("[data-run=outline]")].find(item => item.dataset.id === id)?.focus();
        return;
      }
      button.disabled = true;
      try {
        await call("chapter_run_control",{command,id,model:model.value});
        await status();
      } catch (error) { report(error); }
      finally { button.disabled = false; }
    };
    Promise.all([models(),status()]).catch(report);
    const timer = setInterval(() => {
      if (closed || !page.isConnected) clearInterval(timer);
      else status().catch(report);
    },5000);
    return () => { closed = true; clearInterval(timer); };
  }
  window.AimersChapterCreator = {mount};
})();
