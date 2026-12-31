import type { Firework, Sky } from './sky.ts'

/** Plays the real sounds. Browsers only allow sound after a touch, so call wake() inside one. */
export class Speaker {
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private tap: MediaStreamAudioDestinationNode | null = null
  private ready = new WeakMap<Firework, AudioBuffer>()
  on = true

  wake() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
        const limit = this.ctx.createDynamicsCompressor()
        limit.threshold.value = -8; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.2
        this.out = this.ctx.createGain()
        this.out.gain.value = this.on ? 1 : 0
        this.out.connect(limit).connect(this.ctx.destination)
      } catch { this.ctx = null }
    }
    if (this.ctx?.state === 'suspended') void this.ctx.resume()
  }
  get awake() { return !!this.ctx }
  mute(off: boolean) { this.on = !off; if (this.ctx && this.out) this.out.gain.setTargetAtTime(off ? 0 : 1, this.ctx.currentTime, 0.03) }

  play(sky: Sky, f: Firework, volume = 1, after = 0) {
    if (!this.ctx || !this.out || !f.sound) return
    let b = this.ready.get(f)
    if (!b) { b = this.ctx.createBuffer(1, f.sound.length, sky.soundRate); b.copyToChannel(f.sound, 0); this.ready.set(f, b) }
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner()
    s.buffer = b
    g.gain.value = volume
    p.pan.value = Math.max(-0.8, Math.min(0.8, (f.x - 0.5) * 1.5))
    s.connect(g).connect(p).connect(this.out)
    s.start(this.ctx.currentTime + after)
  }
  /** A second output for recording the video. */
  record(): MediaStreamTrack | null {
    if (!this.ctx || !this.out) return null
    if (!this.tap) { this.tap = this.ctx.createMediaStreamDestination(); this.out.connect(this.tap) }
    return this.tap.stream.getAudioTracks()[0] ?? null
  }
  close() { void this.ctx?.close().catch(() => {}); this.ctx = null }
}
