"""Technical QA for the exported trailers. Usage: verify-export.py file.mp4 WIDTH HEIGHT"""
import json, re, subprocess, sys
import numpy as np
path, W, H = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
run = lambda *a: subprocess.run(a, capture_output=True)
info = json.loads(run("ffprobe", "-v", "error", "-count_packets", "-show_streams", "-show_format", "-of", "json", path).stdout)
v = next(s for s in info["streams"] if s["codec_type"] == "video"); a = next(s for s in info["streams"] if s["codec_type"] == "audio")
bad = []
def check(name, ok, seen):
    print("PASS" if ok else "FAIL", name, seen); ok or bad.append(name)
check("size", (v["width"], v["height"]) == (W, H), f'{v["width"]}x{v["height"]}')
check("fps", v["r_frame_rate"] == v["avg_frame_rate"] == "60/1", v["avg_frame_rate"])
check("frames", int(v["nb_read_packets"]) == 2400, v["nb_read_packets"])
check("duration", 38 <= float(info["format"]["duration"]) <= 40.05, info["format"]["duration"])
check("codecs", (v["codec_name"], v["pix_fmt"], a["codec_name"]) == ("h264", "yuv420p", "aac"), (v["codec_name"], v["profile"], v["pix_fmt"], v.get("color_space"), a["codec_name"], a["sample_rate"], a["channels"]))
head = open(path, "rb").read(4 << 20); check("faststart", 0 < head.find(b"moov") < (head.find(b"mdat") if head.find(b"mdat") > 0 else 1 << 40), "moov before mdat")
print("size MB", round(int(info["format"]["size"]) / 1e6, 1), "bitrate Mb/s", round(int(info["format"]["bit_rate"]) / 1e6, 1))
w, h = (320, 180) if W > H else (180, 320)
dec = run("ffmpeg", "-v", "error", "-i", path, "-vf", f"scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-")
check("full decode", not dec.stderr, dec.stderr.decode()[:200] or "no errors")
f = np.frombuffer(dec.stdout, np.uint8).reshape(-1, h, w).astype(np.float32); mean = f.mean((1, 2)); d = np.abs(np.diff(f, axis=0)).mean((1, 2))
dark = [i for i in range(len(f)) if mean[i] < 8 and i < 2380]; check("no black frames before the final fade", not dark, dark[:10])
still = [i + 1 for i in range(2039) if d[i] < 0.02]; check("no repeated frames in gameplay", not still, (len(still), still[:20]))
cuts = [i + 1 for i in range(2045) if d[i] > 12 and d[i] > 3 * np.median(d[max(0, i - 6):i + 7])]
print("detected cuts", cuts); off = [c for c in cuts if c % 15]; check("cuts on the half-beat grid", not off, off)
e = run("ffmpeg", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-").stderr.decode(); s = e[e.rfind("Summary"):]
I = float(re.search(r"I:\s+(-?[\d.]+)", s)[1]); P = float(re.search(r"Peak:\s+(-?[\d.]+)", s)[1])
check("loudness", -16 <= I <= -13, f"{I} LUFS"); check("true peak", P <= -1, f"{P} dBTP")
pcm = np.frombuffer(run("ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "48000", "-f", "f32le", "-").stdout, np.float32)
print("level per 2 s dB", [round(float(20 * np.log10(np.sqrt((pcm[i:i + 96000] ** 2).mean()) + 1e-9)), 1) for i in range(0, 1920000, 96000)])
check("audio ends quietly", np.abs(pcm[-480:]).max() < 0.01, float(np.abs(pcm[-480:]).max()))
print("RESULT", "FAILED: " + ", ".join(bad) if bad else "all passed")
