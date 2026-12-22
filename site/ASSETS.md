# AIMERS Site Assets & Licensing Inventory

All visual, typographic, and audio assets used by `site/` are 100% self-hosted or synthesized in-browser with **zero external CDN, font, image, or audio dependencies**.

| Asset | Source / Generation | License | Notes |
|---|---|---|---|
| Typography | System font stack (`Georgia`, `system-ui`, `ui-monospace`) | OS built-in | Zero network requests |
| Ambient background (`#ambient`) | Local Canvas 2D drifting particles | Original code | Automatically disabled when `prefers-reduced-motion: reduce` |
| Sound effects & ambient music (`audio.js`) | Synthesized in-browser via Web Audio API | Original code | Default ON after first user tap/gesture; music smoothly fades OUT during active lessons and practice while SFX stay available; separate toggles & visual captions included |
| Icons & Diagrams (`components.js`) | Inline SVG primitives (`quadratic-graph`, pan balance, schematic India outline) | Original code | Zero external SVG/image requests |
| Learner fixtures (`fixtures/chapters/*.json`) | Original SymPy-verified projection (`MATH-10-CH04-v2.json`) + original cross-subject UI fixtures (`SCI-10-CH01-v1.json`, `SST-10-H02-v1.json`, `ENG-10-CH01-v1.json`) | Original | Zero NCERT text copying, zero answer keys in `MATH-10-CH04-v2.json`, zero student PII |
