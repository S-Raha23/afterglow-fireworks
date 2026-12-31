/** Light arrives at once, sound does not. Matching flashes to booms gives the delay, and so the distance. */
export interface SoundMatch { delay: number; metres: number; confidence: number; reliable: boolean }

export const SPEED_OF_SOUND = 343

/** Loudness onsets at `rate` steps per second. */
export function audioOnsets(pcm: Float32Array, sampleRate: number, rate = 60): Float32Array {
  const hop = sampleRate / rate
  const n = Math.floor(pcm.length / hop)
  const env = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let s = 0
    const a = Math.floor(i * hop)
    const b = Math.min(pcm.length, Math.floor((i + 1) * hop))
    for (let k = a; k < b; k++) s += pcm[k] * pcm[k]
    env[i] = Math.log10(1e-5 + Math.sqrt(s / Math.max(1, b - a)))
  }
  const o = new Float32Array(n)
  for (let i = 3; i < n; i++) o[i] = Math.max(0, env[i] - Math.min(env[i - 1], env[i - 2], env[i - 3]))
  return o
}

/**
 * Real shows showed that one good-looking match is not proof: different parts of one clip gave different answers.
 * So two separate halves of the fireworks (every other one) must each point to the same delay before a distance is claimed.
 */
export function matchSound(starts: number[], pcm: Float32Array, sampleRate: number, maxDelay = 5): SoundMatch {
  const all = matchOnce(starts, pcm, sampleRate, maxDelay)
  if (!all.reliable) return all
  const order = [...starts].sort((a, b) => a - b)
  const parts = [order.filter((_, i) => i % 2 === 0), order.filter((_, i) => i % 2 === 1)]
  const agree = parts.every((p) => Math.abs(matchOnce(p, pcm, sampleRate, maxDelay, 3).delay - all.delay) <= 0.12)
  return { ...all, reliable: agree }
}

function matchOnce(starts: number[], pcm: Float32Array, sampleRate: number, maxDelay: number, least = 6): SoundMatch {
  const none = { delay: 0, metres: 0, confidence: 0, reliable: false }
  // Too little evidence means no claim: a wrong distance is worse than none.
  if (starts.length < least || Math.max(...starts) - Math.min(...starts) < 5) return none
  const rate = 60
  const on = audioOnsets(pcm, sampleRate, rate)
  const N = Math.round(maxDelay * rate)
  const score = new Float32Array(N + 1)
  for (let lag = 0; lag <= N; lag++) {
    let s = 0
    let used = 0
    for (const t of starts) {
      const c = Math.round(t * rate) + lag
      if (c >= on.length - 2) continue
      used++
      let best = 0
      for (let d = -2; d <= 2; d++) best = Math.max(best, (on[c + d] ?? 0) * (1 - Math.abs(d) * 0.15))
      s += best
    }
    score[lag] = used >= Math.min(5, least) ? s / used : 0
  }
  let top = 0
  for (let i = 1; i <= N; i++) if (score[i] > score[top]) top = i
  let second = 0
  let mean = 0
  for (let i = 0; i <= N; i++) {
    mean += score[i] / (N + 1)
    if (Math.abs(i - top) > rate * 0.2) second = Math.max(second, score[i])
  }
  if (score[top] <= 0) return none
  const confidence = Math.max(0, Math.min(1, (score[top] - second) / Math.max(1e-6, score[top] - mean)))
  const delay = top / rate
  // Zero delay usually means music or edited sound: never claim a distance then.
  const reliable = confidence > 0.45 && delay > 0.15
  return { delay, metres: Math.round((delay * SPEED_OF_SOUND) / 10) * 10, confidence, reliable }
}
