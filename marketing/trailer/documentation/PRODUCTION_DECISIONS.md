# Production decisions

- **Slow-time capture.** Real-time capture gave about 40 distinct frames per second, so the page clock was stepped 1/60 s per rendered frame. See `CAPTURE_PLAN.md`. No frames were interpolated.
- **Skipped frames.** `vehiclesSlow` has two game frames that never reached the screen, during vehicle changes. They were not replaced, and the edit does not use those moments.
- **Traffic contact.** Takes with collisions were redone or cut around. The game's own collision log shows no contact inside any gameplay shot used in the edit.
- **`hookChase` was dropped.** It touched traffic within half a second.
- **`brake` was dropped.** It failed the frame check and had traffic contact.
- **Music.** ACE-Step 1.5 ran locally and made six candidates. The choice was made by measurement: 120 BPM, a lift at 16 s, near silence at 32–34 s and a hit at 34 s. Nobody has judged it by ear yet.
- **Engine and horn** were recorded from the game through a private audio sink. Impact, whoosh, riser and surf are original synthesis.
- **Grade.** Exposure, contrast and white balance only, to match neighbouring shots.
- **Titles say less than the game can do.** Only features checked on the live site are named.
- **Slower second cut.** The first cut had 34 gameplay shots and felt too fast. This one has 14. The camera, start menu and montage sections were removed.
- **Vehicle changes** were recorded again with 2.4 s per vehicle, so neighbouring vehicles can dissolve into each other in the same position.
- **Map typing** keeps every third recorded frame, which restores its true speed of 0.3 s per letter.
