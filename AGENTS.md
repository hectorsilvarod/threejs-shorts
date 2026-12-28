# Guide for coding agents

threejs-shorts renders 1080×1920, 30 fps low-poly videos. It uses Node.js ES modules, Three.js, Puppeteer, Python, and FFmpeg.

## Commands

- `npm run setup`: install JavaScript dependencies and create `.venv`.
- `npm test`: run offline unit tests.
- `npm run test:smoke`: render one frame and a cover in a real browser.
- `npm run demo`: generate fresh speech and render the example.
- `npm run demo -- --offline`: render the example with bundled audio.
- `npm run render -- <directory-or-file>`: render a scene.
- `npm run check-public`: scan repository files before committing.

## Code map

- `bin/threejs-shorts.mjs`: orchestrates audio, rendering, encoding, and output.
- `src/project.mjs`: validates scripts and builds timelines.
- `src/render.mjs`: controls the headless browser.
- `src/stage.js`: reusable browser stage for dialogue scenes.
- `src/characters.js`, `src/sets.js`, `src/camera.js`, `src/look.js`: 3D building blocks.
- `src/captions.js`, `src/qa.js`: subtitles and pre-render checks.
- `src/mux.mjs`: FFmpeg encoding and audio normalization.
- `tools/vo_sfx.py`: Edge TTS and synthesized sound effects.

## Creating a scene

Copy `examples/first-short/` and edit `script.json`, `timeline.json`, and `scene.js`. Read [docs/creating-scenes.md](docs/creating-scenes.md). Make animation a deterministic function of time so any frame can be rendered independently.

Render a still with `--still 1` and inspect it before doing a full render. Do not disable quality checks to hide framing problems.

## Rules

- Keep paths relative to the project or supplied by the user.
- Write generated files to `output/`; do not commit them.
- Do not add paid services or required API keys to the default pipeline.
- Preserve existing tests when changing the engine, and add tests for new behavior.
- If the example dialogue changes, regenerate `examples/first-short/audio/` and the README preview assets.
