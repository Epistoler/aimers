# AIMERS Lesson Engine v1 — expanded subject toolkit

**Development branch only.** Build and test the educational instrument before bulk curriculum generation.

## Architecture
- `subject-tools.js`: ten additional subject components, calculations, vector character presets and isolated runtime factory. Load before engine.js.
- `engine.js`: central declarative renderer, validation and educational logic. It compiles portable, self-contained HTML with an escaped embedded JSON lesson. The existing AIMERS student player reads this JSON and re-renders with the current central engine, retaining compatibility with legacy uploaded HTML.
- `catalog.js`: tool descriptions, templates, a blank 5E lesson, and a five-slide magnesium/conservation-of-mass reference lesson based on the uploaded example.
- `authoring.js`: teacher studio. Edit slide order, phase, title and body; compose or edit components using JSON properties; preview a slide or full lesson; import/export JSON and HTML; copy the AI tool contract, or request one lesson from an approved free-only provider. Save as an unpublished draft or update an existing unpublished engine draft. Published content is not overwritten.
- `tests.cjs`: dependency-free regression checks. Run `node lesson-engine/tests.cjs` from the repository root.
- `demo.html`: standalone browser preview independent of Supabase. Serve the repository root over local HTTP and open /lesson-engine/demo.html. Use the chemistry reference and tool showcase to test all controls on desktop and mobile.

## Tools
Version 1 implements 19 tool types: text, choice, numeric, reveal, order, equation, graph, timeline, scene, math_block, geometry, physics_scene, circuit, bio_diagram, map, process_flow, table, character and character_scene. Multiple tools can be combined on a slide. Equation balances, atom counts and approximate masses are computed from formulas and coefficients. Graphs support data points and polynomial coefficients with a slider. Scenes support SVG circles, rectangles, lines, paths, arrows and text; local variables, affine bindings, conditional visibility, conditionally enabled controls, slider and set/add actions, simple motion and completion gates.

No model-generated scripts, raw HTML, network calls or arbitrary mathematical expression evaluation are accepted by the engine. Generated scenes are schematic, not general-purpose physical simulations. The renderer has a dark cinematic theme, progress, keyboard navigation, ambient particles, optional synthesized audio and reduced-motion support. Lesson completion requires explicit Finish; it is not inferred merely from visiting the last slide. Preview answers are not written to student records.

## Teacher workflow
Lessons → Open Lesson Authoring Studio (or open a chapter → Author interactive lesson). Select chapter, edit the reference or blank lesson, validate and preview, save draft. The chapter screen still owns manual publication. Existing published engine lessons can be opened for authoring, but saving creates a separate draft.

Single-lesson AI authoring is optional. It uses the new curriculum-studio edge function and existing explicit provider allowlist / atomic request cap; it returns JSON for client-side validation and review, not code. No direct AI generation is available until the backend, billing-safe provider and quota have been configured. Bulk queue UI is paused; backend queue/step/save also refuse unless CURRICULUM_BULK_ENABLED=true. Do not enable it yet: the existing bulk pipeline still targets its older lesson format.

## Verification and remaining work
The 38 regression cases (including subject calculations, validation and mock-DOM control smoke tests) were executed against the committed engine/catalog in a JS evaluation environment. Runtime script syntax and JSON round trip passed. These are not a browser or live Supabase integration test. Before merge/deploy, run the Node tests in a normal checkout and test the standalone preview, teacher author/save/update, student player and answer tracking in a staging environment. Test mobile layouts, keyboard accessibility, sound permissions, CSP and iframe isolation. Ensure the static assets are included in deployment.

Dedicated geometry, circuit, physics, biology and map tools now have bounded initial implementations. Full molecular/dynamics simulation libraries, arbitrary circuit netlists, bundled verified map data, anatomically detailed plates, a full keyframe editor, custom safe components, full WYSIWYG drawing UI, complete TeX typesetting, persistent in-node resume and independent academic review are not implemented yet. The reference is a functional benchmark, not a pixel-perfect copy of the uploaded HTML. The current branch does not change production data, publish lessons or use AI credits.

## Expanded tools and historical characters

- Maths: text, fractions, superscripts, subscripts and radicals as structured tokens; not a complete TeX engine.
- Geometry: draggable triangle/polygon/circle points, accessible coordinate sliders, triangle angle calculations. Polygon labels are smaller adjacent angles, not necessarily interior reflex angles.
- Physics: ideal constant-force motion from rest, frictionless incline, ideal Atwood pulley, thin converging lens and concave mirror. The drawings are schematic, not general-purpose dynamics or ray-tracing engines.
- Circuits: series and parallel resistance, branch currents, voltage drops, switches, ideal fixed-resistance lamp symbols and numerical meter readouts.
- Biology: seven schematic presets (animal cell, heart, leaf, flower, nephron, digestive and respiratory systems). Guided labels are not scored tests or clinically accurate anatomical plates.
- Geography/history: schematic or source-supplied polygon and route maps, including longitude/latitude inputs. No bundled boundaries, automatic geographic fact verification or distance-preserving projection.
- Process and comparison: progressive flow steps and tables.
- Characters: stick and enhanced vector styles, eight named historical presets plus three generic presets; custom names, clothing, skin tone, hair, headwear, glasses, gestures, props and simple animation. Compose scenes with multiple figures or embed them inside the existing SVG scene. Historical presets are stylised educational approximations, not portraits. The teacher should verify historically accurate attire and context.

All new component schemas and examples are in the AI prompt and teacher tool palette. The showcase in demo.html exercises the expanded library. Regression checks were run in a JS evaluation environment, including a lightweight mock DOM; real browser layout, pointer dragging, actual animation, mobile and Supabase integration still require staging tests. No production deployment or API calls were made.
