/* AIMERS Authoring Studio — powered solely by Sprout Studio v2.
 * Embeds Sprout Studio directly inside Teacher AIMERS for visual authoring,
 * style/aspect/backdrop selection, mascots, and SHA-256-safe draft saving.
 * Legacy Engine v1 drafts are auto-converted into Sprout Studio on open.
 */
(function (root) {
  "use strict";

  async function mount({ S, view, need, toast, esc, go, confirmBox, addConcepts, chapterId, partId }) {
    const E = root.AimersSproutEngine;
    if (!E) throw Error("Sprout Studio engine failed to load.");
    if (S.me?.role !== "teacher" || S.studentMode) throw Error("Teacher access required.");

    view('<p class="mut">Loading Sprout Studio…</p>');
    const chapters = need(await S.sb.from("chapters").select("id,subject_id,title,number").order("number"));
    const subjects = need(await S.sb.from("subjects").select("id,name").order("position"));

    let existing = null;
    let initialProject = null;
    let selected = chapterId || chapters[0]?.id || "";
    let legacyConverted = false;

    if (partId) {
      existing = need(await S.sb.from("parts").select("id,chapter_id,title,html,status,concepts").eq("id", partId).single());
      selected = existing.chapter_id;
      const hadLegacy = !E.isSproutLessonHtml(existing.html);
      initialProject = E.extract(existing.html);
      if (hadLegacy && initialProject) legacyConverted = true;
      if (!initialProject) {
        initialProject = E.normalizeProject({
          id: "part-" + existing.id.slice(0, 12),
          name: existing.title || "Sprout Lesson",
          concept: existing.concepts?.[0] || "",
          plan: "pro",
          scenes: [{ id: "scene-1", title: existing.title || "Scene 1", say: "", emotion: "teach", bg: "default", duration: 6, actors: [], links: [] }],
        });
      }
    }

    const defaultTitle = initialProject?.name || "New Sprout Lesson";
    const defaultConcept = initialProject?.concept || existing?.concepts?.[0] || "";
    const chapterOpts = subjects.map((s) =>
      '<optgroup label="' + esc(s.name) + '">' +
      chapters.filter((c) => c.subject_id === s.id).map((c) =>
        '<option value="' + esc(c.id) + '" ' + (c.id === selected ? "selected" : "") + '>' + esc(c.title) + "</option>"
      ).join("") +
      "</optgroup>"
    ).join("");

    const studioUrl = new URL("./lesson-engine/studio.html?embedded=1", location.href).href;
    const page = view(
      '<p class="small"><a href="#/lessons' + (selected ? "/" + esc(selected) + "/parts" : "") + '">← Back to chapter</a></p>' +
      '<div class="row" style="align-items:center;gap:12px;flex-wrap:wrap">' +
        '<h1 style="margin:0">Sprout Studio</h1>' +
        '<span class="pill">Sole AIMERS engine · v' + E.VERSION + "</span>" +
        (legacyConverted ? '<span class="pill w">Auto-converted from legacy v1</span>' : "") +
      "</div>" +
      '<div class="card" style="margin:10px 0"><div class="row" style="align-items:end;flex-wrap:wrap;gap:10px">' +
        '<div class="grow" style="min-width:190px"><label>Chapter<select id="ss-chapter">' + chapterOpts + "</select></label></div>" +
        '<div class="grow" style="min-width:210px"><label>Lesson title<input id="ss-title" value="' + esc(defaultTitle) + '"></label></div>' +
        '<div class="grow" style="min-width:180px"><label>Concept<input id="ss-concept" value="' + esc(defaultConcept) + '" placeholder="e.g. Newton\'s Second Law"></label></div>' +
        '<button id="ss-save" class="pri">' + (existing?.status === "draft" ? "Update draft" : "Save as draft") + "</button>" +
        '<button id="ss-html">Export HTML</button>' +
        '<a class="btn" href="' + esc(new URL("./lesson-engine/studio.html", location.href).href) + '" target="_blank" rel="noopener">Full window ↗</a>' +
      "</div>" +
      '<p id="ss-status" role="status" class="mut small" style="margin:6px 0 0">Changes save as unpublished drafts. Nothing is automatically published to students.</p></div>' +
      '<iframe id="ss-frame" title="Sprout Studio" src="' + esc(studioUrl) + '" style="width:100%;height:max(640px,calc(100dvh - 220px));border:1px solid var(--line);border-radius:14px;background:#0a0e14"></iframe>'
    );

    const $ = (id) => page.querySelector("#" + id);
    const frame = $("ss-frame");
    const status = (msg, bad = false) => {
      const el = $("ss-status");
      if (!el) return;
      el.textContent = msg;
      el.className = bad ? "err small" : "mut small";
    };

    let busy = false;
    let pendingAction = null;

    function requestProject() {
      return new Promise((resolve, reject) => {
        const reqId = "req-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
        const timer = setTimeout(() => {
          pendingAction = null;
          reject(new Error("Sprout Studio did not respond. Wait a moment and try again."));
        }, 6000);
        pendingAction = { reqId, resolve, reject, timer };
        frame.contentWindow?.postMessage({ type: "sprout:get", reqId }, "*");
      });
    }

    function sendInitial() {
      if (!initialProject) return;
      frame.contentWindow?.postMessage({ type: "sprout:load", project: initialProject }, "*");
    }

    function download(name, content, type) {
      const url = URL.createObjectURL(new Blob([content], { type }));
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async function persistProject(rawProject) {
      const title = $("ss-title").value.trim() || rawProject.name || "Sprout Lesson";
      const concept = $("ss-concept").value.trim() || rawProject.concept || title;
      const merged = E.normalizeProject({ ...rawProject, name: title, concept, plan: "pro" });
      const errs = E.validate(merged);
      if (errs.length) throw Error(errs.join(" · "));
      if (!selected) throw Error("Choose a chapter.");

      const update = existing?.status === "draft" && existing.chapter_id === selected;
      if (!(await confirmBox(update ? "Update this unpublished Sprout Studio draft?" : "Save a new unpublished Sprout Studio draft?", "Save draft"))) return;

      await addConcepts(S.sb, selected, [concept]);
      const compiledHtml = E.compile(merged);
      const row = {
        title: merged.name,
        html: compiledHtml,
        slide_texts: E.slideTexts(merged),
        n_slides: merged.scenes.length,
        concepts: [concept],
        checks: {
          ok: true,
          generated: false,
          engine: E.ENGINE_ID,
          engine_version: E.VERSION,
          schema: E.SCHEMA,
          style: merged.style,
          review: "teacher_required",
          stats: { slides: merged.scenes.length },
        },
        updated_at: new Date().toISOString(),
        status: "draft",
      };

      if (update) {
        const old = need(await S.sb.from("parts").select("html,status").eq("id", existing.id).single());
        if (old.status !== "draft") throw Error("This lesson is no longer a draft. Save a separate version.");
        if (old.html !== row.html) need(await S.sb.from("part_versions").insert({ part_id: existing.id, html: old.html }));
        const saved = need(await S.sb.from("parts").update(row).eq("id", existing.id).eq("status", "draft").select("id").maybeSingle());
        if (!saved) throw Error("Draft changed. Reload before saving.");
      } else {
        const siblings = need(await S.sb.from("parts").select("position").eq("chapter_id", selected));
        need(await S.sb.from("parts").insert({
          ...row,
          chapter_id: selected,
          code: "SP-" + crypto.randomUUID().slice(0, 8),
          position: Math.max(0, ...siblings.map((p) => p.position || 0)) + 1,
        }));
      }
      toast("Sprout Studio draft saved.");
      go("/lessons/" + selected + "/parts");
    }

    const onMessage = async (e) => {
      if (!page.isConnected) {
        removeEventListener("message", onMessage);
        return;
      }
      if (e.source !== frame.contentWindow || !e.data || typeof e.data.type !== "string") return;
      if (e.data.type === "sprout:ready") {
        sendInitial();
        status(legacyConverted ? "Legacy v1 lesson converted into Sprout Studio. Review and save as a new draft." : "Sprout Studio ready. Pick any style, aspect ratio, backdrop, mascot, and scenes.");
      } else if (e.data.type === "sprout:project" && pendingAction && e.data.reqId === pendingAction.reqId) {
        const p = pendingAction;
        clearTimeout(p.timer);
        pendingAction = null;
        p.resolve(e.data.project);
      } else if (e.data.type === "sprout:save" && e.data.project && !busy) {
        busy = true;
        try {
          await persistProject(e.data.project);
        } catch (err) {
          status(err.message, true);
          toast(err.message, "bad");
        } finally {
          busy = false;
        }
      }
    };

    addEventListener("message", onMessage);
    $("ss-chapter").onchange = (e) => { selected = e.target.value; };
    $("ss-save").onclick = async () => {
      if (busy) return;
      busy = true;
      $("ss-save").disabled = true;
      try {
        const project = await requestProject();
        await persistProject(project);
      } catch (err) {
        status(err.message, true);
        toast(err.message, "bad");
      } finally {
        busy = false;
        if ($("ss-save")) $("ss-save").disabled = false;
      }
    };
    $("ss-html").onclick = async () => {
      try {
        const project = await requestProject();
        const title = $("ss-title").value.trim() || project.name || "sprout-lesson";
        const html = E.compile({ ...project, name: title, concept: $("ss-concept").value.trim() || project.concept, plan: "pro" });
        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sprout-lesson";
        download(slug + ".html", html, "text/html");
        status("Exported standalone Sprout Studio HTML.");
      } catch (err) {
        status(err.message, true);
      }
    };

    return () => {
      removeEventListener("message", onMessage);
      if (pendingAction) {
        clearTimeout(pendingAction.timer);
        pendingAction = null;
      }
    };
  }

  root.AimersAuthoringStudio = Object.freeze({ mount, engine: "sprout-studio" });
})(typeof globalThis !== "undefined" ? globalThis : window);
