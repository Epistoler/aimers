# AIMERS Front-End Assets Inventory & Licensing

Every asset in `site/` is self-hosted or procedurally generated at runtime with **zero** third-party font CDNs, trackers, ads, or copyrighted media.

| Asset / Resource | Source & Method | Licence | Notes |
| --- | --- | --- | --- |
| Typography (`--font-sans`) | Device system fonts (`Lexend` if installed locally, `Nirmala UI` / `Kalinga` / `Noto Sans Oriya` for Odia, `system-ui`) | OS-native / Zero network fetch | Avoids external Google Fonts requests so student browsing emits zero third-party font beacons. |
| Sound Effects (`tap`, `correct`, `tryAgain`, `hint`, `levelUp`, `nodeComplete`) | Synthesized in-browser via Web Audio API (`site/audio.js`) using triangle/sine oscillators and envelope shaping | Original / CC0 (authored for AIMERS) | OFF by default until the student taps the **Sound** button. Every cue emits a visible visual caption for accessibility. |
| Calm Ambient Music (`playMusic` / `stopMusic`) | Synthesized soft pentatonic pad via Web Audio API (`site/audio.js`, frequencies C4–A4) | Original / CC0 (authored for AIMERS) | OFF by default until the student taps **Music**; separate Music and Effects volume controls; persisted in `localStorage`. |
| Icons & Badges | Unicode symbols and inline `<svg>` geometric shapes | Public domain / inline vector | Zero external image requests; works cleanly offline and on slow 3G. |
