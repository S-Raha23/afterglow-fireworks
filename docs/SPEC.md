# What Afterglow does

## The promise
The person does one thing: drop in a video. Everything else happens by itself.

## 1. Opening screen
- The page opens on a **living sample sky**, already finished, so there is something beautiful and touchable within 2 seconds. Prebuild the sample at build time into `public/sample/`. Never make a visitor wait for processing first.
- After 1.5 seconds one firework replays by itself, silently, to show that the photo is alive. A small hint says **Touch a firework**.
- One line: **Every firework. One photo. Touch it.**
- One main button: **Use my video**. The whole page also accepts a dropped file.
- A quiet link, **Watch it being made**, plays the making scene (section 2) using the sample.
- Small print: "Your video never leaves your device."

## 2. The making (the strongest visual moment)
Use the engine's real progress messages. Never fake progress.
1. The video plays small and dim behind, sweeping along a thin timeline.
2. When a firework is found, a spark appears on the timeline at its real moment.
3. When `found` arrives, chosen moments lift off the timeline one by one as glowing real cut-outs and fly in a curved path to their **true place** in the sky, then bloom.
4. Lines appear one at a time, for example "Found 14 fireworks", "Kept the 8 that shine best", "Steadied your hands". Each one must be true for this video.
5. The skyline fades up last. Hold one full second of silence. Then the photo is alive.
If processing takes longer than the animation, slow the animation down. A 25 second clip should finish in about 10 to 20 seconds on a normal laptop.

## 3. The living photo
- **Tap** a firework: it replays from its real frames with its real sound. Several can play together.
- **Swipe** across the sky: fireworks go off in order, like running a finger over piano keys.
- **Finale**: every firework at once, starting 60 to 140 ms apart, left to right. Lower the volume of each so the sum never distorts.
- Sound starts only after the first tap (browser rule). Show a small sound on/off button.
- Keyboard: Tab moves between fireworks, Enter or Space replays, F plays the finale. Each firework has a label such as "Firework 3 of 8, 12 seconds in".
- Hit testing: nearest burst centre within its radius, using a slightly larger target on phones.

## 4. The surprise fact
If `sound.reliable` is true, show: **"You were about 540 metres away."** with "Light came first. The boom took 1.6 seconds." If it is false, show nothing at all. Never guess, never show an error for this.

## 5. Buttons under the photo (only these)
- **Send this sky** (main): see `SHARING.md`
- **Save photo**: PNG, with a small optional caption "The First Sky of 2027" off by default
- **Save video**: a vertical 1080x1920 clip of 8 to 12 seconds, made with `MediaRecorder`, showing the making and the finale. Hide the button when the browser cannot do it.
- A quiet **Spread the sky** toggle, off by default. It moves fireworks apart to fill the frame and shows "Rearranged. These fireworks really happened, but not in these spots."
- A before and after slider: **Best single moment** against **The whole show**
- Remove one firework: press and hold (or Delete key), then "Bring back"

Always show near the photo: **"Made from 8 real moments in one video."**

## 6. When things go wrong
| Engine problem | What the person reads |
|---|---|
| cannot-open | "This browser can't open that video. Try Chrome, or save the video as MP4 (H.264)." plus the sample |
| no-video | "That file doesn't seem to be a video." |
| too-short | "We need at least a few seconds of sky." |
| no-fireworks | "We couldn't find fireworks here. Dark sky and steady hands work best." |
| too-shaky | "This one moves too much. Rest your phone on something and try again." |
| warning ghosting | "The camera moved a little, so some edges may look soft." |
Clips longer than 45 seconds: use the first 45 seconds and say so.

## 7. Must work on
Chrome and Edge on Windows, Chrome on Android, Safari on iPhone (best effort, be honest in REPORT.md about what was not tested). Width from 360 px. Use `maxWidth: 960` on phones. Respect reduced motion: no flying, simple fades. The finale is bright and flashes: start it only when asked, and keep full-screen brightness changes below 3 per second.

## Not in this version
Accounts, galleries, comments, likes, sliders for brightness, filters, star trails, lightning, drones, AI models.
