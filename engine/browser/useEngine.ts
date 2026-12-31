import type { FromWorker } from './worker.ts'

/** Starts the engine for one video. Returns a stop function. Sound is optional: a silent video still works. */
export function makeSky(file: Blob, on: (m: FromWorker) => void, options: { maxWidth?: number; maxSeconds?: number; phone?: boolean } = {}) {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<FromWorker>) => { on(e.data); if (e.data.type === 'done' || e.data.type === 'problem') worker.terminate() }
  worker.onerror = (e) => { on({ type: 'problem', problem: 'cannot-open', detail: e.message }); worker.terminate() }
  readSound(file).then((s) => worker.postMessage({ type: 'start', file, ...s, ...options }))
  return () => worker.terminate()
}

export async function readSound(file: Blob): Promise<{ pcm?: Float32Array; sampleRate?: number }> {
  try {
    const ctx = new OfflineAudioContext(1, 1, 44100)
    const audio = await ctx.decodeAudioData(await file.arrayBuffer())
    return { pcm: audio.getChannelData(0).slice(), sampleRate: audio.sampleRate }
  } catch { return {} }
}
