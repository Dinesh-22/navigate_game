# Quality report (slower cut)

Checked on 2026-12-23 with `automation/browser-tests/verify-export.py` and by looking at extracted frames. Nobody has watched either video from start to finish, or listened to it, as part of this check.

| Check | Official | Vertical |
| --- | --- | --- |
| Size | 1920 × 1080 | 1080 × 1920 |
| Frames, rate, length | 2400, 60 fps, 40.000 s | 2400, 60 fps, 40.000 s |
| Video and audio | H.264 High, yuv420p, bt709, AAC stereo 48 kHz | same |
| Faststart, full decode | pass, no errors | pass, no errors |
| File size | 102.4 MB | 65.9 MB |
| Loudness, true peak | -14.5 LUFS, -1.5 dBTP | same |
| Black or repeated frames before the end card | none | none |
| Sudden picture jumps | only the planned cut to the end card at 34 s | same |

- **Fixed during this check:** the dark shading behind titles appeared in a single frame. It now fades in.
- **Looked at:** a frame every 0.67 s of the official and every 2 s of the vertical, taken from the render just before that fix, plus the first vehicle change frame by frame in the final file.
- **Traffic contact:** the collision log shows one contact, in the last frame of the night run. The next shot has dissolved over it by then.
- **Frame rate:** captured slower than real time, not interpolated. Do not advertise it as real-time 60 fps capture.
- **Music:** chosen by measurement, not by ear, and not checked against music recognition services.
- **"TEN MACHINES"** shows four vehicles in that section. All ten were checked in the game.
