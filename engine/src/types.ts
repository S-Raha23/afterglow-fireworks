import type { Steady } from './steady.ts'

/** RGBA frame, same layout as canvas ImageData. */
export interface Frame { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

/** One detected firework. Coordinates are 0..1 fractions of the frame so they work at any size. */
export interface Burst {
  id: number
  /** seconds */ start: number
  /** seconds */ end: number
  x: number
  y: number
  /** radius as a fraction of frame WIDTH */ r: number
  /** 0..1 relative beauty score */ score: number
}

export interface Analysis {
  fps: number
  width: number
  height: number
  frames: number
  bursts: Burst[]
  /** camera shake that was measured and removed */ steady: Steady
  /** light onset strength per analysed frame, used for sound matching */
  flash: Float32Array
}

/** Extracted glow of one burst: RGB light added on top of the background. */
export interface Sprite {
  burst: Burst
  x: number
  y: number
  width: number
  height: number
  /** RGB, 3 bytes per pixel */ rgb: Uint8ClampedArray
  /** Short moving version of the same burst, for tap to replay. Real pixels from the video. */ clip: Clip
}

export interface Clip { width: number; height: number; seconds: number; frames: Uint8ClampedArray[] }
