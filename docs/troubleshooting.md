# Troubleshooting

## Chrome or Chromium was not found

Install Google Chrome or Chromium. The renderer checks common installation locations automatically. To choose a specific browser:

```bash
# Linux
CHROME_PATH=/usr/bin/chromium npm run demo

# macOS
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run demo
```

On Windows PowerShell:

```powershell
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npm run demo
```

## WebGL or graphics errors

Try the alternative software renderer:

```bash
npm run demo -- --gl swiftshader
```

**Linux:** install Mesa with `sudo apt-get install libgl1-mesa-dri`, along with the system libraries required by Chrome. If Chrome cannot start its sandbox inside a container, set `THREEJS_SHORTS_NO_SANDBOX=1`. Only do this in an isolated environment.

**macOS:** the default `native` mode uses the Mac's graphics hardware. Try `--gl swiftshader` if the browser fails to create a WebGL context.

## Python packages are missing

Use the automatic setup:

```bash
npm run setup
```

Or create the environment yourself:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
```

## Speech generation fails

Edge TTS needs internet access and uses an unofficial interface to an online service. Wait a moment and try again, choose another voice, or upgrade the package:

```bash
.venv/bin/python -m pip install --upgrade edge-tts
```

To render the included example without generating speech:

```bash
npm run demo -- --offline
```

## FFmpeg or ffprobe was not found

Install FFmpeg and make sure both `ffmpeg` and `ffprobe` are on your `PATH`. The FFmpeg build must include the `libx264` and AAC encoders.

## A quality check stops the render

The error message names the shot and the problem. Move the camera back if a head is clipped, remove objects blocking a face, or change subtitle placement. See [Creating scenes](creating-scenes.md).

## The output directory already exists

Choose a different `--out` directory or add `--force`. Replacing an output only happens after the new render succeeds, and only for directories previously created by this tool.
