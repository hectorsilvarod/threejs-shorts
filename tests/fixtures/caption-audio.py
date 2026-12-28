#!/usr/bin/env python3
"""Offline fixture: run the real v2.1 audio pipeline with cached synthetic speech."""
import sys, os, json, subprocess, tempfile
sys.dont_write_bytecode = True
ENGINE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ENGINE, "tools"))
import numpy as np
import vo_sfx as v

def spoken(text):
    out = []
    t = 0.05
    for w in text.split():
        out.append({"text": w, "start": t, "dur": 0.22})
        t += 0.23
    return out

lines = [
    {"id": "a", "speaker": "narrator", "text": "Meet me at 3 AM, okay?", "gap": 0},
    {"id": "b", "speaker": "friend", "text": "¡No puede! ¿Qué pasó?...", "gap": 0.1},
    {"id": "c", "speaker": "phone", "text": "No puedes estacionar aquí.", "subtitle_text": "You can't park here!", "gap": 0.1},
    {"id": "d", "speaker": "clerk", "text": "That's a real problem.", "gap": 0.1},
    {"id": "e", "speaker": "chef", "text": "Run!", "punchline": True, "emphasis": True, "caption_y": 630, "gap": 0.1},
    {"id": "f", "text": "We're leaving.", "gap": 0.8},
]
tts = {
    "a": "Meet me at three A M okay",
    "b": "No puede Qué pasó",
    "c": "No puedes estacionar aquí",
    "d": "That's a real problem",
    "e": "Run",
    "f": "We're leaving",
}

with tempfile.TemporaryDirectory(prefix="threejs-shorts-v21-") as tmp:
    for ln in lines:
        ws = spoken(tts[ln["id"]])
        duration = ws[-1]["start"] + ws[-1]["dur"] + 0.1
        audio = (0.08 * np.sin(2 * np.pi * 220 * np.arange(int(v.SR * duration)) / v.SR)).astype(np.float32)
        wav = os.path.join(tmp, ln["id"] + ".wav")
        v.write_wav(wav, audio)
        subprocess.check_call(["ffmpeg", "-y", "-v", "error", "-i", wav, os.path.join(tmp, ln["id"] + ".mp3")])
        with open(os.path.join(tmp, ln["id"] + ".words.json"), "w") as f:
            json.dump({"text": ln["text"], "words": ws}, f)
    script = os.path.join(tmp, "script.json")
    with open(script, "w") as f:
        json.dump({"lines": lines, "sfx": []}, f, ensure_ascii=False)
    subprocess.check_call(
        [sys.executable, os.path.join(ENGINE, "tools", "vo_sfx.py"), "--script", script, "--out", tmp],
        stdout=subprocess.DEVNULL,
    )
    with open(os.path.join(tmp, "audio_meta.json")) as f:
        meta = json.load(f)

    combined = v.align_script_words("At 3 AM, go.", [
        {"text": "At", "start": 0.0, "end": 0.2},
        {"text": "3 AM", "start": 0.2, "end": 0.8},
        {"text": "go", "start": 0.9, "end": 1.1},
    ])
    meta["combined_alignment"] = combined
    print(json.dumps(meta, ensure_ascii=False))
