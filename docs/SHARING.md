# Send this sky

People share it because the friend gets a **toy, not a picture**.

## The loop
1. The sender taps **Send this sky**. One optional box: **"Hide a wish in one firework"** (up to 80 characters). Skipping it is fine.
2. The app uploads the finished sky, then opens the phone's own share sheet (`navigator.share`), or copies the link on a computer. Message: "I caught a whole firework show in one photo. Touch it: <link>". With a wish add: "One of them is hiding something for you."
3. The friend opens the link. It works at once, with no app and no login. They tap fireworks and hear them.
4. If there is a wish, one random firework holds it. When they find it, that firework bursts and the words glow in the sky for a few seconds, then stay readable below. Count tries: "Found it on try 4."
5. The end of the loop: **"Send one back"** takes them to the opening screen with "Replying to a friend's sky". The reply link opens **both skies**, one after the other, as a small conversation.

Finish steps 1 to 4 first. Step 5 is a bonus: build it only when everything else is excellent.

## What is stored
One file per sky, up to **4 MB** (the limit for a request through a Vercel Function is about 4.5 MB):
- background as JPEG, sprites and replay strips as WebP, short mono sound slices, positions and times, distance if reliable, wish, app version
- **never** the original video, file name, location data or anything else about the sender
If the pack is too big, lower sprite quality, then replay frames, then sound length. Never drop fireworks silently.

## Server
- `POST /api/sky`: checks size, structure, image types and wish length. Creates a random id with at least 16 characters. Stores with `@vercel/blob` using `access: 'public'` and a **30 day automatic expiry** (`ttlDays: 30`, needs `@vercel/blob` 2.9.0 or newer). Returns the link and a separate delete key. Store only a hash of that key.
- `DELETE /api/sky/[id]` with the delete key. The sender's browser remembers the key and shows "Take this sky down".
- `/s/[id]`: server-rendered page with Open Graph tags, so WhatsApp shows the real photo. Upload a 1200x630 JPEG with the sky for this. Add `noindex`.
- A simple limit per visitor for uploads. Wish text is always shown as plain text, never as HTML.
- Create the store once: `npx vercel blob create-store afterglow-skies --access public --region bom1 --yes`, after the project is linked. Read the current docs first.
- The free plan includes 1 GB of storage and 10 GB of transfer a month. Past that, Vercel pauses Blob. So keep packs small.

## Say this to the sender, before uploading
"Anyone with the link can see this sky. It disappears after 30 days." Show it only if it is true in the code.

## If the server is missing or fails
Say "The link couldn't be made. You can still send the video or photo." and share the saved video or photo as a file. **Never show a link that does not work.**

## Must be tested
Real upload, open in a fresh browser with no storage, play with sound, find the wish, expired or wrong id page, delete, a wish containing `<script>`, a file that is too big, and the preview image.
