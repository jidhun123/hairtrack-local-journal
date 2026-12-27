# HairTrack

An offline browser prototype for keeping a scalp photo journal. It helps you repeat a camera setup and compare two dates for the same view. **No trained AI model, clinical validation, diagnosis or medical advice.** HairTrack does not measure hair loss or regrowth.

## Try the synthetic demo

1. Download [HairTrack.html](HairTrack.html) using GitHub’s **Download raw file** button. Open the saved file in a recent browser with IndexedDB enabled.
2. Choose **Explore synthetic demo**. The sample cards are generated patterns. Compare two dates and inspect the capture warnings. Demo records are separate from the local journal and excluded from exports.
3. Exit demo to try a diary entry or select an image. For photos, choose a view, align the grid and check the setup prompts. Saving a photo requires explicit local-storage consent.

The app checks brightness, clipping, edge detail and source resolution. It flags possible inconsistencies in lighting, aspect ratio or setup. These heuristics can reflect hair, skin tone or background. They cannot identify anatomy, confirm camera angle or establish biological changes.

## Privacy and limitations

- No account, server, telemetry or automatic uploads. Following a reference link opens an external website.
- Records and resized photos stay in this browser profile’s IndexedDB. **Storage and downloaded exports are not encrypted by the app.** Anyone with access to that profile or the exported files may see them. Prefer synthetic inputs for evaluation.
- Browser cleanup, private mode or changing profiles or file locations can make entries inaccessible. JSON export excludes photos by default. There is no import or recovery feature. The text summary contains no images.
- Delete individual entries in Journal or clear all records in Privacy. This does not erase gallery originals, prior exports or device backups.
- Tests use synthetic files and simulated viewport widths. A physical phone camera, camera permissions, other browser engines and clinical performance have not been verified.

## Build and test

The standalone app has no runtime dependencies. Edit template.html, style.css, core.cjs or ui.js, then rebuild. Use Python 3.12 and Node.js 24 to match CI.

~~~sh
node --test core.test.cjs
python build.py
git diff --exit-code -- HairTrack.html
python -m pip install playwright==1.56.0 Pillow
python -m playwright install chromium --only-shell
python browser_test.py
~~~

The browser suite opens the local HTML in an isolated offline profile. It checks demo isolation, consent, storage across reloads, comparisons, note rendering, export choices, deletion and network requests. Set HAIRTRACK_CHROMIUM to an installed Chromium executable if preferred.

Report bugs with generated patterns and fictional text only. Never attach personal photos, health details or journal exports.

Original project code and generated demo patterns are [MIT licensed](LICENSE). External links are references only. OpenAI Codex assisted with development, documentation and tests.
