#!/usr/bin/env python3
"""threejs-shorts free voice + comedy SFX mixer.

Uses edge-tts only (no paid APIs).
Episode script JSON:
{
  "lines": [
    {"id": "n01", "voice": "en-US-AndrewNeural", "rate": "+18%", "pitch": "+0Hz", "text": "...", "gap": 0.0,
     "speaker": "narrator"}
  ],
  "sfx": [
    {"name": "beep", "after": "n01", "gap": 0.05, "hold": 0.26}
  ]
}

Optional line fields (v2.1):
  speaker          narrator/main, speaker2, speaker3, speaker4, a character name,
                   or phone/device/speakerphone/pa/translate
  subtitle_text    displayed subtitle, e.g. English translation of Spanish speech
                   (aliases: translation, english, subtitle_en, english_translation)
  punchline        true: hold the final phrase up to 0.5 s into following silence
  punchline_words  zero-based word indices to show as isolated punchlines
  emphasis         true: render that punchline at a constant 1.05 scale
  caption_y        1160 (default) or 560-700 (upward override)

SFX names: beep, buzz, thud, rustle, footstep, gasp, sting.
Room tone is a quiet fluorescent hum. No music.
Master target: -14.0 LUFS, true peak <= -1.5 dBTP.
"""
import argparse, asyncio, json, os, subprocess, wave
import numpy as np

SR = 48000

def env_exp(n, decay):
    t = np.arange(n) / SR
    return np.exp(-t / decay)

def beep(dur=0.18, f=1950):
    n = int(dur * SR); t = np.arange(n) / SR
    x = 0.62 * np.sin(2 * np.pi * f * t) + 0.16 * np.sin(2 * np.pi * f * 2.01 * t)
    a = np.minimum(1, t / 0.003) * np.minimum(1, (dur - t) / 0.025)
    return (x * a).astype(np.float32)

def buzz(dur=0.62):
    n = int(dur * SR); t = np.arange(n) / SR
    x = np.sign(np.sin(2 * np.pi * 130 * t)) * 0.32
    x += 0.22 * np.sign(np.sin(2 * np.pi * 196 * t))
    gate = ((t * 16) % 1) < 0.7
    a = np.minimum(1, t / 0.004) * np.minimum(1, (dur - t) / 0.06)
    return (x * gate * a * 0.75).astype(np.float32)

def thud(dur=0.30):
    n = int(dur * SR); t = np.arange(n) / SR
    x = 0.95 * np.sin(2 * np.pi * 72 * t) * env_exp(n, 0.07)
    noise = np.random.default_rng(3).normal(0, 1, n) * env_exp(n, 0.02) * 0.22
    return (x + noise).astype(np.float32)

def rustle(dur=0.28):
    n = int(dur * SR)
    x = np.random.default_rng(7).normal(0, 1, n)
    x = np.diff(x, prepend=0)
    t = np.arange(n) / SR
    y = x * (0.55 + 0.45 * np.sin(2 * np.pi * 26 * t))
    y *= np.minimum(1, t / 0.008) * env_exp(n, 0.12)
    y /= max(1e-6, np.max(np.abs(y)))
    return (y * 0.5).astype(np.float32)

def footstep():
    n = int(0.16 * SR); t = np.arange(n) / SR
    x = 0.85 * np.sin(2 * np.pi * 58 * t) * env_exp(n, 0.04)
    noise = np.random.default_rng(11).normal(0, 1, n) * env_exp(n, 0.018) * 0.16
    return (x + noise).astype(np.float32)

def gasp(dur=0.38):
    n = int(dur * SR)
    x = np.random.default_rng(5).normal(0, 1, n)
    x = np.convolve(x, np.ones(5) / 5, mode="same")
    t = np.arange(n) / SR
    y = x * (np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.3)
    y /= max(1e-6, np.max(np.abs(y)))
    return (y * 0.38).astype(np.float32)

def sting(dur=0.75):
    n = int(dur * SR); t = np.arange(n) / SR
    f = 380 * np.exp(-t * 2.4)
    phase = 2 * np.pi * np.cumsum(f) / SR
    x = 0.5 * np.sin(phase) * env_exp(n, 0.24)
    x += 0.22 * np.sin(2 * np.pi * 85 * t) * env_exp(n, 0.14)
    return x.astype(np.float32)

def hum(dur):
    n = int(dur * SR); t = np.arange(n) / SR
    return (0.016 * np.sin(2 * np.pi * 60 * t) + 0.009 * np.sin(2 * np.pi * 120 * t)).astype(np.float32)

def crackle(dur=0.42):
    n = int(dur * SR); t = np.arange(n) / SR
    rng = np.random.default_rng(19)
    x = rng.normal(0, 1, n)
    x = np.diff(x, prepend=0)
    gate = ((np.sin(2 * np.pi * 22 * t) > -0.2).astype(np.float32) * 0.7 + 0.3)
    squelch = 0.25 * np.sin(2 * np.pi * 1450 * t) * np.exp(-t / 0.04)
    y = (x * gate * 0.45 + squelch) * np.minimum(1, t / 0.008) * np.minimum(1, (dur - t) / 0.04)
    y /= max(1e-6, np.max(np.abs(y)))
    return (y * 0.55).astype(np.float32)

def rumble(dur=0.72):
    n = int(dur * SR); t = np.arange(n) / SR
    rng = np.random.default_rng(23)
    f = 62 + 26 * np.sin(2 * np.pi * 4.5 * t) - 18 * (t / dur)
    phase = 2 * np.pi * np.cumsum(f) / SR
    growl = 0.65 * np.sin(phase) + 0.35 * np.sin(phase * 2.02) + 0.18 * np.sin(phase * 3.05)
    gurgle = rng.normal(0, 1, n)
    gurgle = np.convolve(gurgle, np.ones(18) / 18, mode="same") * (0.5 + 0.5 * np.sin(2 * np.pi * 11 * t))
    env = np.minimum(1, t / 0.06) * np.minimum(1, (dur - t) / 0.14)
    y = (growl * 0.75 + gurgle * 0.55) * env
    y /= max(1e-6, np.max(np.abs(y)))
    return (y * 0.78).astype(np.float32)

def door(dur=0.45):
    n = int(dur * SR); t = np.arange(n) / SR
    click = 0.7 * np.sin(2 * np.pi * 920 * t) * env_exp(n, 0.015)
    creak_t = np.maximum(0, t - 0.08)
    creak = 0.35 * np.sin(2 * np.pi * (310 + 90 * creak_t) * creak_t) * (t >= 0.08) * np.exp(-creak_t / 0.18)
    thump = 0.55 * np.sin(2 * np.pi * 88 * creak_t) * (t >= 0.06) * np.exp(-creak_t / 0.05)
    y = click + creak + thump
    y /= max(1e-6, np.max(np.abs(y)))
    return (y * 0.65).astype(np.float32)

def tick(dur=0.45):
    n = int(dur * SR); t = np.arange(n) / SR
    y = np.zeros(n, dtype=np.float32)
    for dt, f in ((0.02, 2400), (0.28, 1900)):
        i = int(dt * SR)
        m = min(int(0.03 * SR), n - i)
        if m > 0:
            tt = np.arange(m) / SR
            y[i:i+m] += (0.8 * np.sin(2 * np.pi * f * tt) * np.exp(-tt / 0.005)).astype(np.float32)
    return y

SFX = {"beep": beep, "buzz": buzz, "thud": thud, "rustle": rustle, "footstep": footstep, "gasp": gasp, "sting": sting, "crackle": crackle, "rumble": rumble, "door": door, "tick": tick}
import re, unicodedata

_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
         "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
         "seventeen", "eighteen", "nineteen"]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]

def _number_words(n):
    if n < 20: return _ONES[n]
    if n < 100: return _TENS[n // 10] + ("" if n % 10 == 0 else " " + _ONES[n % 10])
    if n < 1000:
        return _ONES[n // 100] + " hundred" + ("" if n % 100 == 0 else " " + _number_words(n % 100))
    if 1100 <= n <= 1999 or 2010 <= n <= 2099:
        return _number_words(n // 100) + " " + _number_words(n % 100)
    if n < 1000000:
        return _number_words(n // 1000) + " thousand" + ("" if n % 1000 == 0 else " " + _number_words(n % 1000))
    return str(n)

def _norm(s):
    s = unicodedata.normalize("NFKC", str(s)).lower().replace("’", "'")
    return "".join(ch for ch in s if ch.isalnum())

def _spoken_norm(s):
    s = str(s).lower()
    s = re.sub(r"\$(\d+)", r"\1 dollars", s)
    s = s.replace("%", " percent").replace("&", " and ")
    s = re.sub(r"\d+", lambda m: " " + _number_words(int(m.group())) + " ", s)
    return _norm(s)

def script_tokens(text):
    text = re.sub(r"([—–]+)", r"\1 ", str(text or ""))
    tokens = []
    prefix = ""
    for p in text.split():
        if re.fullmatch(r"[¡¿]+", p):
            prefix += p
        elif not any(ch.isalnum() for ch in p) and tokens:
            tokens[-1] += p
        else:
            tokens.append(prefix + p)
            prefix = ""
    if prefix:
        if tokens: tokens[-1] += prefix
        else: tokens.append(prefix)
    return tokens

def display_subtitle(text):
    s = re.sub(r"\.{3,}|…+", "\x00", str(text or ""))
    out = []
    for i, ch in enumerate(s):
        if ch in ".,":
            if 0 < i < len(s) - 1 and s[i - 1].isdigit() and s[i + 1].isdigit():
                out.append(ch)
            continue
        out.append(" " if ch in "—–" else ch)
    return " ".join("".join(out).replace("\x00", "...").split())

def punctuation_break(text):
    return bool(re.search(r"""[.,!?;:…—–]+[\"'”’»\)\]]*$""", str(text or "").strip()))

def _distribute(tokens, start, end):
    weights = [max(1, len(_norm(t))) for t in tokens]
    total = sum(weights) or 1
    result = []
    cursor = start
    for i, (t, w) in enumerate(zip(tokens, weights)):
        nxt = end if i == len(tokens) - 1 else cursor + (end - cursor) * w / total
        result.append((cursor, nxt))
        cursor = nxt
    return result

def align_script_words(text, spoken, fallback_start=0.0, fallback_end=0.0):
    """Map TTS word timings onto the original written script, preserving its text."""
    original = script_tokens(text)
    if not original:
        return []
    spoken = list(spoken or [])
    if not spoken:
        return [{"text": t, "start": a, "end": b} for t, (a, b) in
                zip(original, _distribute(original, fallback_start, fallback_end))]

    n, m = len(original), len(spoken)
    # Dynamic programming supports many-to-one and one-to-many TTS boundaries.
    inf = float("inf")
    dp = [[inf] * (m + 1) for _ in range(n + 1)]
    back = [[None] * (m + 1) for _ in range(n + 1)]
    dp[0][0] = 0.0

    def relax(i, j, cost, prev):
        if cost < dp[i][j]:
            dp[i][j] = cost
            back[i][j] = prev

    for i in range(n + 1):
        for j in range(m + 1):
            base = dp[i][j]
            if base == inf: continue
            if i < n:
                relax(i + 1, j, base + 3.0, (i, j))
            if j < m:
                relax(i, j + 1, base + 3.0, (i, j))
            if i == n or j == m: continue
            for a in range(1, min(4, n - i) + 1):
                left = " ".join(original[i:i + a])
                ln, ls = _norm(left), _spoken_norm(left)
                for b in range(1, min(8, m - j) + 1):
                    right = " ".join(str(w["text"]) for w in spoken[j:j + b])
                    rn, rs = _norm(right), _spoken_norm(right)
                    exact = (ln == rn and ln != "") or (ls == rs and ls != "")
                    if exact:
                        relax(i + a, j + b, base + 0.02 * (a + b - 2), (i, j))
                    elif a == 1 and b == 1:
                        relax(i + 1, j + 1, base + 2.0, (i, j))

    groups = []
    i, j = n, m
    while i or j:
        pi, pj = back[i][j]
        groups.append((pi, i, pj, j))
        i, j = pi, pj
    groups.reverse()

    result = [None] * n
    for i0, i1, j0, j1 in groups:
        if i1 == i0 or j1 == j0:
            continue
        start = float(spoken[j0]["start"])
        end = float(spoken[j1 - 1]["end"])
        end = max(start, end)
        for k, (a, b) in zip(range(i0, i1), _distribute(original[i0:i1], start, end)):
            result[k] = {"text": original[k], "start": a, "end": b}

    # Interpolate any script words that the speech service omitted.
    k = 0
    while k < n:
        if result[k] is not None:
            k += 1
            continue
        q = k
        while q < n and result[q] is None: q += 1
        left = result[k - 1]["end"] if k > 0 else float(spoken[0]["start"])
        right = result[q]["start"] if q < n else float(spoken[-1]["end"])
        right = max(left, right)
        for z, (a, b) in zip(range(k, q), _distribute(original[k:q], left, right)):
            result[z] = {"text": original[z], "start": a, "end": b}
        k = q
    return result

def line_speaker(line, narrator_voice="en-US-AndrewNeural"):
    speaker = line.get("speaker")
    if speaker is not None and str(speaker).strip():
        return str(speaker).strip()
    if line.get("phone_eq"):
        return "phone"
    voice = line.get("voice", "en-US-AndrewNeural")
    if voice != narrator_voice:
        return voice
    return "narrator"

def translation_for(line):
    for key in ("subtitle_text", "translation", "english", "subtitle_en", "english_translation"):
        value = line.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None

def build_caption_words(spec_lines, loaded, placed):
    narrator_voice = "en-US-AndrewNeural"
    for ln in spec_lines:
        if not ln.get("phone_eq"):
            if not ln.get("speaker"):
                narrator_voice = ln.get("voice", narrator_voice)
            break

    captions = []
    lines_meta = []
    for index, ln in enumerate(spec_lines):
        audio, spoken = loaded[ln["id"]]
        cursor = placed[ln["id"]]
        speaker = line_speaker(ln, narrator_voice)
        audio_end = cursor + len(audio) / SR
        absolute = [{"text": w["text"], "start": cursor + w["start"],
                     "end": cursor + max(w["end"], w["start"] + 0.08)} for w in spoken]
        aligned = align_script_words(ln["text"], absolute, cursor, audio_end)
        translated = translation_for(ln)
        if translated:
            start = aligned[0]["start"] if aligned else cursor
            end = aligned[-1]["end"] if aligned else audio_end
            tokens = script_tokens(translated)
            aligned = [{"text": t, "start": a, "end": b}
                       for t, (a, b) in zip(tokens, _distribute(tokens, start, end))]

        next_start = placed[spec_lines[index + 1]["id"]] if index + 1 < len(spec_lines) else None
        line_meta = {
            "id": ln["id"], "speaker": speaker, "text": ln["text"],
            "start": round(cursor, 3), "end": round(audio_end, 3),
        }
        if translated:
            line_meta["subtitle_text"] = translated
        if ln.get("punchline") is True:
            line_meta["punchline"] = True

        punch_indices = set(ln.get("punchline_words") or [])
        for k, w in enumerate(aligned):
            text = display_subtitle(w["text"])
            if not text:
                if captions and punctuation_break(w["text"]):
                    captions[-1]["break_after"] = True
                continue
            c = {
                "text": text,
                "source": w["text"],
                "start": round(w["start"], 3),
                "end": round(w["end"], 3),
                "speech_end": round(w["end"], 3),
                "line": ln["id"],
                "speaker": speaker,
                "break_after": punctuation_break(w["text"]),
            }
            if translated:
                c["translated"] = True
            for key in ("caption_y", "captionY", "y"):
                if key in ln and ln[key] is not None:
                    c[key] = ln[key]
            if ln.get("punchline") is True:
                c["punchline_line"] = True
                if k == len(aligned) - 1:
                    c["punchline"] = True
            if k in punch_indices:
                c["punchline"] = True
                c["punchline_single"] = True
            if c.get("punchline") and (ln.get("emphasis") is True or ln.get("punchline_emphasis") is True):
                c["emphasis"] = True
            captions.append(c)
        if next_start is not None:
            line_meta["next_line_start"] = round(next_start, 3)
        lines_meta.append(line_meta)
    return captions, lines_meta


async def synth(line, out_dir):
    import edge_tts
    mp3 = os.path.join(out_dir, line["id"] + ".mp3")
    js = os.path.join(out_dir, line["id"] + ".words.json")
    if os.path.exists(mp3) and os.path.getsize(mp3) > 1000 and os.path.exists(js):
        return
    voice = line.get("voice", "en-US-AndrewNeural")
    for attempt in range(6):
        try:
            com = edge_tts.Communicate(line["text"], voice, rate=line.get("rate", "+18%"), pitch=line.get("pitch", "+0Hz"), boundary="WordBoundary")
            audio = bytearray(); words = []
            async for chunk in com.stream():
                if chunk["type"] == "audio":
                    audio.extend(chunk["data"])
                elif chunk["type"] == "WordBoundary":
                    words.append({"text": chunk["text"], "start": chunk["offset"] / 1e7, "dur": chunk["duration"] / 1e7})
            if len(audio) < 1000:
                raise RuntimeError("empty audio")
            open(mp3, "wb").write(audio)
            json.dump({"text": line["text"], "voice": voice, "words": words}, open(js, "w"), indent=1)
            return
        except Exception as e:
            print("retry", line["id"], attempt, type(e).__name__, flush=True)
            await asyncio.sleep(1.2 + attempt)
    raise RuntimeError("TTS failed " + line["id"])

def load_mp3(out_dir, name):
    path = os.path.join(out_dir, name + ".mp3")
    raw = subprocess.check_output(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"])
    x = np.frombuffer(raw, dtype=np.float32).copy()
    words = json.load(open(os.path.join(out_dir, name + ".words.json")))["words"]
    if words:
        start = max(0.0, words[0]["start"] - 0.05)
        end = min(len(x) / SR, words[-1]["start"] + words[-1]["dur"] + 0.08)
    else:
        start, end = 0.0, len(x) / SR
    x = x[int(start * SR): int(end * SR)]
    shifted = [{"text": w["text"], "start": w["start"] - start, "end": w["start"] + w["dur"] - start} for w in words]
    return x, shifted

def place(dst, src, t0, gain=1.0):
    i = int(round(t0 * SR)); j = min(len(dst), i + len(src))
    if i >= len(dst) or j <= i: return
    dst[i:j] += src[: j - i] * gain

def write_wav(path, mix):
    pcm = np.clip(mix, -1, 1)
    with wave.open(path, "w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((pcm * 32767.0).astype(np.int16).tobytes())

def master(src, dst):
    # two-pass loudnorm to -14 LUFS, TP -1.5
    probe = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-i", src, "-af",
        "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"
    ], stderr=subprocess.STDOUT, text=True)
    start = probe.rfind("{"); end = probe.rfind("}")
    m = json.loads(probe[start:end + 1])
    filt = (
        "loudnorm=I=-14:TP=-1.5:LRA=11:"
        f"measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
        f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:"
        f"offset={m['target_offset']}:linear=true"
    )
    tmp = dst + ".norm.wav"
    subprocess.check_call(["ffmpeg", "-y", "-v", "error", "-i", src, "-af", filt, "-ar", "48000", tmp])
    # Short comedy beds can land a few tenths off target. Correct toward -14.0 if needed,
    # then limit so true peak stays <= -1.5 dBTP.
    probe2 = subprocess.check_output([
        "ffmpeg", "-hide_banner", "-i", tmp, "-af", "ebur128=peak=true", "-f", "null", "-"
    ], stderr=subprocess.STDOUT, text=True)
    I = None
    for line in probe2.splitlines():
        if line.strip().startswith("I:"):
            I = float(line.split()[1])
    gain = 0.0 if I is None else (-14.0 - I)
    subprocess.check_call([
        "ffmpeg", "-y", "-v", "error", "-i", tmp,
        "-af", f"volume={gain:.2f}dB,alimiter=limit=0.84:level=false",
        "-ar", "48000", dst,
    ])
    os.remove(tmp)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    spec = json.load(open(args.script))
    os.makedirs(args.out, exist_ok=True)
    asyncio.run(gen_all(spec, args.out))

    cursor = 0.12
    placed = {}
    events = []
    loaded = {ln["id"]: load_mp3(args.out, ln["id"]) for ln in spec["lines"]}
    sfx_by_after = {}
    for s in spec.get("sfx", []):
        sfx_by_after.setdefault(s.get("after"), []).append(s)

    for ln in spec["lines"]:
        cursor += float(ln.get("gap", 0.08))
        audio, words = loaded[ln["id"]]
        placed[ln["id"]] = cursor
        events.append(("line", ln["id"], cursor, audio))
        cursor += len(audio) / SR
        for s in sfx_by_after.get(ln["id"], []):
            cursor += float(s.get("gap", 0.04))
            events.append(("sfx", s["name"], cursor, None))
            placed[s["name"] + "@" + ln["id"]] = cursor
            cursor += float(s.get("hold", 0.3))

    duration = cursor + 0.15
    mix = np.zeros(int(duration * SR) + SR, dtype=np.float32)
    mix[: int(duration * SR)] += hum(duration)
    for kind, name, t0, audio in events:
        if kind == "line":
            place(mix, audio, t0, 0.95)
        elif name == "steps":
            for dt in (0.0, 0.34, 0.68, 1.00):
                place(mix, footstep(), t0 + dt, 0.8)
        elif name in SFX:
            place(mix, SFX[name](), t0, 0.85)
    mix = mix[: int(round(duration * SR))]
    raw = os.path.join(args.out, "mix_raw.wav")
    mastered = os.path.join(args.out, "master.wav")
    write_wav(raw, mix)
    master(raw, mastered)

    caps, lines_meta = build_caption_words(spec["lines"], loaded, placed)
    helper = os.path.join(os.path.dirname(os.path.abspath(__file__)), "build_caption_phrases.mjs")
    phrases = json.loads(subprocess.check_output(
        [os.environ.get("THREEJS_SHORTS_NODE", "node"), helper], input=json.dumps(caps, ensure_ascii=False).encode("utf-8")
    ).decode("utf-8"))
    meta = {
        "duration": round(duration, 3),
        "placed": {k: round(v, 3) for k, v in placed.items()},
        "captions": caps,
        "phrases": phrases,
        "lines": lines_meta,
        "caption_version": "2.1",
        "voice": "edge-tts",
        "music": False,
    }
    with open(os.path.join(args.out, "audio_meta.json"), "w") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print("wrote", mastered, "duration", meta["duration"], "captions", len(caps), "phrases", len(phrases))

async def gen_all(spec, out_dir):
    for ln in spec["lines"]:
        await synth(ln, out_dir)
        await asyncio.sleep(0.3)

if __name__ == "__main__":
    main()
