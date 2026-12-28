#!/usr/bin/env node
// threejs-shorts v2.1 post-caption linter.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const BANNED_OPENINGS = ["Imagine", "Have you ever", "Wait for it", "Tag a friend", "Nothing humbles you faster"];
export const BANNED_HASHTAGS = new Set([
  "#fyp", "#fypシ", "#foryou", "#foryoupage", "#viral", "#viralvideo",
  "#trending", "#explore", "#explorepage", "#reels", "#reelsinstagram",
  "#tiktok", "#funny", "#fun", "#lol", "#comedy", "#memes", "#pov",
  "#video",
]);
const YOUTUBE_SHORTS_TAGS = new Set(["#shorts", "#short", "#youtubeshorts"]);

function checkedHashtags(text) {
  const normalized = text.normalize("NFKC").replace(/[\u200B-\u200D\u2060\uFEFF]/g, "");
  return (normalized.match(/#[\p{L}\p{N}\p{M}_]+/gu) || []).map((t) => t.toLowerCase());
}
const HASHTAG = /(?<![\p{L}\p{N}_&])#[\p{L}\p{N}\p{M}_]+/gu;

const hashtags = (text) => text.match(HASHTAG) || [];
const charCount = (text) => Array.from(text).length;
const escapeRegex = (s) => Array.from(s, (ch) => ("\\^$.*+?()[]{}|".includes(ch) ? "\\" + ch : ch)).join("");

function withoutHashtags(text) {
  return text.replace(HASHTAG, "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function bannedOpening(text) {
  const normalized = text.normalize("NFKC").replace(/^[^\p{L}\p{N}]+/u, "").replace(/\s+/g, " ");
  for (const opening of BANNED_OPENINGS) {
    if (new RegExp("^" + escapeRegex(opening) + "(?![\\p{L}\\p{N}])", "iu").test(normalized)) return opening;
  }
  return null;
}

function countEmoji(text) {
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });
  let count = 0;
  for (const { segment } of segmenter.segment(text)) {
    if (/^[©®™]$/u.test(segment)) continue;
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(segment)) count++;
  }
  return count;
}

export function lintCaptions(data, options = {}) {
  const extra = options.bannedHashtags || [];
  const banned = new Set([...BANNED_HASHTAGS, ...extra.map((t) => {
    const v = String(t).trim().toLowerCase();
    return v.startsWith("#") ? v : "#" + v;
  })]);
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["Input must be a JSON object containing the post captions."], warnings };
  }
  for (const f of ["instagram", "tiktok", "youtube_title", "youtube_description"]) {
    if (typeof data[f] !== "string") errors.push(f + ": required field must be a string.");
  }
  if (data.is_remake !== undefined && typeof data.is_remake !== "boolean") {
    errors.push("is_remake: must be true or false.");
  }
  if (errors.length) return { ok: false, errors, warnings };

  const { instagram: ig, tiktok: tt, youtube_title: yt, youtube_description: yd } = data;
  for (const f of ["instagram", "tiktok", "youtube_title", "youtube_description"]) {
    for (const tag of new Set(checkedHashtags(data[f]))) {
      if (banned.has(tag)) errors.push(f + ": banned generic hashtag " + tag + ".");
    }
  }
  const igText = withoutHashtags(ig);
  const igLen = charCount(igText);
  if (!igText) errors.push("instagram: caption text is empty.");
  if (igLen > 125) errors.push("instagram: caption text is " + igLen + " characters excluding hashtags; maximum is 125.");
  else if (igLen > 80) warnings.push("instagram: caption text is " + igLen + " characters excluding hashtags; 80 or fewer is recommended.");

  const igTags = hashtags(ig);
  if (igTags.length > 5) errors.push("instagram: found " + igTags.length + " hashtags; use 3 to 5.");
  else if (igTags.length < 3) warnings.push("instagram: found " + igTags.length + " hashtags; 3 to 5 are recommended.");
  const igOpen = bannedOpening(ig);
  if (igOpen) errors.push('instagram: banned stock opening "' + igOpen + '".');
  const emoji = countEmoji(ig);
  if (emoji > 1) errors.push("instagram: found " + emoji + " emoji; maximum is 1.");

  const ttText = withoutHashtags(tt);
  const ttWords = ttText ? ttText.split(/\s+/).filter(Boolean) : [];
  if (!ttWords.length) errors.push("tiktok: caption text is empty.");
  if (ttWords.length > 30) errors.push("tiktok: caption has " + ttWords.length + " words excluding hashtags; maximum is 30.");
  const ttTags = hashtags(tt);
  if (ttTags.length < 3 || ttTags.length > 5) errors.push("tiktok: found " + ttTags.length + " hashtags; use 3 to 5.");
  else if (ttTags.length < 5) warnings.push("tiktok: found " + ttTags.length + " hashtags; 5 specific topic hashtags are recommended.");

  const titleLen = charCount(yt.trim());
  if (titleLen < 15 || titleLen > 50) errors.push("youtube_title: title is " + titleLen + " characters; use 15 to 50.");
  for (const f of ["youtube_title", "youtube_description"]) {
    for (const tag of new Set(checkedHashtags(data[f]))) {
      if (YOUTUBE_SHORTS_TAGS.has(tag)) errors.push(f + ": do not include " + tag + ".");
    }
  }
  const ytOpen = bannedOpening(yt);
  if (ytOpen) errors.push('youtube_title: banned stock opening "' + ytOpen + '".');

  const ydTags = hashtags(yd);
  const topicTags = ydTags.filter((tag) => {
    const t = tag.normalize("NFKC").toLowerCase();
    return !banned.has(t) && !YOUTUBE_SHORTS_TAGS.has(t);
  });
  if (ydTags.length > 3) errors.push("youtube_description: found " + ydTags.length + " hashtags; maximum is 3.");
  if (topicTags.length < 1) errors.push("youtube_description: requires 1 to 3 topic hashtags.");

  if (data.is_remake === true) {
    const handle = typeof data.source_handle === "string" ? data.source_handle.trim().replace(/^@/, "") : "";
    if (!handle || !/^[\p{L}\p{N}_.]+$/u.test(handle)) {
      errors.push("source_handle: remakes require a valid source creator handle.");
    } else {
      const credit = new RegExp("(?<![\\p{L}\\p{N}_.])@" + escapeRegex(handle) + "(?![\\p{L}\\p{N}_]|\\.[\\p{L}\\p{N}_])", "iu");
      for (const f of ["instagram", "tiktok", "youtube_description"]) {
        if (!credit.test(data[f])) errors.push(f + ": remake must credit source creator @" + handle + ".");
      }
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}


const USAGE = [
  "Usage:",
  "  node tools/lint_captions.mjs <captions.json>",
  "  node tools/lint_captions.mjs --json '<JSON object>'",
  "  node tools/lint_captions.mjs -                  (read JSON from stdin)",
  '  node tools/lint_captions.mjs --instagram "..." --tiktok "..." --youtube-title "..." --youtube-description "..." [--is-remake --source-handle @creator]',
  "",
  "Add --report-json to print the result as JSON.",
  "Add --ban-hashtag #tag to reject an additional hashtag (repeatable).",
].join("\n");

function parseArgs(args) {
  let file = null, json = null, reportJson = false;
  const bannedHashtags = [];
  const fields = {};
  const allowed = new Set(["instagram", "tiktok", "youtube_title", "youtube_description", "is_remake", "source_handle"]);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") return { help: true };
    if (a === "--report-json") { reportJson = true; continue; }
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const rawKey = eq >= 0 ? a.slice(2, eq) : a.slice(2);
      const key = rawKey.replace(/-/g, "_");
      let value = eq >= 0 ? a.slice(eq + 1) : undefined;
      if (key === "is_remake" && value === undefined) {
        value = (args[i + 1] === "true" || args[i + 1] === "false") ? args[++i] : "true";
      } else if (value === undefined) {
        if (i + 1 >= args.length) throw new Error("Missing value for --" + rawKey + ".");
        value = args[++i];
      }
      if (key === "ban_hashtag") {
      bannedHashtags.push(value);
    } else if (key === "json") {
        if (json !== null) throw new Error("--json may only be supplied once.");
        json = value;
      } else if (allowed.has(key)) {
        if (Object.hasOwn(fields, key)) throw new Error("Duplicate argument --" + rawKey + ".");
        if (key === "is_remake") {
          if (value !== "true" && value !== "false") throw new Error("--is-remake must be true or false.");
          fields[key] = value === "true";
        } else fields[key] = value;
      } else throw new Error("Unknown argument --" + rawKey + ".");
    } else if (a.startsWith("{")) {
      if (json !== null) throw new Error("Supply only one JSON input.");
      json = a;
    } else {
      if (file !== null) throw new Error("Unexpected argument: " + a);
      file = a;
    }
  }
  const modes = Number(file !== null) + Number(json !== null) + Number(Object.keys(fields).length > 0);
  if (modes !== 1) throw new Error("Supply exactly one input: a JSON file, a JSON object, or caption arguments.");
  let data;
  if (file !== null) data = JSON.parse(file === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(file, "utf8"));
  else if (json !== null) data = JSON.parse(json);
  else data = fields;
  return { data, reportJson, bannedHashtags };
}

function isMain() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.help) console.log(USAGE);
    else {
      const result = lintCaptions(parsed.data, { bannedHashtags: parsed.bannedHashtags });
      if (parsed.reportJson) console.log(JSON.stringify(result, null, 2));
      else {
        for (const w of result.warnings) console.error("WARNING: " + w);
        if (result.ok) console.log("PASS: post captions meet v2.1 rules.");
        else {
          console.error("FAIL: " + result.errors.length + " caption error(s):");
          for (const e of result.errors) console.error("- " + e);
        }
      }
      process.exitCode = result.ok ? 0 : 1;
    }
  } catch (e) {
    console.error("FAIL: " + e.message);
    console.error(USAGE);
    process.exitCode = 2;
  }
}
