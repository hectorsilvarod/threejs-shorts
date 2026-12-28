# Creating scenes

## 1. Write the dialogue

Create a folder with a `script.json` file:

```json
{
  "title": "Morning coffee",
  "set": "diner",
  "lighting": "indoor",
  "lines": [
    {
      "id": "hello",
      "speaker": "left",
      "voice": "en-US-GuyNeural",
      "rate": "+10%",
      "pitch": "+0Hz",
      "gap": 0,
      "text": "Good morning!",
      "mood": "deadpan"
    },
    {
      "id": "answer",
      "speaker": "right",
      "voice": "en-US-AriaNeural",
      "text": "Is it morning already?",
      "mood": "surprised",
      "punchline": true
    }
  ],
  "sfx": [
    { "name": "beep", "after": "answer", "gap": 0.05, "hold": 0.3 }
  ]
}
```

Each line needs a unique `id` and some `text`. The `speaker` determines which character moves its mouth and which color its subtitles use. `gap` is the pause in seconds before the line.

Optional line fields:

- `subtitle_text`: display different subtitle text, for example a translation.
- `mood`: `worried`, `angry`, `surprised`, or `deadpan`.
- `reaction`: an object mapping other speakers to moods, such as `{ "left": "surprised" }`.
- `punchline`: hold the final subtitle slightly longer.
- `caption_y`: subtitle height, either `1160` (default) or between `560` and `700`.

Available sound effects: `beep`, `buzz`, `thud`, `rustle`, `footstep`, `steps`, `gasp`, `sting`, `crackle`, `rumble`, `door`, and `tick`.

List installed Edge TTS voices with:

```bash
.venv/bin/edge-tts --list-voices
```

On Windows, use `.venv\Scripts\edge-tts --list-voices`.

## 2. Choose characters

A JSON-only project uses two default characters and assigns the first two speakers to them. To customize them, add a `characters` array to the script:

```json
{
  "set": "grocery",
  "characters": [
    { "name": "left", "speaker": "left", "x": -0.55, "shirt": "#7561d8", "skin": "#edbd98" },
    { "name": "right", "speaker": "right", "x": 0.55, "shirt": "#f28c78", "skin": "#8f573d", "hat": "cap" }
  ],
  "lines": [
    { "id": "a", "speaker": "left", "text": "Did we remember the milk?" },
    { "id": "b", "speaker": "right", "text": "We came here for bread." }
  ]
}
```

Character options include `name`, `speaker`, `x`, `z`, `rotation`, `shirt`, `pants`, `skin`, `hair`, `eyes`, `hat`, `vest`, and `goatee`.

## 3. Direct the camera

`timeline.json` is optional. Without it, the CLI uses one wide shot. Add shots to cut between camera angles:

```json
{
  "coverTime": 1.0,
  "shots": [
    {
      "name": "establishing_wide",
      "cam": { "px": 0.3, "py": 2.1, "pz": 6.8, "lx": 0, "ly": 1.45, "lz": 0, "fov": 46 },
      "qa": { "actors": ["left", "right"] }
    },
    {
      "name": "reply",
      "startLine": "answer",
      "cam": { "px": 0.55, "py": 1.9, "pz": 4.6, "lx": 0.55, "ly": 1.55, "lz": 0, "fov": 42 },
      "qa": { "actors": ["right"] }
    }
  ]
}
```

`px`, `py`, and `pz` are the camera position. `lx`, `ly`, and `lz` are the point the camera looks at. Characters stand on the floor at `y = 0` and face toward positive `z`. Add `camEnd` to move the camera during a shot.

The engine converts the authored `fov` into a 42 mm portrait lens while preserving framing. Use `fovOverride` on a shot if you need an exact vertical field of view.

A shot starts at `startLine` or at a time in seconds given by `t0`. The first shot always starts at zero. The CLI calculates the end of each shot from the generated audio. `coverTime` selects the frame used for the cover; optional `coverText` adds two or three words to that cover.

## 4. Build a custom 3D scene

Add `scene.js` to the same folder. The easiest approach is to use the shared stage:

```js
import { createStage } from "/src/stage.js";
import { buildSet } from "/src/sets.js";

await createStage({
  buildEnvironment(scene) {
    buildSet(scene, "elevator");
  },
  characters: [
    { name: "left", speaker: "left", x: -0.55, shirt: "#7561d8" },
    { name: "right", speaker: "right", x: 0.55, shirt: "#f28c78" },
  ],
  animate(t, { actors }) {
    actors[0].head.rotation.x = Math.sin(t * 2) * 0.05;
  },
});
```

The paths beginning with `/src/` refer to this project's local rendering server, so you can keep your scene folder anywhere on disk. See [the coffee-shop example](../examples/first-short/scene.js) for a complete custom environment.

You can also write a fully custom Three.js scene. Load the timeline from the `timeline` URL parameter using `response.json()`, expose `window.renderAt(t)` and `window.runShotQA()`, and set `window.sceneReady = true` when the scene is ready.

## 5. Preview before rendering

```bash
npm run render -- examples/my-short --still 1
```

If a check fails, move the camera farther back, adjust the characters, or move the subtitles. Every render also saves a subtitle-free `cover.png`.
