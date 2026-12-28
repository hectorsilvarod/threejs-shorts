# Third-party notices

The code in this repository is released under the [MIT License](LICENSE). Third-party components retain their own licenses.

| Component | Use | License |
| --- | --- | --- |
| [Montserrat](https://github.com/JulietaUla/Montserrat) | Bundled subtitle and sign font | SIL Open Font License 1.1 — [full text](assets/fonts/OFL.txt) |
| [Three.js](https://github.com/mrdoob/three.js) | 3D rendering | MIT |
| [Puppeteer](https://github.com/puppeteer/puppeteer) (`puppeteer-core`) | Headless browser control | Apache-2.0 |
| [edge-tts](https://github.com/rany2/edge-tts) | Speech synthesis | LGPL-3.0-only and MIT |
| [NumPy](https://numpy.org/) | Audio processing | BSD-3-Clause and other permissive licenses |
| [Pillow](https://python-pillow.org/) | Cover image processing | MIT-CMU |
| [FFmpeg](https://ffmpeg.org/) | External audio and video encoder | LGPL-2.1-or-later or GPL, depending on the installed build |

## Bundled files

- `assets/fonts/Montserrat-VariableFont_wght.ttf` is distributed with its original license in `assets/fonts/OFL.txt`.
- The README images, demo GIF, and bundled demo audio in `examples/first-short/audio/` were generated from the included example scene.

## Installed dependencies

JavaScript and Python dependencies are installed separately and are not vendored in this repository. Their license files are included in their installed packages.

edge-tts is an independent client for Microsoft's online text-to-speech service. It is installed as a separate Python dependency. Generating new speech requires an internet connection and sends the dialogue text to that service. This project is not affiliated with Microsoft.

FFmpeg and Chrome or Chromium are installed separately by the user.
