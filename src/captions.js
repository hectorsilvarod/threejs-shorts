// Phrase subtitles with speaker colors.
// Coordinates are native 1080x1920 pixels.

export const CAPTION_VERSION = "2.1";
export const CAPTION_STYLE = Object.freeze({
  fontSize: 88,
  minFontSize: 76,
  outline: 13,
  x: 540,
  y: 1160,
  maxWidth: 660,
  minDuration: 0.30,
  pause: 0.25,
});
export const CAPTION_SAFE_ZONE = Object.freeze({ left: 210, right: 870, top: 288, bottom: 1248 });
export const CAPTION_HALF_HEIGHT = 88;
export const SPEAKER_COLORS = Object.freeze({
  main: "#FFFFFF",
  speaker2: "#FFD84D",
  speaker3: "#5CE1E6",
  speaker4: "#B8F36B",
  device: "#FFB3E6",
});

const GLYPHS = {" ":0.3,"!":0.314,"\"":0.489,"#":0.74,"$":0.657,"%":0.917,"&":0.777,"'":0.254,"(":0.381,")":0.381,"*":0.473,"+":0.62,",":0.304,"-":0.39,".":0.304,"/":0.44,"0":0.692,"1":0.418,"2":0.608,"3":0.614,"4":0.712,"5":0.619,"6":0.661,"7":0.645,"8":0.678,"9":0.661,":":0.304,";":0.304,"<":0.62,"=":0.62,">":0.62,"?":0.606,"@":1.037,"A":0.806,"B":0.773,"C":0.737,"D":0.826,"E":0.673,"F":0.644,"G":0.769,"H":0.804,"I":0.35,"J":0.574,"K":0.765,"L":0.617,"M":0.954,"N":0.804,"O":0.848,"P":0.743,"Q":0.848,"R":0.745,"S":0.657,"T":0.654,"U":0.784,"V":0.786,"W":1.206,"X":0.762,"Y":0.71,"Z":0.687,"[":0.41,"\\":0.44,"]":0.41,"^":0.62,"_":0.5,"`":0.6,"a":0.639,"b":0.7,"c":0.615,"d":0.705,"e":0.653,"f":0.426,"g":0.711,"h":0.702,"i":0.326,"j":0.334,"k":0.701,"l":0.326,"m":1.04,"n":0.702,"o":0.678,"p":0.7,"q":0.7,"r":0.456,"s":0.565,"t":0.46,"u":0.698,"v":0.644,"w":0.977,"x":0.645,"y":0.644,"z":0.57,"{":0.438,"|":0.32,"}":0.438,"~":0.62,"¡":0.314,"¿":0.606,"á":0.639,"é":0.653,"í":0.326,"ó":0.678,"ú":0.698,"ü":0.698,"ñ":0.702,"Á":0.806,"É":0.673,"Í":0.35,"Ó":0.848,"Ú":0.784,"Ü":0.784,"Ñ":0.804,"…":0.922,"—":1.0,"–":0.5,"“":0.594,"”":0.594,"‘":0.304,"’":0.304};
const DANGLING = new Set(["a", "an", "the", "to", "of", "in", "at", "on", "for"]);
const MAIN = new Set(["", "narrator", "main", "default", "protagonist", "me", "speaker1"]);
const DEVICES = new Set(["phone", "device", "speakerphone", "pa", "translate", "googletranslate"]);
const EPS = 1e-6;

export function normalizeSpeaker(s) {
  return String(s ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

export function speakerColorMap(captions = []) {
  const map = new Map();
  const palette = [SPEAKER_COLORS.speaker2, SPEAKER_COLORS.speaker3, SPEAKER_COLORS.speaker4];
  const explicit = { speaker2: palette[0], speaker3: palette[1], speaker4: palette[2] };
  const reserved = new Set();
  for (const c of captions || []) {
    const k = normalizeSpeaker(c.speaker);
    if (explicit[k]) reserved.add(explicit[k]);
  }
  let named = 0;
  for (const c of captions || []) {
    const k = normalizeSpeaker(c.speaker);
    if (map.has(k)) continue;
    if (MAIN.has(k)) map.set(k, SPEAKER_COLORS.main);
    else if (DEVICES.has(k)) map.set(k, SPEAKER_COLORS.device);
    else if (explicit[k]) map.set(k, explicit[k]);
    else {
      const available = palette.filter((p) => !reserved.has(p));
      const choices = available.length ? available : palette;
      map.set(k, choices[named++ % choices.length]);
    }
  }
  return map;
}

export function speakerColor(speaker, captions = []) {
  const k = normalizeSpeaker(speaker);
  if (MAIN.has(k)) return SPEAKER_COLORS.main;
  if (DEVICES.has(k)) return SPEAKER_COLORS.device;
  const map = speakerColorMap(captions);
  if (map.has(k)) return map.get(k);
  return speakerColorMap([...(captions || []), { speaker }]).get(k);
}

/** Remove ordinary commas and periods while retaining expressive punctuation. */
export function cleanCaptionText(text) {
  return String(text ?? "")
    .replace(/\.{3,}|…+/g, "\u0000")
    .replace(/[.,]/g, (ch, i, s) => {
      if (/\d/.test(s[i - 1] || "") && /\d/.test(s[i + 1] || "")) return ch;
      return "";
    })
    .replace(/\u0000/g, "...")
    .replace(/[—–]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasBreak(text) {
  return /(?:[.,!?;:…—–]+)[\"'”’»)\]]*$/.test(String(text || "").trim());
}

function bare(text) {
  return String(text || "").toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
}

function dangling(text) {
  return DANGLING.has(bare(text));
}

export function resolveCaptionY(c = {}, override = undefined) {
  let y = override;
  if (y === undefined || y === null) y = c.caption_y ?? c.captionY ?? c.y ?? CAPTION_STYLE.y;
  if (y === "up") y = 630;
  if (typeof y !== "number" || !Number.isFinite(y)) {
    throw new Error("Invalid subtitle position: " + String(y));
  }
  if (y === CAPTION_STYLE.y || (y >= 560 && y <= 700)) return y;
  throw new Error("Unsafe subtitle position y=" + y + ": use 1160 or an upward override between 560 and 700 (never below 1248).");
}

export function captionBox(y = CAPTION_STYLE.y) {
  const cy = resolveCaptionY({}, y);
  return {
    left: CAPTION_SAFE_ZONE.left,
    right: CAPTION_SAFE_ZONE.right,
    top: cy - CAPTION_HALF_HEIGHT,
    bottom: cy + CAPTION_HALF_HEIGHT,
    x: 540,
    y: cy,
    width: 660,
    height: CAPTION_HALF_HEIGHT * 2,
  };
}

export function estimateTextWidth(text, size = 88) {
  let units = 0;
  for (const ch of String(text || "")) units += GLYPHS[ch] ?? 0.75;
  return units * size;
}

function fontFor(size) {
  return "900 " + size + "px Montserrat, sans-serif";
}

function outlineFor(size) {
  return CAPTION_STYLE.outline * size / CAPTION_STYLE.fontSize;
}

function emphasisScale(c) {
  if (!c || !c.punchline) return 1;
  return c.emphasis === true || c.punchline_emphasis === true || c.scale === 1.05 ? 1.05 : 1;
}

function measure(ctx, text, size, scale = 1) {
  const outline = outlineFor(size);
  if (!ctx) {
    const w = estimateTextWidth(text, size);
    return {
      left: -w / 2 * scale - outline / 2 * scale,
      right: w / 2 * scale + outline / 2 * scale,
      top: -size * 0.56 * scale - outline / 2 * scale,
      bottom: size * 0.58 * scale + outline / 2 * scale,
      outline,
    };
  }
  ctx.font = fontFor(size);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const m = ctx.measureText(text);
  const half = (m.width || 0) / 2;
  const l = Math.max(half, Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : half);
  const r = Math.max(half, Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : half);
  const a = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : size * 0.56;
  const d = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : size * 0.58;
  const o = outline / 2;
  return {
    left: -(l + o) * scale,
    right: (r + o) * scale,
    top: -(a + o) * scale,
    bottom: (d + o) * scale,
    outline,
  };
}

// The soft shadow spreads slightly beyond the outline. Reserve room for it.
const SHADOW_SIDE = 8;

function fitText(ctx, text, scale = 1) {
  for (let size = CAPTION_STYLE.fontSize; size >= CAPTION_STYLE.minFontSize; size--) {
    const m = measure(ctx, text, size, scale);
    const left = 540 + m.left - SHADOW_SIDE;
    const right = 540 + m.right + SHADOW_SIDE;
    if (left >= CAPTION_SAFE_ZONE.left - EPS && right <= CAPTION_SAFE_ZONE.right + EPS) {
      return { size, ...m, fits: true };
    }
  }
  return { size: CAPTION_STYLE.minFontSize, ...measure(ctx, text, CAPTION_STYLE.minFontSize, scale), fits: false };
}

function wordEnd(w) {
  return Number.isFinite(w.speech_end) ? w.speech_end : w.end;
}

function positionKey(w) {
  return w.caption_y ?? w.captionY ?? w.y ?? null;
}

function sameLine(a, b) {
  return a.line === undefined || b.line === undefined || a.line === b.line;
}

function boundary(a, b) {
  if (normalizeSpeaker(a.speaker) !== normalizeSpeaker(b.speaker)) return true;
  if (!sameLine(a, b)) return true;
  if (a.break_after || hasBreak(a.source ?? a.text)) return true;
  if (/^[¡¿]/.test(String(b.text || ""))) return true;
  if (b.start - wordEnd(a) >= CAPTION_STYLE.pause - EPS) return true;
  if (positionKey(a) !== positionKey(b)) return true;
  if (a.isolate || b.isolate) return true;
  return false;
}

function expandWords(captions) {
  const words = [];
  for (const c of captions || []) {
    const raw = String(c.source ?? c.text ?? "").trim();
    if (!raw) continue;
    const parts = raw.replace(/([—–]+)\s*/g, "$1 ").split(/\s+/).filter(Boolean);
    // Attach standalone punctuation to a neighboring word.
    const tokens = [];
    let prefix = "";
    for (const p of parts) {
      if (/^[¡¿]+$/.test(p)) { prefix += p; continue; }
      if (/^[^\p{L}\p{N}$]+$/u.test(p) && tokens.length) {
        tokens[tokens.length - 1] += p;
        continue;
      }
      tokens.push(prefix + p);
      prefix = "";
    }
    if (prefix) {
      if (tokens.length) tokens[tokens.length - 1] += prefix;
      else tokens.push(prefix);
    }
    const start = Number(c.start);
    const end = Number(wordEnd(c));
    const weights = tokens.map((t) => Math.max(1, bare(t).length));
    const total = weights.reduce((a, b) => a + b, 0);
    let cursor = start;
    tokens.forEach((t, i) => {
      const next = i === tokens.length - 1 ? end : cursor + (end - start) * weights[i] / total;
      const display = cleanCaptionText(t);
      if (display) {
        words.push({
          ...c,
          text: display,
          source: t,
          start: cursor,
          end: i === tokens.length - 1 ? Number(c.end) : next,
          speech_end: next,
          break_after: hasBreak(t) || (i === tokens.length - 1 && !!c.break_after),
        });
      } else if (words.length && hasBreak(t)) {
        words[words.length - 1].break_after = true;
      }
      cursor = next;
    });
  }
  return words;
}

function makePhrase(words, colors) {
  const first = words[0];
  const last = words[words.length - 1];
  const p = {
    text: words.map((w) => w.text).join(" "),
    start: first.start,
    end: wordEnd(last),
    speech_end: wordEnd(last),
    speaker: first.speaker ?? "narrator",
    color: colors.get(normalizeSpeaker(first.speaker)) || SPEAKER_COLORS.main,
    phrase: true,
    words: words.map((w) => ({ text: w.text, start: w.start, end: wordEnd(w), speaker: w.speaker ?? "narrator" })),
  };
  if (first.line !== undefined) p.line = first.line;
  if (first.y !== undefined && first.y !== null) p.y = first.y;
  if (first.caption_y !== undefined && first.caption_y !== null) p.caption_y = first.caption_y;
  if (first.captionY !== undefined && first.captionY !== null) p.captionY = first.captionY;
  if (first.x !== undefined) p.x = first.x;
  if (first.bounds) p.bounds = first.bounds;
  if (first.translated) p.translated = true;
  if (last.punchline === true || words.some((w) => w.isolate && w.punchline === true)) {
    p.punchline = true;
    if (words.some((w) => w.emphasis === true || w.punchline_emphasis === true || w.scale === 1.05)) p.emphasis = true;
  }
  return p;
}

function isLongWord(w, ctx) {
  return bare(w.text).length >= 11 || !fitText(ctx, w.text, 1).fits ||
    estimateTextWidth(w.text, 88) > 430;
}

/**
 * Group timed words into stable one-line phrases.
 * Pass a canvas context to measure with the actual Montserrat font.
 */
export function buildCaptionPhrases(captions, options = {}) {
  if (!captions || !captions.length) return [];
  if (Array.isArray(captions) === false && captions.captions) {
    options = { ...options, shots: options.shots ?? captions.shots };
    captions = captions.captions;
  }
  const ctx = options.ctx || null;
  const colors = speakerColorMap(captions);

  if (captions.every((c) => c.phrase === true)) {
    return captions.map((c) => {
      const p = { ...c, text: cleanCaptionText(c.text), color: colors.get(normalizeSpeaker(c.speaker)) || SPEAKER_COLORS.main };
      delete p.swear;
      return p;
    });
  }

  const words = expandWords(captions);
  if (!words.length) return [];

  // A punchline applies to the final phrase of its line. Word-level punchlines
  // that differ from their neighbors are isolated as their own caption.
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w.punchline !== true) continue;
    const prev = words[i - 1], next = words[i + 1];
    const prevSame = prev && sameLine(prev, w) && normalizeSpeaker(prev.speaker) === normalizeSpeaker(w.speaker);
    const nextSame = next && sameLine(next, w) && normalizeSpeaker(next.speaker) === normalizeSpeaker(w.speaker);
    if (w.punchline_single === true) w.isolate = true;
    else if (w.punchline_line === true) {
      // Keep line-level punchlines grouped; only the final phrase is marked.
    } else if (!(prevSame && prev.punchline) && !(nextSame && next.punchline)) {
      w.isolate = true;
    }
  }

  const segments = [];
  let seg = [words[0]];
  for (let i = 1; i < words.length; i++) {
    if (boundary(words[i - 1], words[i])) {
      segments.push(seg);
      seg = [];
    }
    seg.push(words[i]);
  }
  segments.push(seg);

  const phrases = [];
  for (const s of segments) {
    const n = s.length;
    const best = Array(n + 1).fill(Infinity);
    const choice = Array(n + 1).fill(-1);
    best[n] = 0;
    for (let i = n - 1; i >= 0; i--) {
      for (let len = 1; len <= 3 && i + len <= n; len++) {
        const j = i + len;
        const part = s.slice(i, j);
        const text = part.map((w) => w.text).join(" ");
        const dur = wordEnd(part[len - 1]) - part[0].start;
        let cost = 2;
        if (len === 1) {
          if (n === 1) cost = 0;
          else if (part[0].isolate || part[0].punchline_single) cost = 0;
          else if (isLongWord(part[0], ctx)) cost = 3;
          else cost = 100;
        }
        if (j < n && dangling(part[len - 1].text)) cost += 120;
        const scale = part[len - 1].punchline && part.some((w) => w.emphasis || w.punchline_emphasis || w.scale === 1.05) ? 1.05 : 1;
        const fit = fitText(ctx, text, scale);
        if (!fit.fits) cost += len === 1 ? 200 : 1000;
        else if (fit.size < 88) cost += (88 - fit.size) * 0.18;
        if (dur > 1.0) cost += (dur - 1.0) * 30 + 4;
        if (dur < 0.4) cost += (0.4 - dur) * 18;
        if (dur < 0.3) cost += (0.3 - dur) * 60 + 8;
        // Keep written times such as "3 AM" together.
        if (j < n && /^\d{1,2}(?::\d{2})?$/.test(part[len - 1].text) && /^(AM|PM|A\.M\.|P\.M\.)$/i.test(s[j].text)) cost += 25;
        // Prefer starting a new phrase before conjunctions when otherwise equal.
        if (j < n && /^(and|but|or|because|while|so)$/.test(bare(s[j].text))) cost -= 0.35;
        if (cost + best[j] < best[i] - EPS) {
          best[i] = cost + best[j];
          choice[i] = j;
        }
      }
    }
    for (let i = 0; i < n; ) {
      const j = choice[i] > i ? choice[i] : i + 1;
      phrases.push(makePhrase(s.slice(i, j), colors));
      i = j;
    }
  }

  if (phrases.length && phrases[0].start >= 0 && phrases[0].start <= 0.3 + EPS) phrases[0].start = 0;

  for (let i = 0; i < phrases.length; i++) {
    const p = phrases[i];
    const next = phrases[i + 1];
    const limit = next ? next.start : Infinity;
    if (p.punchline) {
      p.end = Math.min(limit, p.speech_end + 0.5);
    } else {
      // Bridge tiny gaps within continuous speech to avoid flicker.
      if (next && sameLine(p, next) && normalizeSpeaker(p.speaker) === normalizeSpeaker(next.speaker) &&
          next.start - p.end < CAPTION_STYLE.pause) {
        p.end = next.start;
      } else {
        p.end = Math.min(limit, p.end + 0.10);
      }
      // Give short phrases a readable minimum without overlapping the next one.
      if (p.end - p.start < 0.4) {
        p.end = Math.max(p.end, Math.min(limit, p.start + 0.4));
      }
    }
    if (p.end > limit) p.end = limit;
  }

  // If a short phrase cannot extend forward, borrow a little time from silence
  // before it, or move the boundary with an adjacent phrase of the same speaker.
  for (let i = 0; i < phrases.length; i++) {
    const p = phrases[i];
    if (p.punchline || p.end - p.start >= CAPTION_STYLE.minDuration - EPS) continue;
    const need = CAPTION_STYLE.minDuration - (p.end - p.start);
    const prev = phrases[i - 1];
    const floor = prev ? prev.end : 0;
    const available = Math.max(0, p.start - floor);
    const take = Math.min(need, available);
    p.start -= take;
    if (p.end - p.start >= CAPTION_STYLE.minDuration - EPS) continue;

    const next = phrases[i + 1];
    if (next && sameLine(p, next) && normalizeSpeaker(p.speaker) === normalizeSpeaker(next.speaker)) {
      const deficit = CAPTION_STYLE.minDuration - (p.end - p.start);
      const spare = Math.max(0, next.end - next.start - CAPTION_STYLE.minDuration);
      const shift = Math.min(deficit, spare);
      if (shift > 0 && Math.abs(next.start - p.end) < 0.001) {
        p.end += shift;
        next.start += shift;
      }
    }
    if (p.end - p.start >= CAPTION_STYLE.minDuration - EPS) continue;
    if (prev && sameLine(prev, p) && normalizeSpeaker(prev.speaker) === normalizeSpeaker(p.speaker) && !prev.punchline) {
      const deficit = CAPTION_STYLE.minDuration - (p.end - p.start);
      const spare = Math.max(0, prev.end - prev.start - CAPTION_STYLE.minDuration);
      const shift = Math.min(deficit, spare);
      if (shift > 0 && Math.abs(p.start - prev.end) < 0.001) {
        p.start -= shift;
        prev.end -= shift;
      }
    }
  }

  for (const p of phrases) {
    p.start = +p.start.toFixed(3);
    p.end = +p.end.toFixed(3);
    p.speech_end = +p.speech_end.toFixed(3);
  }
  return phrases;
}

function shotOverride(shots, t) {
  if (!shots || !shots.length) return undefined;
  for (const s of shots) {
    if (t >= s.t0 && t < s.t1) {
      const y = s.caption_y ?? s.captionY ?? s.caption?.y;
      if (y !== undefined && y !== null) return y;
      return undefined;
    }
  }
  return undefined;
}

// Extremely long individual words are shown as consecutive fragments rather
// than shrinking below 76px or crossing the safe-zone edges.
function fragmentWord(ctx, word, scale = 1) {
  if (fitText(ctx, word, scale).fits) return [word];
  const hyphenParts = word.match(/[^-]+-+|[^-]+$/g) || [word];
  if (hyphenParts.length > 1) {
    const out = [];
    let current = "";
    for (const h of hyphenParts) {
      if (current && fitText(ctx, current + h, scale).fits) current += h;
      else {
        if (current) out.push(current);
        current = h;
      }
    }
    if (current) out.push(current);
    return out.flatMap((x) => fitText(ctx, x, scale).fits ? [x] : fragmentWord(ctx, x, scale));
  }
  const chars = Array.from(word);
  if (chars.length < 2) throw new Error('Subtitle "' + word + '" cannot fit within 660px.');
  // Choose a balanced split.
  let best = null;
  for (let k = 1; k < chars.length; k++) {
    const a = chars.slice(0, k).join("") + "-";
    const b = chars.slice(k).join("");
    const fa = fitText(ctx, a, scale).fits;
    const fb = fitText(ctx, b, scale).fits;
    const score = (fa ? 0 : 10000) + (fb ? 0 : 1000) + Math.abs(a.length - b.length);
    if (!best || score < best.score) best = { a, b, score };
  }
  return [...fragmentWord(ctx, best.a, scale), ...fragmentWord(ctx, best.b, scale)];
}

function splitForWidth(ctx, p, t) {
  const scale = emphasisScale(p);
  const fit = fitText(ctx, p.text, scale);
  if (fit.fits) return { ...p, layout: fit };
  const originalTokens = p.text.split(/\s+/);
  if (originalTokens.some((w) => !fitText(ctx, w, scale).fits)) {
    const expanded = [];
    const timed = Array.isArray(p.words) && p.words.length === originalTokens.length;
    originalTokens.forEach((w, i) => {
      const start = timed ? (i === 0 ? p.start : p.words[i].start) : p.start + (p.end - p.start) * i / originalTokens.length;
      const end = timed ? (i === originalTokens.length - 1 ? p.end : p.words[i + 1].start) : p.start + (p.end - p.start) * (i + 1) / originalTokens.length;
      const fragments = fragmentWord(ctx, w, scale);
      fragments.forEach((f, k) => expanded.push({
        text: f,
        start: start + (end - start) * k / fragments.length,
        end: start + (end - start) * (k + 1) / fragments.length,
        speaker: p.speaker,
      }));
    });
    // Each oversized fragment is isolated; surrounding words remain grouped
    // through a recursive split when they themselves fit.
    const parts = [];
    let pending = [];
    const flush = () => {
      if (!pending.length) return;
      const sub = { ...p, text: pending.map((w) => w.text).join(" "), words: pending,
        start: pending[0].start, end: pending[pending.length - 1].end };
      const result = splitForWidth(ctx, sub, undefined);
      parts.push(...(Array.isArray(result) ? result : [result]));
      pending = [];
    };
    for (const w of expanded) {
      if (originalTokens.includes(w.text)) pending.push(w);
      else {
        flush();
        parts.push({ ...p, text: w.text, words: [w], start: w.start, end: w.end, layout: fitText(ctx, w.text, scale) });
      }
    }
    flush();
    if (t === undefined) return parts;
    return parts.find((q) => t >= q.start && t < q.end) || parts[parts.length - 1];
  }
  const tokens = originalTokens;

  // Partition into the smallest practical sequence of fitting groups.
  const groups = [];
  let i = 0;
  while (i < tokens.length) {
    let best = 0;
    for (let len = tokens.length - i; len >= 1; len--) {
      const text = tokens.slice(i, i + len).join(" ");
      if (fitText(ctx, text, scale).fits) {
        if (!best) best = len;
        if (i + len === tokens.length || !dangling(tokens[i + len - 1])) {
          best = len;
          break;
        }
      }
    }
    if (!best) throw new Error('Subtitle word "' + tokens[i] + '" cannot fit within 660px at the minimum font size of 76px.');
    groups.push({ from: i, to: i + best });
    i += best;
  }

  const timed = Array.isArray(p.words) && p.words.length === tokens.length;
  const parts = groups.map((g, k) => {
    let start, end;
    if (timed) {
      start = k === 0 ? p.start : p.words[g.from].start;
      end = k === groups.length - 1 ? p.end : p.words[groups[k + 1].from].start;
    } else {
      start = p.start + (p.end - p.start) * g.from / tokens.length;
      end = p.start + (p.end - p.start) * g.to / tokens.length;
    }
    const text = tokens.slice(g.from, g.to).join(" ");
    return { ...p, text, start, end, layout: fitText(ctx, text, scale) };
  });
  if (t === undefined) return parts;
  return parts.find((q) => t >= q.start && t < q.end) || parts[parts.length - 1];
}

const cache = new WeakMap();

function prepared(ctx, captions) {
  if (!captions || typeof captions !== "object") return [];
  const key = JSON.stringify(captions);
  const hit = cache.get(captions);
  if (hit && hit.key === key) return hit.phrases;
  const phrases = buildCaptionPhrases(captions, { ctx });
  cache.set(captions, { key, phrases });
  return phrases;
}

/** Return the exact layout that drawCaption would use, without drawing. */
export function layoutCaption(ctx, p, options = {}) {
  const y = resolveCaptionY(p, options.y);
  if (p.x !== undefined && p.x !== 540) throw new Error("Unsafe subtitle position x=" + p.x + ": subtitles must be centered at x=540.");
  const scale = emphasisScale(p);
  const layout = fitText(ctx, p.text, scale);
  if (!layout.fits) throw new Error('Subtitle "' + p.text + '" cannot fit within 660px at the minimum font size of 76px.');
  const bounds = {
    left: 540 + layout.left - SHADOW_SIDE,
    right: 540 + layout.right + SHADOW_SIDE,
    top: y + layout.top - SHADOW_SIDE,
    bottom: y + layout.bottom + 4 + SHADOW_SIDE,
  };
  if (bounds.left < CAPTION_SAFE_ZONE.left - EPS || bounds.right > CAPTION_SAFE_ZONE.right + EPS ||
      bounds.top < CAPTION_SAFE_ZONE.top - EPS || bounds.bottom > CAPTION_SAFE_ZONE.bottom + EPS) {
    throw new Error('Subtitle "' + p.text + '" falls outside the universal safe zone.');
  }
  return { x: 540, y, size: layout.size, outline: layout.outline, scale, bounds };
}

export function drawCaption(ctx, t, captions, width = 1080, height = 1920, options = {}) {
  ctx.clearRect(0, 0, width, height);
  if (typeof window !== "undefined" && window.__threejsShortsCover) return null;
  if (!captions) return null;
  if (!Array.isArray(captions) && captions.captions) {
    options = { ...options, shots: options.shots ?? captions.shots };
    captions = captions.captions;
  }
  if (!captions.length) return null;
  const phrases = prepared(ctx, captions);
  let cur = null;
  for (const c of phrases) if (t >= c.start && t < c.end) cur = c;
  if (!cur) return null;

  let shots = options.shots;
  if (!shots && typeof window !== "undefined" && Array.isArray(window.__threejsShortsTimelines)) {
    const tracked = window.__threejsShortsTimelines.find((tl) => tl.captions === captions);
    if (tracked) shots = tracked.shots;
  }
  const override = options.y ?? options.caption_y ?? options.captionY ?? shotOverride(shots, t);
  // Validate the original position too, so an unsafe caption cannot be hidden by an override.
  resolveCaptionY(cur);
  const y = resolveCaptionY(cur, override);
  const part = splitForWidth(ctx, cur, t);
  const layout = layoutCaption(ctx, part, { y });

  ctx.save();
  try {
    if (width !== 1080 || height !== 1920) ctx.scale(width / 1080, height / 1920);
    ctx.translate(layout.x, layout.y);
    if (layout.scale !== 1) ctx.scale(layout.scale, layout.scale);
    ctx.font = fontFor(layout.size);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    ctx.lineWidth = layout.outline;
    ctx.strokeStyle = "#000000";
    ctx.fillStyle = part.color || speakerColor(part.speaker, captions);

    // Draw one combined shadow pass, then the crisp outline and fill.
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4 * (height / 1920);
    ctx.shadowBlur = 8 * (width / 1080);
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.strokeText(part.text, 0, 0);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeText(part.text, 0, 0);
    ctx.fillText(part.text, 0, 0);
  } finally {
    ctx.restore();
  }
  return { ...cur, text: part.text, start: part.start, end: part.end, y: layout.y, fontSize: layout.size, bounds: layout.bounds };
}

/** Expand phrases into the actual pieces rendered after width-based splitting. */
export function renderedCaptionPhrases(captions, options = {}) {
  const phrases = buildCaptionPhrases(captions, options);
  const out = [];
  for (const p of phrases) {
    const split = splitForWidth(options.ctx || null, p, undefined);
    if (Array.isArray(split)) out.push(...split.map(({ layout, ...rest }) => rest));
    else {
      const { layout, ...rest } = split;
      out.push(rest);
    }
  }
  return out;
}
