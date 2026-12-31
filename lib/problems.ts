import type { Problem } from '../engine/browser/worker.ts'
export const words: Record<Problem, string> = {
  'cannot-open': "This browser can't open that video. Try Chrome, or save the video as MP4 (H.264).",
  'no-video': "That file doesn't seem to be a video.",
  'too-short': 'We need at least a few seconds of sky.',
  'no-fireworks': "We couldn't find fireworks here. Dark sky and steady hands work best.",
  'too-shaky': 'This one moves too much. Rest your phone on something and try again.',
}
