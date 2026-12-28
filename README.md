# threejs-shorts

**Turn a short script into a voiced, subtitled 3D vertical video with Three.js and FFmpeg. No GPU or API keys required.**

[![CI](https://github.com/hectorsilvarod/threejs-shorts/actions/workflows/ci.yml/badge.svg)](https://github.com/hectorsilvarod/threejs-shorts/actions/workflows/ci.yml)
![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node.js](https://img.shields.io/badge/node-%3E%3D22.12-green.svg)

<p align="center">
  <img src="assets/demo.gif" alt="Two low-poly characters talking in a colorful coffee shop" width="360">
</p>

## Features

- **One command to a finished video:** speech, animation, subtitles, MP4 encoding, and a separate cover image.
- **1080×1920 at 30 fps:** ready for YouTube Shorts, Instagram Reels, and TikTok.
- **Free voices:** Edge TTS generates speech and word timings without an API key.
- **Procedural 3D:** expressive low-poly characters and six built-in locations, with no external 3D models to download.
- **Consistent visuals:** automatic lighting, Neutral tone mapping, and a 42 mm portrait camera.
- **Automatic checks:** catches clipped heads, blocked faces, floating props, and unsafe subtitles before rendering.
- **CPU friendly:** renders on Linux with software graphics, or uses native WebGL on macOS and Windows.

## Requirements

- [Node.js](https://nodejs.org/) 22.12 or newer
- [Python](https://www.python.org/) 3.10 or newer
- [FFmpeg](https://ffmpeg.org/download.html), including `ffprobe`
- Google Chrome or Chromium
- An internet connection to generate new voices

On Ubuntu or Debian, install FFmpeg and software graphics with:

```bash
sudo apt-get install ffmpeg libgl1-mesa-dri python3-venv
```

On macOS, use `brew install ffmpeg`.

## Quick start

```bash
git clone https://github.com/hectorsilvarod/threejs-shorts.git && cd threejs-shorts
npm install && pip install -r requirements.txt
npm run demo
```

If your system Python does not allow global `pip install` commands, use `npm run setup` instead of the second line. It installs the JavaScript dependencies and creates a local Python environment in `.venv`, which the CLI detects automatically.

The demo writes these files to `output/first-short/`:

| File | Contents |
| --- | --- |
| `video.mp4` | Final H.264 video with AAC audio |
| `cover.png` | 1080×1920 cover without subtitles |
| `timeline.json` | Camera shots, speech timings, and subtitles |
| `audio/master.wav` | Generated voice and sound-effect mix |

Running the demo again creates a new numbered folder, such as `output/first-short-2`, so earlier renders are kept.

## Make your own short

Copy the example folder and edit its files:

```bash
cp -r examples/first-short examples/my-short
npm run render -- examples/my-short
```

A scene folder contains three files:

- **`script.json`** — who says what, which voice to use, and optional sound effects.
- **`timeline.json`** — camera shots. A shot can start when a particular line begins.
- **`scene.js`** — the 3D environment, characters, and animation.

For a simpler start, create a single JSON file named `my-story.json`:

```json
{
  "set": "elevator",
  "lines": [
    {
      "id": "hello",
      "speaker": "left",
      "voice": "en-US-GuyNeural",
      "text": "Which floor are you going to?"
    },
    {
      "id": "answer",
      "speaker": "right",
      "voice": "en-US-AriaNeural",
      "text": "Whichever one has coffee."
    }
  ]
}
```

Then render it:

```bash
npm run render -- my-story.json
```

Built-in sets are `convenience`, `grocery`, `diner`, `elevator`, `drive_thru`, and `waiting_room`. See [Creating scenes](docs/creating-scenes.md) for the full format.

## Command reference

```bash
npm run demo                                  # Render the example with fresh speech
npm run demo -- --offline                     # Use the included demo audio
npm run render -- examples/my-short           # Render your own scene
npm run render -- examples/my-short --still 1
npm run render -- examples/my-short --out output/take-1
npm run render -- examples/my-short --gl swiftshader
node tools/lint_captions.mjs examples/first-short/post-captions.json
```

| Option | Meaning |
| --- | --- |
| `--out <directory>` | Choose the output directory |
| `--force` | Replace an existing output directory created by this tool |
| `--still <seconds>` | Render one subtitled frame and a clean cover |
| `--gl <mode>` | `llvmpipe`, `swiftshader`, or `native` |
| `--keep-frames` | Keep the individual JPEG frames |
| `--offline` | Use bundled audio; available for the demo only |
| `--no-qa` | Skip pre-render checks |

Set `CHROME_PATH` if Chrome or Chromium is installed somewhere unusual. Set `THREEJS_SHORTS_PYTHON` to use a specific Python interpreter. Run `node bin/threejs-shorts.mjs --help` for all options.

## How it works

```mermaid
flowchart LR
  A[Script JSON] --> B[Edge TTS audio and word timings]
  B --> C[Three.js scene and subtitles]
  C --> D[Geometry and subtitle checks]
  D --> E[Headless Chrome frames]
  E --> F[FFmpeg MP4]
  D --> G[Subtitle-free cover PNG]
```

## Project layout

```text
threejs-shorts/
├── bin/threejs-shorts.mjs   Command-line entry point
├── src/                     Characters, sets, lighting, camera, subtitles, rendering
├── tools/                   Speech, sound effects, covers, post-caption checker
├── examples/                Coffee-shop demo and set preview
├── assets/                  Font, font license, and README images
├── tests/                   Unit tests and browser smoke test
├── scripts/                 Setup and privacy checks
└── docs/                    Scene-writing and troubleshooting guides
```

## Testing

```bash
npm test              # Unit tests; no browser or internet needed
npm run test:smoke    # Render a real frame and cover in Chrome
npm run check-public  # Check repository files for private information
```

## Notes

Rendering happens locally, but generating new speech sends your dialogue to Microsoft's online text-to-speech service through the unofficial `edge-tts` library. That service can occasionally fail or change. The included demo can also render offline.

Only render scene files you trust: a `scene.js` file is JavaScript that runs in the rendering browser.

## Contributing

Bug reports and improvements are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. If you use an AI coding assistant, point it to [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE) © 2026 Hector Silva. The Montserrat font and other dependencies have their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
