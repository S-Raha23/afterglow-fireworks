# Afterglow

**Every firework. One photo. Touch it and it explodes again.**

A web app for the hack-mas hackathon (deadline 31 Dec 2026, 11:00 PM IST). A person drops in a fireworks video. The app builds one photo of the whole show from real frames. Tap a firework in the photo and it explodes again with its real sound. One tap sends the living photo to a friend, who can play with it, find a hidden wish and reply with their own sky.

The owner is nearby but busy, and the deadline is tonight. Work alone until the goal is met, and follow the clock in `docs/BUILD_PLAN.md`.

## Read first, in this order
1. `docs/BUILD_PLAN.md`: stages, gates and what to cut when time is short
2. `docs/SPEC.md`: what every screen does
3. `docs/ENGINE.md`: the tested firework engine in `engine/`. **Use it. Do not rewrite it.**
4. `docs/DESIGN.md`, `docs/SHARING.md`, `docs/SUBMISSION.md`

## Rules that never bend
- **Real light only.** Never draw, generate or invent a firework, a sound, a distance or a number. No image generation. Files in `fixtures/` are synthetic: tests only, never shown to users or in the demo video.
- **No fake states.** If something fails, say so in plain words. Never show a pretend link, count, progress or success.
- **Video stays on the device.** Only the finished sky is uploaded, and only when the person taps "Send this sky".
- **No work for the user.** Every extra setting, step or choice needs a very good reason. When in doubt, decide for them.
- **No paid services, no AI API, no login, no analytics.**
- Never print, commit or upload secrets. `.env*`, `.vercel`, raw videos in `footage/` and `GOAL.txt` stay out of git.
- Never touch any repository, Vercel project, Blob store or Devfolio project other than the ones named in the goal.
- Never force push. Never delete the owner's files.

## Working alone
- Ask the owner only when a sign-in or permission is missing. Otherwise choose the safest option that keeps the goal moving, and note it under "Decisions" in `REPORT.md`.
- An action that is blocked twice is done: write down the exact command and reason in `REPORT.md`, and carry on with other work. Never look for a way around a block.
- Anything that might wait for a person (such as the first image upload through an MCP server) goes **last**, after `REPORT.md` is complete.
- Commit after every passing stage. If you break something for more than 20 minutes, go back to the last good commit.
- Keep `REPORT.md` current from the first hour, so it is useful even if the run stops early.

## Stack
Next.js (App Router), React, TypeScript strict, `mediabunny` for exact frame decoding, Web Workers, Canvas 2D (WebGL only if Canvas is too slow), Web Audio, `motion` for transitions, `@vercel/blob`, Playwright. Plain CSS with variables. No component library.

`tsconfig.json` needs `"allowImportingTsExtensions": true` (the engine imports with `.ts` endings) and must exclude `engine/test` and `engine/tools`. This exact setup was built and run successfully with Next.js 16.5.

## Commands to create
- `npm run check`: typecheck, lint, engine tests, production build and Playwright tests. Exit 0 means good.
- `npm run smoke`: tests the live site. Reads `PROD_URL`.
- `npm run demo`: records the demo video and screenshots into `demo/`.

## Writing style on screen
Short, warm, plain English. Say what happened, not how it works. No emoji, no "AI-powered", no jargon.
