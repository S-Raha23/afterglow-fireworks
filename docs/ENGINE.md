# The firework engine (already built and tested)

Copy nothing by hand: import from `engine/src/index.ts` and `engine/browser/useEngine.ts`.

`engine-proof.jpg`: top row is engine output on a steady and a shaky test video. Bottom right is the same shaky video with ordinary blending. Bottom left is a real handheld phone clip. (The picture is kept out of the public repository, because the source of that clip was not written down. "Test video" means computer made.)

## Measured results
| Test | Result |
|---|---|
| Synthetic shows, 6 seeds, no shake | 100% of detections right, 94% of fireworks found |
| Same with strong hand shake (3% of width) | 98% right, 93% found |
| Camera shake measured | within 0.06 px at 240 px wide |
| Sound delay, true value 1.60 s | 1.58 s, about 540 m |
| Compressed video in Chromium, 22 s clip | photo in about 10 s on a small cloud machine |
| One real handheld phone clip, 3 s | lamp post and building stay sharp, burst keeps its trails |

**Honest limit:** only one short real clip was available. Real footage is where surprises are, so tune on the clips in `footage/` in stage 2.

## How it works
1. `Detector`: small frames (240 px). `measureShake` finds hand shake from lights that stay still, and removes it. New light that appears suddenly is a birth. Lamps and windows are ignored.
2. `selectBursts`: the most beautiful bursts that do not bury each other. **Positions never change.**
3. `backgroundPlate`: clean sky and skyline without fireworks.
4. `Extractor`: collects the **whole life** of each burst (1 to 2 seconds), not one frame. One frame gives scattered dots. A whole life gives full trails. It also records a 14 frame moving `clip` per burst for tap to replay.
5. `compose`: screen blend, so colours do not turn into a white patch.
6. `matchSound`: matches flashes to booms. `reliable` is strict on purpose.

## Use in the page
```ts
import { makeSky } from '../engine/browser/useEngine.ts'
const stop = makeSky(file, (m) => {
  // m.type: 'progress' | 'found' | 'done' | 'problem'
}, { maxWidth: 1280 })
```
`example-page.tsx.txt` is a tiny page that worked. All burst coordinates are fractions of the frame, and `r` is a fraction of the **width**. `sprite.rgb` and `clip.frames` hold light to be **added** on black: draw them with `globalCompositeOperation = 'lighter'` or `'screen'`.

## Replaying a burst
Draw `clip.frames` in order over `clip.seconds`. Keep earlier frames glowing and fading (multiply by about 0.86 per step) to rebuild trails. Dim that burst's still sprite to about 25% while it replays, then ease back. Sound for burst `b` starts at `b.start + (sound?.reliable ? sound.delay : 0)`, minus 0.05 s, lasts about 1.4 s, with a 10 ms fade in and a 300 ms fade out. Pan it left or right by `b.x`. If the video has no sound, stay silent and say nothing.

## Known weak spots, worth improving after the site works
- With shake, the outer border can smear. Crop the final photo by the measured shake.
- Very dense finales give fewer, partly mixed bursts. Fewer clean bursts beat many messy ones.
- Smoke lit by later bursts can leave a faint haze in a sprite.
- The worker decodes the video three times. Fine for 45 s. Merge passes only if speed is a real problem.
- Some iPhone clips are HEVC. Chrome opens them only on computers with hardware support, so test the message.

After any engine change run `npm test` inside `engine/`. Never weaken a test to make it pass.

## Browser testing trap
Playwright's own Chromium cannot decode H.264 MP4. Use the `.webm` files in `fixtures/` there, and use `channel: 'chrome'` for real MP4 clips.
