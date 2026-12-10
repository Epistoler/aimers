# AIMERS Lesson Engine v1

**Development branch only.** Build and test the educational instrument before bulk curriculum generation.

## Architecture
- `engine.js`: central declarative renderer, validation and educational logic. It compiles portable, self-contained HTML with an escaped embedded JSON lesson. The existing AIMERS student player reads this JSON and re-renders with the current central engine, retaining compatibility with legacy uploaded HTML.
- `catalog.js`: tool descriptions, templates, a blank 5E lesson, and a five-slide magnesium/conservation-of-mass reference lesson based on the uploaded example.
- `authoring.js`: teacher studio. Edit slide order, phase, title and body; compose or edit components using JSON properties; preview a slide or full lesson; import/export JSON and HTML; copy the AI tool contract, or request one lesson from an approved free-only provider. Save as an unpublished draft or update an existing unpublished engine draft. Published content is not overwritten.
- `tests.cjs`: dependency-free regression checks. Run `node lesson-engine/tests.cjs` from the repository root.
- `demo.html`: standalone browser preview independent of Supabase. Serve the repository root over local HTTP and open /lesson-engine/demo.html. Use the chemistry reference and tool showcase to test all controls on desktop and mobile.

## Tools
Version 1 implements text, choice, numeric, reveal, order, equation, graph, timeline and scene. Multiple tools can be combined on a slide. Equation balances, atom counts and approximate masses are computed from formulas and coefficients. Graphs support data points and polynomial coefficients with a slider. Scenes support SVG circles, rectangles, lines, paths, arrows and text; local variables, affine bindings, conditional visibility, conditionally enabled controls, slider and set/add actions, simple motion and completion gates.

No model-generated scripts, raw HTML, network calls or arbitrary mathematical expression evaluation are accepted by the engine. Generated scenes are schematic, not general-purpose physical simulations. The renderer has a dark cinematic theme, progress, keyboard navigation, ambient particles, optional synthesized audio and reduced-motion support. Lesson completion requires explicit Finish; it is not inferred merely from visiting the last slide. Preview answers are not written to student records.

## Teacher workflow
Lessons → Open Lesson Authoring Studio (or open a chapter → Author interactive lesson). Select chapter, edit the reference or blank lesson, validate and preview, save draft. The chapter screen still owns manual publication. Existing published engine lessons can be opened for authoring, but saving creates a separate draft.

Single-lesson AI authoring is optional. It uses the new curriculum-studio edge function and existing explicit provider allowlist / atomic request cap; it returns JSON for client-side validation and review, not code. No direct AI generation is available until the backend, billing-safe provider and quota have been configured. Bulk queue UI is paused; backend queue/step/save also refuse unless CURRICULUM_BULK_ENABLED=true. Do not enable it yet: the existing bulk pipeline still targets its older lesson format.

## Verification and remaining work
The 23 regression cases were executed against the committed engine/catalog in a JS evaluation environment. Runtime script syntax and JSON round trip passed. These are not a browser or live Supabase integration test. Before merge/deploy, run the Node tests in a normal checkout and test the standalone preview, teacher author/save/update, student player and answer tracking in a staging environment. Test mobile layouts, keyboard accessibility, sound permissions, CSP and iframe isolation. Ensure the static assets are included in deployment.

A dedicated geometry, circuit, physics, biology, map or molecular simulation library, full keyframe editor, custom safe components, full WYSIWYG drawing UI, semantic math typesetting, persistent in-node resume and independent academic review are not implemented yet. The reference is a functional benchmark, not a pixel-perfect copy of the uploaded HTML. The current branch does not change production data, publish lessons or use AI credits.
