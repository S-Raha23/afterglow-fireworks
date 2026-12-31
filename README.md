# Afterglow

**Every firework. One photo. Touch it and it explodes again.**

Live: https://afterglow-fireworks-iota.vercel.app

![The sample sky](public/sample/wide-og.jpg)

You filmed the fireworks, and you will probably never watch that video again. A single frame of it shows a few dots of light. Afterglow turns the video into one photo of the show, made from the real light in your own video. Touch a firework in the photo and it explodes again, with the sound from that moment. Then send the living photo to a friend, with a wish hidden in one of the fireworks.

## How it works
1. **Watch.** The video is read on your own device, small and fast, to find every burst of light and to measure how your hands moved.
2. **Choose.** Up to 12 fireworks that look good together are kept, each one where it really happened.
3. **Collect.** One frame of a firework is only dots. Its whole life, frame after frame, is the shape you remember. Each chosen firework is collected from start to end.
4. **Put together.** The fireworks are placed over the still night from the same video.
5. **Replay.** Each firework keeps its own short moving clip and its own cut of the sound.

No AI makes any part of the picture. There is no login and no tracking.

## What is changed in the photo, honestly
- It shows fireworks from different moments together. That is the point, and the page says how many moments it used.
- Smoke between sparks is mostly left out, and the brightness is balanced like a normal photo.
- Sparks that were too bright for the camera are recorded as plain white. Their colour is taken from the glow measured right around them, in the same frame.
- "Spread the sky" moves fireworks apart. The page says so while it is on.

## Privacy
Your video stays on your device. Only when you press "Send this sky" is the finished sky uploaded: the photo, the short firework clips, their sounds and your wish. Anyone with the link can open it. It is removed after 30 days, and you can take it down sooner from the page where you made it.

## Known limits
- Only the first 45 seconds of a video are used. If the camera drifts during that time, the best 22 seconds are used.
- A camera that swings around, or zooms, gives a messy photo or a request to hold still.
- In a very dense finale, neighbouring fireworks can share some light.
- The distance ("You were about 540 metres away") appears only when the flashes and the booms clearly match. Often they do not, and then nothing is shown.
- It has not been tested on a real iPhone. If a browser cannot open a video, the page says so.

## Run it
```
npm install
npm run dev
npm run check    # types, lint, engine tests, build, browser tests
npm run smoke    # tests the live site
```
Sharing needs a Vercel Blob store (`BLOB_READ_WRITE_TOKEN`). The videos in `fixtures/` are computer made and are used only by the tests.

## Credits
- Wide sample: [Valdosta Fireworks finale July 4 2026](https://commons.wikimedia.org/wiki/File:Valdosta_Fireworks_finale_July_4_2026.webm) by Michael Rivera, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited.
- Tall sample: [Valdosta Fireworks July 4 2026](https://commons.wikimedia.org/wiki/File:Valdosta_Fireworks_July_4_2026.webm) by Michael Rivera, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), edited.
- Built with Claude Code, Next.js, React, Mediabunny, Motion and Vercel Blob. Code is under the MIT licence.
