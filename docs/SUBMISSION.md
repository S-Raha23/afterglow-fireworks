# Submitting to hack-mas on Devfolio

**PUBLISH = yes**

- Hackathon: **hack-mas**, at https://hack-mas.devfolio.co, organised by jsmyn.labs. Deadline **31 December 2026, 11:00 PM IST**. Open innovation, no tracks. The owner takes part **solo**.
- No judging criteria were published, so the page must win attention in 10 seconds.

## Steps
1. Use the `devfolio` MCP server. List its tools first, then read the hackathon and any existing Afterglow project. **Update an existing Afterglow project, never make a second one.**
2. Create or fill the project with text and links. Save it.
3. Publish only when all of these are true: `PUBLISH = yes` above, `npm run check` passes, `npm run smoke` passes on the live link, no open blockers, and the honesty checker passed the submission text. Otherwise leave a draft and write the exact reason in `REPORT.md`.
4. Read the project back and compare every field.
5. **Last of all**, after `REPORT.md` is finished, try to upload the screenshots. This may wait for the owner's approval, which is why nothing may come after it. If it is refused, list the files in `REPORT.md`.
If a required field needs personal facts you do not have, never invent them. Leave a draft and say what is missing.

## Draft text (improve it, keep it true)
**Name:** Afterglow
**Tagline:** Every firework. One photo. Touch it and it explodes again.

**The problem it solves**
Everyone films the New Year fireworks. Nobody watches the video again, and any single frame shows just a few dots of light. Afterglow turns that forgotten video into one photo of the whole show. It is made only from real light in your own video, with no AI images. And the photo is alive: touch a firework and it explodes again with its real sound. Send it to a friend with a wish hidden in one of the fireworks. There is nothing to set up, and your video never leaves your device.

**Challenges we ran into**
Write this from what really happened during the build. Good true material: one frame of a firework is only dots, so we collect its whole life; blending every frame turns the sky white, so we separate and choose bursts; shaky hands smear street lamps, so we measure and remove the shake; light arrives before sound, so we can work out how far away you stood, and we stay silent when we are not sure.

**Technologies:** list only what is in `package.json` and what was really used. Include Claude Code. Write in the first person singular or neutral, because this is a solo entry.

**Links:** live site, GitHub repository, demo video file on the live site (`/demo.webm`). The owner adds YouTube later.

## Demo video, 60 to 90 seconds
1. 0 to 5 s: the ordinary video. Caption: "You filmed the fireworks."
2. 5 to 10 s: one paused frame. "This is all one frame can show."
3. 10 to 25 s: the making. Real moments fly into the sky.
4. 25 to 30 s: the finished photo, completely still and silent. "It looks like a photo."
5. 30 to 42 s: a finger taps it. It explodes. Swipe. Finale.
6. 42 to 50 s: the distance fact, only if it is reliable for this clip.
7. 50 to 65 s: send it. A friend finds the hidden wish.
8. End: "Afterglow. Every firework. One photo." and the link.
Show real screens only. Speeding up is fine when the caption says so.
