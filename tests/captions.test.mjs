// threejs-shorts v2.1 — subtitle, QA, and post-caption tests.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import * as THREE from "three";
import {
  buildCaptionPhrases, renderedCaptionPhrases, drawCaption, captionBox,
  speakerColor, estimateTextWidth, CAPTION_STYLE,
} from "../src/captions.js";
import { captionBox as cameraCaptionBox, captionBoxNdc, CAPTION_BAND_TOP_NDC, frameCharacterSafely } from "../src/camera.js";
import { validateCaptionsQA, validateTimelineQA } from "../src/qa.js";
import { createCharacter } from "../src/characters.js";
import { lintCaptions, BANNED_HASHTAGS } from "../tools/lint_captions.mjs";
import { validateCover } from "../tools/export_cover.mjs";
import { findPython } from "../src/runtime.mjs";

const ENGINE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function words(text, { start = 0, step = 0.25, speaker = "narrator", line = "1", ...extra } = {}) {
  return text.split(" ").map((t, i) => ({
    text: t, start: +(start + i * step).toFixed(3), end: +(start + (i + 1) * step).toFixed(3),
    speaker, line, ...extra,
  }));
}
const texts = (ps) => ps.map((p) => p.text);

function mockContext() {
  const calls = [];
  return {
    calls,
    clearRect() {},
    save() {},
    restore() {},
    translate(...a) { calls.push({ type: "translate", a }); },
    scale(...a) { calls.push({ type: "scale", a }); },
    measureText(text) {
      const size = Number((this.font || "900 88px").match(/(\d+(?:\.\d+)?)px/)?.[1] || 88);
      return { width: estimateTextWidth(text, size) };
    },
    strokeText(text, x, y) { calls.push({ type: "stroke", text, x, y, lineWidth: this.lineWidth, shadowColor: this.shadowColor, shadowBlur: this.shadowBlur, shadowOffsetY: this.shadowOffsetY }); },
    fillText(text, x, y) { calls.push({ type: "fill", text, x, y, color: this.fillStyle, font: this.font }); },
    fillRect() { calls.push({ type: "box" }); },
  };
}

test("groups words into readable 2–3 word single-line phrases", () => {
  const p = buildCaptionPhrases(words("We went home early today now"));
  assert.ok(p.length >= 2);
  for (const c of p) {
    const n = c.text.split(" ").length;
    assert.ok(n >= 2 && n <= 3, c.text);
    assert.ok(!c.text.includes("\n"));
    assert.ok(c.end - c.start >= 0.4 - 1e-6 && c.end - c.start <= 1.0 + 1e-6, JSON.stringify(c));
  }
  assert.equal(p.map((c) => c.text).join(" "), "We went home early today now");
  assert.deepEqual(buildCaptionPhrases(p).map((c) => c.text), texts(p), "prepared phrases remain stable");
});

test("breaks at punctuation, pauses, and speaker changes", () => {
  const input = [
    ...words("Hello there. Come back!", { line: "1" }),
    ...words("Wait here", { start: 2, line: "1" }),
    ...words("No way", { start: 2.5, line: "1", speaker: "friend" }),
  ];
  assert.deepEqual(texts(buildCaptionPhrases(input)), ["Hello there", "Come back!", "Wait here", "No way"]);
});

test("avoids ending phrases on dangling short words", () => {
  const dangling = new Set(["a", "an", "the", "to", "of", "in", "at", "on", "for"]);
  for (const sentence of [
    "We ran to the big red car",
    "We look at cats and dogs today",
    "Give me a cup of tea now",
    "Sit in the old blue van",
    "Put it on my bed for me",
    "I saw an owl at noon",
  ]) {
    const p = buildCaptionPhrases(words(sentence));
    p.slice(0, -1).forEach((c) => {
      const last = c.text.split(" ").at(-1).toLowerCase();
      assert.ok(!dangling.has(last), sentence + " => " + texts(p).join(" | "));
    });
  }
});

test("allows single-word punchlines and very long words", () => {
  const input = [
    ...words("You did it", { line: "1" }),
    ...words("Nope!", { start: 1, line: "2", punchline: true }),
    ...words("Unbelievable", { start: 2, step: 0.7, line: "3" }),
  ];
  const p = buildCaptionPhrases(input);
  assert.deepEqual(texts(p), ["You did it", "Nope!", "Unbelievable"]);
  assert.equal(p[1].punchline, true);
});

test("shows the first phrase from frame zero only when speech starts within 0.3s", () => {
  assert.equal(buildCaptionPhrases(words("Hello there", { start: 0.3 }))[0].start, 0);
  assert.equal(buildCaptionPhrases(words("Hello there", { start: 0.12 }))[0].start, 0);
  assert.equal(buildCaptionPhrases(words("Hello there", { start: 0.31 }))[0].start, 0.31);
});

test("holds punchlines up to 0.5s without overlapping the next line", () => {
  const first = words("Got you!", { start: 0, step: 0.3, line: "1", punchline: true });
  const far = buildCaptionPhrases([...first, ...words("Next line", { start: 2, line: "2" })]);
  assert.equal(far[0].end, 1.1);
  const near = buildCaptionPhrases([...first, ...words("Next line", { start: 0.8, line: "2" })]);
  assert.equal(near[0].end, 0.8);

  const ctx = mockContext();
  const emphasized = first.map((w) => ({ ...w, emphasis: true }));
  drawCaption(ctx, 0.1, emphasized);
  drawCaption(ctx, 0.5, emphasized);
  const scales = ctx.calls.filter((c) => c.type === "scale").map((c) => c.a);
  assert.deepEqual(scales, [[1.05, 1.05], [1.05, 1.05]]);
});

test("renders Montserrat Black 88px with outline and shadow, without a box", () => {
  const ctx = mockContext();
  const d = drawCaption(ctx, 0.1, words("No four?"));
  assert.equal(d.fontSize, 88);
  assert.equal(d.y, 1160);
  const fill = ctx.calls.find((c) => c.type === "fill");
  const stroke = ctx.calls.find((c) => c.type === "stroke");
  assert.equal(fill.font, "900 88px Montserrat, sans-serif");
  assert.equal(stroke.lineWidth, 13);
  assert.equal(stroke.shadowColor, "rgba(0,0,0,0.45)");
  assert.equal(stroke.shadowBlur, 8);
  assert.equal(stroke.shadowOffsetY, 4);
  assert.deepEqual(ctx.calls.find((c) => c.type === "translate").a, [540, 1160]);
  assert.equal(ctx.calls.some((c) => c.type === "box"), false);
});

test("shrinks moderately wide phrases and splits phrases that cannot fit at 76px", () => {
  const ctx = mockContext();
  const medium = drawCaption(ctx, 0.1, [{ text: "MMMMMMMM", start: 0, end: 1, phrase: true }]);
  assert.ok(medium.fontSize >= 76 && medium.fontSize < 88);

  const wide = [{ text: "WHAT A MORNING", start: 0, end: 1.2, phrase: true, speaker: "friend" }];
  const parts = renderedCaptionPhrases(wide, { ctx });
  assert.ok(parts.length > 1);
  assert.equal(parts.map((p) => p.text).join(" "), "WHAT A MORNING");
  for (const p of parts) {
    const d = drawCaption(ctx, (p.start + p.end) / 2, wide);
    assert.ok(d.fontSize >= CAPTION_STYLE.minFontSize);
    assert.ok(d.bounds.left >= 210 && d.bounds.right <= 870);
  }
});

test("assigns consistent colors to narrators, characters, and devices", () => {
  const speakers = ["narrator", "friend", "clerk", "chef", "phone", "device", "speakerphone", "pa", "translate", "main", "friend"];
  const input = speakers.map((speaker) => ({ text: "Hello", speaker }));
  const expected = ["#FFFFFF", "#FFD84D", "#5CE1E6", "#B8F36B", "#FFB3E6", "#FFB3E6", "#FFB3E6", "#FFB3E6", "#FFB3E6", "#FFFFFF", "#FFD84D"];
  assert.deepEqual(speakers.map((s) => speakerColor(s, input)), expected);
  assert.equal(speakerColor(undefined), "#FFFFFF");
  assert.equal(speakerColor("speaker2"), "#FFD84D");
  assert.equal(speakerColor("speaker3"), "#5CE1E6");
  assert.equal(speakerColor("speaker4"), "#B8F36B");
});

test("flagged words use speaker colors instead of red", () => {
  const ctx = mockContext();
  const input = [
    { text: "oh dear", start: 0, end: 0.8, speaker: "narrator", swear: true },
    { text: "good grief", start: 0.8, end: 1.6, speaker: "speaker2", swear: true },
  ];
  drawCaption(ctx, 0.1, input);
  drawCaption(ctx, 0.9, input);
  assert.deepEqual(ctx.calls.filter((c) => c.type === "fill").map((c) => c.color), ["#FFFFFF", "#FFD84D"]);
});

test("audio pipeline restores script punctuation, preserves speakers, and uses translations", () => {
  const python = findPython();
  const r = spawnSync(python, [path.join(ENGINE, "tests", "fixtures", "caption-audio.py")], {
    encoding: "utf8", timeout: 60000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
  assert.equal(r.status, 0, r.stderr || String(r.error || ""));
  const m = JSON.parse(r.stdout);
  const line = (id) => m.captions.filter((c) => c.line === id).map((c) => c.text).join(" ");
  assert.equal(line("a"), "Meet me at 3 AM okay?");
  assert.equal(line("b"), "¡No puede! ¿Qué pasó?...");
  assert.equal(line("c"), "You can't park here!");
  assert.equal(line("d"), "That's a real problem");
  assert.deepEqual(m.lines.map((l) => l.speaker), ["narrator", "friend", "phone", "clerk", "chef", "narrator"]);
  for (const c of [...m.captions, ...m.phrases]) {
    assert.equal(c.speaker, m.lines.find((l) => l.id === c.line).speaker);
    assert.equal(Object.hasOwn(c, "swear"), false);
  }
  assert.deepEqual(m.combined_alignment.map((w) => w.text), ["At", "3", "AM,", "go."]);
  assert.equal(m.combined_alignment[1].start, 0.2);
  assert.equal(m.combined_alignment[2].end, 0.8);
  const punch = m.phrases.find((p) => p.line === "e");
  assert.equal(punch.punchline, true);
  assert.equal(punch.emphasis, true);
  assert.equal(punch.caption_y, 630);
  assert.ok(Math.abs(punch.end - punch.speech_end - 0.5) < 0.002);
  assert.equal(m.captions[0].start >= 0, true);
  assert.equal(m.phrases[0].start, 0);
  const qa = validateCaptionsQA(m.captions);
  assert.equal(qa.ok, true, JSON.stringify(qa.failures));
});

test("camera and QA use the same default and upward subtitle rectangles", () => {
  const b = captionBox();
  assert.deepEqual([b.left, b.right, b.top, b.bottom, b.x, b.y], [210, 870, 1072, 1248, 540, 1160]);
  assert.deepEqual(cameraCaptionBox(630), captionBox(630));
  assert.equal(CAPTION_BAND_TOP_NDC, captionBoxNdc().top);
  for (const y of [560, 630, 700, 1160]) {
    const r = validateCaptionsQA(words("Hello there", { y }));
    assert.equal(r.ok, true, JSON.stringify(r.failures));
  }
  const ctx = mockContext();
  const d = drawCaption(ctx, 0.1, words("Hello there"), 1080, 1920, { shots: [{ t0: 0, t1: 2, caption_y: 630 }] });
  assert.equal(d.y, 630);

  const scene = new THREE.Scene();
  const hero = createCharacter({}, scene);
  const camera = new THREE.PerspectiveCamera(40, 1080 / 1920, 0.05, 80);
  const framed = frameCharacterSafely(camera, hero, { shot: "full", caption_y: 630 });
  assert.deepEqual(framed.captionBox, captionBox(630));
});

test("QA and renderer reject subtitles outside the safe zone", () => {
  for (const y of [1249, 1360, 1580, 200, 900]) {
    const input = words("Hello there", { y });
    const r = validateCaptionsQA(input);
    assert.equal(r.ok, false, "y=" + y);
    assert.ok(r.failures.some((f) => f.type === "caption_outside_safe_zone"));
    assert.throws(() => drawCaption(mockContext(), 0.1, input), /Unsafe subtitle/);
  }
  for (const bounds of [
    { left: 209, right: 800, top: 1100, bottom: 1200 },
    { left: 220, right: 871, top: 1100, bottom: 1200 },
    { left: 220, right: 800, top: 287, bottom: 400 },
    { left: 220, right: 800, top: 1150, bottom: 1249 },
  ]) {
    const r = validateCaptionsQA([{ text: "Hello there", start: 0, end: 0.8, phrase: true, bounds }]);
    assert.equal(r.ok, false);
  }
  const shot = validateCaptionsQA(words("Hello there"), { shots: [{ t0: 0, t1: 2, caption_y: 1400 }] });
  assert.equal(shot.ok, false);
  assert.equal(validateCaptionsQA(words("Hello there", { x: 100 })).ok, false);
});

test("QA rejects subtitles shorter than 0.30s unless marked as punchlines", () => {
  const short = [{ text: "Wait", start: 1, end: 1.2, phrase: true }];
  const r = validateCaptionsQA(short);
  assert.equal(r.ok, false);
  assert.ok(r.failures.some((f) => f.type === "caption_too_short"));
  assert.equal(validateCaptionsQA([{ ...short[0], punchline: true }]).ok, true);
  assert.equal(validateCaptionsQA([{ ...short[0], end: 1.3 }]).ok, true);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1080 / 1920, 0.05, 80);
  const timeline = validateTimelineQA(scene, camera, [{ t0: 0, t1: 2 }], () => {}, {}, { captions: short });
  assert.equal(timeline.ok, false);
  assert.equal(timeline.captions.ok, false);
});

const good = {
  instagram: "when your friend parks like this at 2 AM 😂\ninspired by @examplecreator #badparking #povcomedy #3dcomedy",
  tiktok: "2 AM bad parking. they brought Google Translate.\ninspired by @examplecreator #badparking #googletranslate #awkwardmoments #povcomedy #funnyanimation",
  youtube_title: "Google Translate vs. My Friend's Parking",
  youtube_description: "A midnight parking argument. Inspired by @examplecreator. #badparking #povcomedy #3dcomedy",
  is_remake: true,
  source_handle: "@examplecreator",
};

test("post-caption linter accepts valid captions and warns about longer Instagram text", () => {
  const r = lintCaptions(good);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.warnings, []);
  const longer = lintCaptions({ ...good, is_remake: false, instagram: "a".repeat(81) + " #one #two #three" });
  assert.equal(longer.ok, true);
  assert.equal(longer.warnings.length, 1);
  const family = lintCaptions({ ...good, is_remake: false, instagram: "my whole family at dinner 👨‍👩‍👧‍👦 #family #dinner #awkwardmoments" });
  assert.equal(family.ok, true, JSON.stringify(family.errors));
});

test("post-caption linter rejects each rule violation", () => {
  const cases = [
    [{ instagram: "a".repeat(126) + " #one #two #three" }, /instagram.*maximum is 125/],
    [{ instagram: "hello there #a #b #c #d #e #f" }, /instagram.*hashtags/],
    [{ instagram: "hello there 😂😂 #one #two #three" }, /emoji/],
    [{ tiktok: Array(31).fill("word").join(" ") + " #one #two #three" }, /tiktok.*31 words/],
    [{ tiktok: "hello there #one" }, /tiktok.*hashtags/],
    [{ tiktok: "hello there #FYP #one #two" }, /banned generic hashtag #fyp/],
    [{ tiktok: "hello there #foryou #one #two" }, /banned generic hashtag #foryou/],
    [{ tiktok: "hello there #viral #one #two" }, /banned generic hashtag #viral/],
    [{ youtube_title: "Too short" }, /youtube_title.*characters/],
    [{ youtube_title: "a".repeat(51) }, /youtube_title.*characters/],
    [{ youtube_title: "My friend's parking #shorts" }, /#shorts/],
    [{ youtube_title: "My friend's parking #Shorts" }, /#shorts/],
    [{ youtube_description: "@examplecreator #a #b #c #d" }, /youtube_description.*hashtags/],
    [{ source_handle: "" }, /source_handle/],
    [{ instagram: "when your friend parks here #one #two #three" }, /instagram.*credit/],
    [{ tiktok: "when your friend parks here #one #two #three" }, /tiktok.*credit/],
    [{ youtube_description: "Inspired by @examplecreatortra" }, /youtube_description.*credit/],
  ];
  for (const opening of ["Imagine", "Have you ever", "Wait for it", "Tag a friend", "Nothing humbles you faster"]) {
    cases.push([{ is_remake: false, instagram: opening + " this happens #one #two #three" }, /instagram.*banned stock opening/]);
    cases.push([{ youtube_title: opening + " this happens tonight" }, /youtube_title.*banned stock opening/]);
  }
  for (const [change, pattern] of cases) {
    const r = lintCaptions({ ...good, ...change });
    assert.equal(r.ok, false, JSON.stringify(change));
    assert.ok(r.errors.some((e) => pattern.test(e)), JSON.stringify({ change, errors: r.errors }));
  }
});

test("post-caption linter CLI supports files and arguments with correct exit codes", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-lint-"));
  const cli = path.join(ENGINE, "tools", "lint_captions.mjs");
  const run = (args, input) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input });
  try {
    const file = path.join(tmp, "captions.json");
    fs.writeFileSync(file, JSON.stringify(good));
    const pass = run([file]);
    assert.equal(pass.status, 0, pass.stderr);
    assert.match(pass.stdout, /PASS/);

    const args = [];
    for (const [k, v] of Object.entries(good)) args.push("--" + k, String(v));
    assert.equal(run(args).status, 0);
    assert.equal(run(["--json", JSON.stringify(good)]).status, 0);
    assert.equal(run(["-"], JSON.stringify(good)).status, 0);

    fs.writeFileSync(file, JSON.stringify({ ...good, youtube_title: "Bad" }));
    const fail = run([file]);
    assert.equal(fail.status, 1);
    assert.match(fail.stderr, /youtube_title/);
    assert.equal(run([path.join(tmp, "missing.json")]).status, 2);
    assert.equal(run(["--unknown", "x"]).status, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});


// ---- 2026 hashtag rules and cover export ----
const banned2026 = [
  "#fyp", "#fypシ", "#foryou", "#foryoupage", "#viral", "#viralvideo",
  "#trending", "#explore", "#explorepage", "#reels", "#reelsinstagram",
  "#tiktok", "#funny", "#fun", "#lol", "#comedy", "#memes", "#pov",
  "#video",
];

test("2026 hashtag ban list is a hard error on every platform", () => {
  assert.deepEqual([...BANNED_HASHTAGS].sort(), [...banned2026].sort());
  const base = { ...good, is_remake: false };
  for (const tag of banned2026) {
    for (const field of ["instagram", "tiktok", "youtube_title", "youtube_description"]) {
      const value = field === "youtube_title"
        ? "My friend's parking " + tag.toUpperCase()
        : field === "youtube_description"
          ? "A midnight parking argument. #badparking " + tag.toUpperCase()
          : "my friend parked here #badparking #awkwardmoments " + tag.toUpperCase();
      const r = lintCaptions({ ...base, [field]: value });
      assert.equal(r.ok, false, field + " " + tag);
      assert.ok(r.errors.some((e) => e.startsWith(field + ":") && e.endsWith("banned generic hashtag " + tag + ".")), JSON.stringify(r));
    }
  }
  const adjacent = lintCaptions({ ...base, instagram: "my friend parked here #badparking#fyp #awkwardmoments" });
  assert.equal(adjacent.ok, false);
  const specific = lintCaptions({
    ...base,
    instagram: "my friend parked here #badparking #povcomedy #funnyanimation",
    tiktok: "my friend parked here #badparking #googletranslate #awkwardmoments #povcomedy #funnyanimation",
  });
  assert.equal(specific.ok, true, JSON.stringify(specific.errors));
  assert.deepEqual(specific.warnings, []);
});

test("2026 YouTube rules reject Shorts hashtags in titles and descriptions", () => {
  for (const tag of ["#shorts", "#short", "#youtubeshorts", "#SHORTS", "#Short", "#YouTubeShorts"]) {
    for (const field of ["youtube_title", "youtube_description"]) {
      const value = field === "youtube_title" ? "My friend's parking " + tag : good.youtube_description.replace("#3dcomedy", tag);
      const r = lintCaptions({ ...good, [field]: value });
      assert.equal(r.ok, false, field + " " + tag);
      assert.ok(r.errors.some((e) => e.startsWith(field + ":") && e.includes(tag.toLowerCase())), JSON.stringify(r));
    }
  }
  for (const tags of ["", "#shorts", "#fyp", "#badparking #driveway #povcomedy #funnyanimation"]) {
    const r = lintCaptions({ ...good, youtube_description: "Inspired by @examplecreator. " + tags });
    assert.equal(r.ok, false, tags);
    assert.ok(r.errors.some((e) => e.startsWith("youtube_description:")), JSON.stringify(r));
  }
  for (const tags of ["#badparking", "#badparking #povcomedy", "#badparking #povcomedy #funnyanimation"]) {
    const r = lintCaptions({ ...good, youtube_description: "Inspired by @examplecreator. " + tags });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
  }
});

test("2026 Instagram and TikTok hashtag counts use the correct severity", () => {
  const base = { ...good, is_remake: false };
  const tags = ["#badparking", "#googletranslate", "#awkwardmoments", "#povcomedy", "#funnyanimation", "#drivethru"];
  const caption = (n) => "my friend parked here " + tags.slice(0, n).join(" ");
  for (const n of [0, 1, 2]) {
    const r = lintCaptions({ ...base, instagram: caption(n) });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.ok(r.warnings.some((w) => /instagram.*hashtags/.test(w)));
    assert.equal(lintCaptions({ ...base, tiktok: caption(n) }).ok, false);
  }
  for (const n of [3, 4, 5]) {
    const ig = lintCaptions({ ...base, instagram: caption(n) });
    const tt = lintCaptions({ ...base, tiktok: caption(n) });
    assert.equal(ig.ok, true);
    assert.equal(tt.ok, true);
    assert.equal(tt.warnings.some((w) => /tiktok.*5 specific/.test(w)), n < 5);
  }
  assert.equal(lintCaptions({ ...base, instagram: caption(6) }).ok, false);
  assert.equal(lintCaptions({ ...base, tiktok: caption(6) }).ok, false);
});

function coverFixture() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "threejs-shorts-cover-test-"));
  const cli = path.join(ENGINE, "tools", "export_cover.mjs");
  const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 60000 });
  const py = (code, ...args) => {
    const r = spawnSync(findPython(), ["-c", code, ...args], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  return { tmp, run, py };
}

function makeTestVideo(tmp, name, dark = false, black = false) {
  const video = path.join(tmp, name + ".mp4");
  const filter = black ? "color=c=black:s=270x480:r=10:d=9" :
    "testsrc2=s=270x480:r=10:d=9" + (dark ? ",lutyuv=y=16+(val-16)*0.22:u=128+(val-128)*0.3:v=128+(val-128)*0.3" : "");
  const r = spawnSync("ffmpeg", [
    "-v", "error", "-nostdin", "-f", "lavfi", "-i", filter,
    "-c:v", "libx264", "-preset", "ultrafast", "-threads", "1", "-pix_fmt", "yuv420p", video,
  ], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return video;
}

test("cover exporter creates validated sRGB JPEGs from clean MP4 frames", () => {
  const { tmp, run, py } = coverFixture();
  try {
    const video = makeTestVideo(tmp, "bright");
    const timeline = path.join(tmp, "timeline.json");
    fs.writeFileSync(timeline, JSON.stringify({
      duration: 9,
      shots: [{ name: "establishing_wide", t0: 0, t1: 9 }],
      captions: [
        { text: "Hello there", start: 0, end: 3, line: "1", phrase: true },
        { text: "Look here", start: 4, end: 9, line: "2", phrase: true },
      ],
    }));
    const before = fs.readFileSync(video);
    const out = path.join(tmp, "cover.jpg");
    const auto = run(["--mp4", video, "--out", out]);
    assert.equal(auto.status, 0, auto.stderr);
    const report = JSON.parse(auto.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.format, "JPEG");
    assert.equal(report.width, 1080);
    assert.equal(report.height, 1920);
    assert.match(report.color_profile, /sRGB/i);
    assert.equal(report.quality, 92);
    assert.ok(report.bytes < 8_000_000);
    assert.ok(report.timestamp >= 3 && report.timestamp < 4, String(report.timestamp));
    assert.equal(report.brightened, false);
    assert.equal(validateCover(out).ok, true);
    assert.equal(run(["--validate", out]).status, 0);

    const rejected = path.join(tmp, "rejected.jpg");
    const bad = run(["--mp4", video, "--t", "1", "--out", rejected]);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /subtitles/);
    assert.equal(fs.existsSync(rejected), false);

    const explicit = run(["--mp4", video, "--t", "3.5", "--out", out, "--text", "3 AM DRIVE-THRU"]);
    assert.equal(explicit.status, 0, explicit.stderr);
    assert.equal(JSON.parse(explicit.stdout).timestamp, 3.5);

    const saved = fs.readFileSync(out);
    const overwrite = run(["--mp4", video, "--out", video]);
    assert.notEqual(overwrite.status, 0);
    assert.deepEqual(fs.readFileSync(video), before);

    py(String.raw`
from PIL import Image, ImageCms
import sys, os
d = sys.argv[1]
icc = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
im = Image.open(os.path.join(d, "cover.jpg")).convert("RGB")
im.save(os.path.join(d, "no-icc.jpg"), "JPEG")
im.resize((540, 960)).save(os.path.join(d, "small.jpg"), "JPEG", icc_profile=icc)
im.save(os.path.join(d, "fake.jpg"), "PNG", icc_profile=icc)
Image.new("RGB", (1080, 1920), "black").save(os.path.join(d, "black.jpg"), "JPEG", icc_profile=icc)
with open(os.path.join(d, "large.jpg"), "wb") as f:
    f.write(open(os.path.join(d, "cover.jpg"), "rb").read())
    f.truncate(8_000_000)
`, tmp);
    for (const [name, pattern] of [
      ["no-icc.jpg", /sRGB/],
      ["small.jpg", /1080x1920/],
      ["fake.jpg", /JPEG/],
      ["black.jpg", /black/],
      ["large.jpg", /8 MB/],
      ["missing.jpg", /Cannot read/],
    ]) {
      const file = path.join(tmp, name);
      const r = validateCover(file);
      assert.equal(r.ok, false, name);
      assert.ok(r.errors.some((e) => pattern.test(e)), name + ": " + JSON.stringify(r.errors));
      assert.equal(run(["--validate", file]).status, 1, name);
    }
    assert.deepEqual(fs.readFileSync(out), saved);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("cover exporter brightens dark scenes and rejects black or fully subtitled videos", () => {
  const { tmp, run } = coverFixture();
  try {
    const dark = makeTestVideo(tmp, "dark", true);
    const timeline = path.join(tmp, "timeline.json");
    const tl = { duration: 9, captions: [] };
    fs.writeFileSync(timeline, JSON.stringify(tl));
    const out = path.join(tmp, "dark-cover.jpg");

    const auto = run(["--mp4", dark, "--t", "2.5", "--out", out]);
    assert.equal(auto.status, 0, auto.stderr);
    const a = JSON.parse(auto.stdout);
    assert.equal(a.brightened, true);
    assert.ok(a.luminance.median > a.original_median);
    assert.ok(a.luminance.clipped < 0.05);

    const off = run(["--mp4", dark, "--t", "2.5", "--out", out, "--no-brighten"]);
    assert.equal(off.status, 0, off.stderr);
    assert.equal(JSON.parse(off.stdout).brightened, false);

    const forced = run(["--mp4", dark, "--t", "2.5", "--out", out, "--brighten", "force"]);
    assert.equal(forced.status, 0, forced.stderr);
    assert.equal(JSON.parse(forced.stdout).brightened, true);

    const saved = fs.readFileSync(out);
    const black = makeTestVideo(tmp, "black", false, true);
    const b = run(["--mp4", black, "--out", out]);
    assert.notEqual(b.status, 0);
    assert.deepEqual(fs.readFileSync(out), saved, "failed export preserves the previous cover");

    fs.writeFileSync(timeline, JSON.stringify({
      duration: 9, captions: [{ text: "Always visible", start: 0, end: 9, phrase: true }],
    }));
    const subtitled = run(["--mp4", dark, "--out", path.join(tmp, "none.jpg")]);
    assert.notEqual(subtitled.status, 0);
    assert.match(subtitled.stderr, /No subtitle-free/);

    fs.unlinkSync(timeline);
    const unknown = run(["--mp4", dark, "--out", path.join(tmp, "unknown.jpg")]);
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /No subtitle timeline/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("cover mode suppresses engine subtitles without changing normal caption rendering", () => {
  const input = words("Hello there", { start: 1 });
  const normal = mockContext();
  assert.ok(drawCaption(normal, 1.1, input));
  assert.ok(normal.calls.some((c) => c.type === "fill"));
  globalThis.window = { __threejsShortsCover: true };
  try {
    const clean = mockContext();
    assert.equal(drawCaption(clean, 1.1, input), null);
    assert.equal(clean.calls.length, 0);
  } finally {
    delete globalThis.window;
  }
  const restored = mockContext();
  assert.ok(drawCaption(restored, 1.1, input));
});

test("post-caption linter accepts additional banned hashtags", () => {
  const data = { ...good, is_remake: false };
  const r = lintCaptions(data, { bannedHashtags: ["badparking"] });
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes("#badparking")));
  const cli = spawnSync(process.execPath, [path.join(ENGINE, "tools", "lint_captions.mjs"),
    "--json", JSON.stringify(data), "--ban-hashtag", "#badparking"], { encoding: "utf8" });
  assert.equal(cli.status, 1);
});
