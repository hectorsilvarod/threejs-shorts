# Examples

- [`first-short/`](first-short/) is a complete coffee-shop scene. `script.json` contains the dialogue, `timeline.json` contains the camera shots, and `scene.js` builds and animates the scene. Its `audio/` folder contains the bundled audio used by `npm run demo -- --offline`.
- [`set-preview.js`](set-preview.js) displays a built-in location.

Copy `first-short/` to start a new video:

```bash
cp -r examples/first-short examples/my-short
npm run render -- examples/my-short --still 1
```

To preview a built-in set:

```bash
node src/render.mjs --scene examples/set-preview.js --query "set=elevator" --out output/elevator.png
```

Available sets: `convenience`, `grocery`, `diner`, `elevator`, `drive_thru`, and `waiting_room`.
