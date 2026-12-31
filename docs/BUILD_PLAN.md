# Build plan

The order matters: something complete and good must exist early. Check the clock with a command at the start of each stage and note it in `REPORT.md`.

## The clock (IST, 31 December 2026). It beats every time in brackets below
| By | Must be true |
|---|---|
| 5:00 PM, or 2 hours after the start | Stages 0, 1, 2 and 4: a working page with the real sample is live |
| 7:30 PM | Stages 3, 5 and 6: tap to replay, the design and sharing are live |
| 8:15 PM | A complete **draft** is saved on Devfolio with the live link |
| 9:15 PM | Reviews and fixes done. After this, fix blockers only |
| 10:00 PM | Demo recorded, final checks passed, project submitted |
| 11:00 PM | Devfolio closes. Never plan work after 10:15 PM |

Started late, or behind? Use the cut list right away. Do one review round, and a second only if there is time. A smaller finished app beats a bigger broken one.

## Stage 0. Ground (15 min)
- Read all docs. Create `REPORT.md` and a task list.
- `git init` (branch `main`), then a `.gitignore` that covers the items named in `CLAUDE.md`.
- Run `npm test` in `engine/`. All 6 tests must pass before anything else.
- Scaffold Next.js around the existing files. Keep `CLAUDE.md`, `docs`, `engine`, `fixtures`, `.claude`.
- Check GitHub, Vercel and Devfolio sign-ins with read-only commands. Note any that are missing and plan around them.

## Stage 1. One real photo in the browser (60 min)
Drop a file, get the photo, save it as PNG. Plain page, no design. Test with both `.webm` fixtures in Playwright.
**Gate:** both fixtures give a photo with at least 5 fireworks.

## Stage 2. Real footage (60 min). The most important stage
- Run every clip in `footage/`. If the folder is empty, run `node get-footage.mjs`. Read `footage/clips.json` for what each clip is good for, and start with `valdosta-phone.webm`, unless the owner added a video of their own. A clip marked `"sound": false` must stay silent in the app.
- **Look at each result yourself** (open the image). Compare it with the best single frame and with plain blending.
- Improve the engine only where real clips show a problem. Keep all tests passing. Add a test for each fix.
- Choose the best clip for the sample, trim it to 12 to 25 s, credit its source and licence in the site footer and README.
**Gate:** the sample photo is clearly more beautiful than any single frame. If no clip reaches this, keep the best one, and write it at the top of `REPORT.md`, because the owner must replace the footage.

## Stage 3. Alive (60 min)
Tap, swipe, finale, sound, keyboard, distance fact.
**Gate:** Playwright taps a firework, and pixels near it change and then return.

## Stage 4. First deploy (20 min)
Create the repository, the Vercel project and the first production deploy. From now on there is always a working link.

## Stage 5. The making and the design (120 min)
Build the opening screen and the making scene from `SPEC.md` and `DESIGN.md`. Take screenshots at 390x844 and 1440x900 after each change and look at them critically.

## Stage 6. Sharing (90 min)
Steps 1 to 4 in `SHARING.md`, tested on the live site.

## Stage 7. Edges (45 min)
All problem messages, spread toggle, before and after, remove and bring back, save video, reduced motion, phone memory.

## Stage 8. Review rounds (1 or 2 rounds)
Run all five agents in `.claude/agents/` **in parallel**, giving each the live link and the local path:
`qa-tester`, `hackathon-judge`, `design-critic`, `privacy-security-reviewer`, `honesty-checker`.
- Each returns a score out of 10, blockers, and its top 3 improvements.
- Fix every blocker, then the improvements that several agents share. Then run the round again with fresh agents.
- Stop when there are no blockers and the judge gives at least 8.5, or when the clock says so.
- Never argue with, edit or coach a reviewer to raise a score. Record the real scores.

## Stage 9. Demo and submission
1. `npm run demo` records a 60 to 90 second video with the script in `SUBMISSION.md`, plus 5 screenshots. Use the real sample only.
2. Final `npm run check`, final deploy, `npm run smoke`.
3. Finish `REPORT.md`.
4. Submit as described in `SUBMISSION.md`.

## If time is short, cut in this order
Reply skies, Spread the sky, before and after slider, remove and bring back, save video.
**Never cut:** the sample sky, tap to replay with sound, the making scene, sharing a link, honest messages.

## REPORT.md must contain
Live link, repository link, Devfolio link and state (draft or published), a 3 line summary, what you see in the best photo, scores from each round, known problems in order of importance, what was not tested (such as a real iPhone), blocked actions with exact commands, decisions you made, and a short list of what the owner must do.
