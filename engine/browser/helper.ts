/// <reference lib="webworker" />
/** One of a few helpers that share the slow reading of the video. The lead is worker.ts. */
import { help, type HelperJob, type HelperNews } from './read.ts'

const ctx = self as unknown as DedicatedWorkerGlobalScope
const tell = (m: HelperNews, move: Transferable[] = []) => ctx.postMessage(m, move)
ctx.onmessage = async (e: MessageEvent<HelperJob>) => {
  try { await help(e.data, tell); tell({ type: 'end' }) } catch (err) { tell({ type: 'failed', detail: String(err instanceof Error ? err.stack : err) }) }
}
