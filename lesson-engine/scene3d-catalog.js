/* AIMERS 3D Scene-Action Catalogue & AI Authoring Contract (aimers-3d-v2).
 * Composes interactive scene lessons across Chemistry, Maths, History, Geography, and more
 * using the 5 reusable scene actions: tap, move, compare, reveal, sequence.
 */
(function (root) {
  "use strict";

  const S = () => root.AimersScene3D;

  const templates = Object.freeze({
    equation_stage: {
      kind: "equation_stage",
      reactants: ["H2", "O2"],
      products: ["H2O"],
      initial: [1, 1, 1],
      solution: [2, 1, 2],
      maxCoefficient: 6,
      showSubscriptTrap: true,
      tapElement: "O",
      camera: { pos: [0, 0.9, 8.6], target: [0, 0.05, 0], fov: 40, revealFrom: [0, 1.9, 11.4] },
      particles: { count: 42, spread: 14 },
    },
    function_stage: {
      kind: "function_stage",
      expression: { kind: "quadratic", a: 1, b: 0, c: -4 },
      xRange: [-4, 4],
      yRange: [-5.5, 5.5],
      stageDepth: 0.72,
      showRoots: true,
      showVertex: true,
      draggable: true,
      camera: { pos: [0.35, 2.25, 9.2], target: [0, 0.05, 0], fov: 40, revealFrom: [1.8, 3.4, 12.2] },
      particles: { count: 34, spread: 14 },
    },
    timeline_stage: {
      kind: "timeline_stage",
      events: [
        { year: "1919", label: "Rowlatt Satyagraha" },
        { year: "1920", label: "Non-Cooperation" },
        { year: "1930", label: "Dandi Salt March" },
        { year: "1942", label: "Quit India" },
      ],
      route: {
        label: "Salt March · 240 miles",
        stops: [
          { label: "Sabarmati", x: -2.4, y: 1.15 },
          { label: "Nadiad", x: -1.45, y: 0.72 },
          { label: "Anand", x: -0.55, y: 0.56 },
          { label: "Bharuch", x: 0.55, y: 0.42 },
          { label: "Surat", x: 1.48, y: 0.36 },
          { label: "Dandi", x: 2.38, y: 0.25 },
        ],
      },
      sources: [
        { id: "src_a", title: "Source A · Why salt?", citation: "Adapted summary · NCERT Class 10, Nationalism in India", text: "Salt was an essential daily food used by rich and poor alike, yet the colonial government held a monopoly on making it and taxed it." },
        { id: "src_b", title: "Source B · Peaceful defiance", citation: "Adapted summary · NCERT Class 10, Nationalism in India", text: "In March 1930, volunteers marched 240 miles to Dandi and made salt by boiling seawater — a visible, non-violent act of civil disobedience." },
      ],
      camera: { pos: [0, 1.15, 8.8], target: [0, 0.05, 0], fov: 40 },
      particles: { count: 28, spread: 13 },
    },
    watershed_stage: {
      kind: "watershed_stage",
      initialRainfall: 65,
      thresholdRainfall: 60,
      compareMode: true,
      leftLandscape: { label: "Bare slope", vegetation: "barren", soil: "loam", slope: "moderate" },
      rightLandscape: { label: "Vegetated slope", vegetation: "dense", soil: "loam", slope: "moderate" },
      modelNote: "Simplified classroom model: mm/hr runoff values are illustrative comparisons of infiltration vs surface flow, not field measurements.",
      camera: { pos: [0.3, 2.0, 9.6], target: [0, -0.08, 0], fov: 40 },
      particles: { count: 22, spread: 12 },
    },
    object_stage: {
      kind: "object_stage",
      variables: { stage: 0 },
      objects: [
        { type: "sphere", pos: [-1.3, 0.1, 0], scale: 0.52, role: "neutral", label: "Cause" },
        { type: "octahedron", pos: [1.3, 0.1, 0], scale: 0.55, role: "accent", label: "Effect" },
      ],
      camera: { pos: [0, 1.2, 7.6], target: [0, 0.05, 0], fov: 40 },
      particles: { count: 30, spread: 12 },
    },
    story_stage: {
      kind: "story_stage",
      mapAttribution: "Coastline & rivers: Natural Earth 1:10m (public domain)",
      beats: [
        {
          id: "intro",
          layer: "illustrated",
          illustration: "salt_everyday",
          badge: "Illustrated reconstruction",
          caption: "Open with why the idea mattered in everyday life.",
          durationMs: 2200,
        },
        {
          id: "map_overview",
          layer: "map",
          mapId: "gujarat-salt-march",
          mapLayers: ["coast", "rivers", "route", "places", "labels"],
          camera: { mode: "focus" },
          routeProgress: [0, 1],
          badge: "Map · Natural Earth 1:10m",
          caption: "Follow the figures along the documented route.",
          durationMs: 2400,
        },
      ],
      placeNotes: {
        sabarmati: { title: "Sabarmati Ashram", text: "Starting point on 12 March 1930.", citation: "Adapted summary · NCERT Class 10, Ch. 2" },
      },
    },
  });

  const storyPrimitives = Object.freeze([
    "place_figures (poses: walker, leader_walk, march_group, dandi_bend, family_salt, tax_barrier, farmer_bare, farmer_green)",
    "move_along_route (routeProgress: [from, to] across real Natural Earth map coordinates)",
    "reveal_map_layers (mapLayers: coast, rivers, basin, route, places, labels)",
    "timed_caption (caption + badge distinguishing Illustrated reconstruction / Real Map / Simplified model)",
    "cross_section_replay (soil profile showing soak-in vs surface runoff under same rain after changing vegetation)",
    "map_pin_explore (placeNotes: tappable pins with place story and separate source citation)",
  ]);

  function waterVsPeroxideCompare() {
    return {
      id: "water-vs-peroxide-compare",
      title: "Water vs peroxide",
      summary: "Changing a subscript adds an extra oxygen atom inside the same molecule — turning water (H₂O) into peroxide (H₂O₂).",
      accent: "teal",
      scene: {
        kind: "object_stage",
        preset: "side_by_side_compare",
        compare: { formulas: ["H2O", "H2O2"] },
        variables: { mode: 1, count: 1 },
        objects: [{ type: "sphere", pos: [0, 0, 0], scale: 0.1, role: "muted", opacity: 0.05 }],
        camera: { pos: [0, 0.85, 8.2], target: [0, 0.05, 0], fov: 40 },
        particles: { count: 24, spread: 12 },
      },
      controls: [],
      checks: [],
    };
  }

  function parabolaTouchCompare() {
    return {
      id: "parabola-roots-guide",
      title: "Watch the roots meet",
      summary: "Drag the curve gently toward c = 0. When the vertex touches y = 0, both roots merge into one.",
      accent: "amber",
      scene: {
        kind: "function_stage",
        expression: { kind: "quadratic", a: 1, b: 0, c: -4 },
        xRange: [-4, 4],
        yRange: [-5.5, 5.5],
        stageDepth: 0.72,
        showRoots: true,
        showVertex: true,
        draggable: true,
        camera: { pos: [0.3, 2.2, 9.0], target: [0, 0.05, 0], fov: 40 },
        particles: { count: 24, spread: 12 },
      },
      controls: [
        { id: "mini_c", kind: "toggle", param: "c", label: "Try", options: [{ label: "c = −4", value: -4 }, { label: "c = 0", value: 0 }, { label: "c = +2", value: 2 }] },
      ],
      checks: [],
    };
  }

  function prompt(context) {
    const schema = {
      format: S().FORMAT,
      version: S().VERSION,
      engine: "phaser-world3d",
      theme: "abstract-motion-v1",
      id: "lowercase-slug-id",
      subject: "science | mathematics | history | geography | english",
      chapterTitle: "Chapter title",
      title: "Lesson title",
      concept: "Concept name",
      accent: "teal | amber | sky | violet | sage (subject default unless styleReason explains a teaching reason)",
      status: "draft",
      sourceRef: "Approved NCERT textbook source reference",
      sourceAnchor: "Grounded excerpt note from the approved chapter",
      nodes: [
        {
          id: "step-id",
          phase: "Engage | Explore | Explain | Elaborate | Evaluate",
          action: "tap | move | compare | reveal | sequence",
          tool: "history.map_figures | history.illustrated_event | history.route_reveal_3d | geography.map_layers | geography.river_trace | geography.terrain_cutaway | geography.runoff_compare | science.molecule_group | maths.function_plot",
          motionPreset: "hero_settle | map_focus | reveal_3d | still",
          soundEffect: "optional allowlisted cue: tap | select | toggle | correct | wrong | combo | xp | step_clear | fanfare | whoosh | footstep | water_splash | chem_pop | paper_flip",
          title: "One short idea",
          body: "One concise sentence guiding what to do right on the scene.",
          scene: { kind: "story_stage | timeline_stage | watershed_stage | equation_stage | function_stage | object_stage", "...copy fields from SCENE TEMPLATES below...": true },
          controls: [{ id: "ctrl_id", kind: "toggle", param: "vegetation", label: "Cover", options: [{ label: "Bare", value: "barren" }, { label: "Dense", value: "dense" }] }],
          checks: [{ id: "chk_id", type: "sequence_order | drag_target | reason | evidence_reason | tap_all | tap_target | map_tap | equation_balance", prompt: "Short task", feedback: "Clear feedback", required: true }],
        },
      ],
    };
    const registeredTools = globalThis.AimersToolRegistry?.describeToolsForPrompt?.() || storyPrimitives;
    return [
      "You are the AIMERS Class 10 3D Lesson Designer.",
      "Return ONLY ONE strict JSON object matching format 'aimers-3d-v2', engine 'phaser-world3d', theme 'abstract-motion-v1'. No HTML, scripts, CSS, URLs, custom hex colors, glow strengths, or markdown fences.",
      "Do NOT change theme colors, lighting, glow, or motion presets unless the lesson explicitly supplies a teaching styleReason.",
      "SOUND EFFECTS: You may attach optional 'soundEffect' cues on nodes, story beats, checks, or mini-activities using ONLY these allowlisted IDs (never URLs or audio code): " + (S().ALLOWED_SFX || ["tap","select","toggle","correct","wrong","combo","xp","step_clear","fanfare","whoosh","footstep","water_splash","chem_pop","paper_flip"]).join(", ") + ". Match cues purposefully (e.g. 'chem_pop' for molecules, 'water_splash' for runoff/rain, 'footstep' for marching, 'paper_flip' for source cards, 'step_clear' for reveals, 'fanfare' for celebration).",
      "REGISTERED TOOLS (compose validated scene data only from these):\n" + JSON.stringify(registeredTools, null, 2),
      "IMPORTANT: 'id' fields MUST be lowercase matching ^[a-z][a-z0-9_-]{0,48}$. Every node's 'scene' MUST be a full JSON object copied from SCENE TEMPLATES (with 'kind' and its required properties), NEVER a bare string. Every item in 'checks' MUST be a full JSON object (never a string).",
      "For 'evidence_reason' checks: include evidenceOptions:[{id,label}] (2-4 lowercase ids), requiredEvidenceIds:[...], conceptGroups:[[...lowercase cue words...]], prompt, feedback, required:true.",
      "For 'sequence_order' checks: scene.events has 3-6 chronologically ordered {year,label} items, and check includes id, type:'sequence_order', prompt, feedback, hint, required:true.",
      "For 'drag_target' checks on watershed_stage: param:'vegetation_diff' (or 'rainfall'), value:5 (or 60), tolerance:1, op:'gte', prompt, feedback, required:true.",
      "For 'reason' checks: include conceptGroups:[[...lowercase cue words...]], minGroups:1, prompt, feedback, hint, required:true.",
      "Design scene-first interactive exhibits where the student acts directly on the 3D scene — NOT stacked answer cards or opening multiple-choice forms.",
      "Use story_stage to teach BEFORE checking: open with a self-paced multi-beat visual walkthrough mixing 2D illustrated silhouettes, real bundled maps ('gujarat-salt-march' or 'narmada-watershed'), diagrams/cross-sections, and selective 3D stages — then offer ONE meaningful action inside the scene.",
      "STORY PRIMITIVES:\n- " + storyPrimitives.join("\n- "),
      "Always label illustrated reconstructions, real maps (Natural Earth 1:10m public domain), and simplified models separately. Cite maps and historical/textbook evidence separately.",
      "Examples: Chemistry uses equation_stage (tap oxygen atoms, add whole molecules, compare H2O vs H2O2 side by side). Maths uses function_stage (drag parabola upward, tap contact point). History uses timeline_stage (route + timeline rail + optional sources + evidence_reason check). Geography uses watershed_stage (compareMode with leftLandscape/rightLandscape under the same rainfall, modelNote explaining the simplified model, and a transfer node).",
      "Always include sourceRef explaining the approved chapter source and keep status='draft'. Avoid stacked answer cards and avoid mandatory opening multiple-choice predictions. Check observable actions deterministically; accept students' own words for reasoning with 'reason' or 'evidence_reason' (conceptGroups).",
      "SCHEMA:\n" + JSON.stringify(schema, null, 2),
      "SCENE TEMPLATES:\n" + JSON.stringify(templates, null, 2),
      "CONTEXT:\n" + String(context || ""),
    ].join("\n\n");
  }

  root.AimersScene3DCatalog = Object.freeze({
    templates,
    storyPrimitives,
    prompt,
    miniActivities: Object.freeze({
      "water-vs-peroxide-compare": waterVsPeroxideCompare,
      "parabola-roots-guide": parabolaTouchCompare,
    }),
  });
})(typeof globalThis !== "undefined" ? globalThis : window);
