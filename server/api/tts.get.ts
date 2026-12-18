/**
 * GET /api/tts?text=Hello&voice=en-US-AriaNeural&rate=1&lang=en-US
 *
 * 微软 Edge 神经语音合成，返回 audio/mpeg。
 * 说明文档：docs/edge-tts.md
 */

import { synthesizeEdgeMp3 } from '../utils/edgeTts'

/** 合成好的音频按「音色+语速+语言+文本」缓存，同一句重复请求不再打微软 */
const CACHE_LIMIT = 300
const cache = new Map<string, Buffer>()
/** 同一句并发请求只合成一次 */
const inflight = new Map<string, Promise<Buffer>>()

function remember(key: string, audio: Buffer) {
  cache.set(key, audio)
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (!oldest) break
    cache.delete(oldest)
  }
}

export default defineEventHandler(async event => {
  const query = getQuery(event)
  const text = String(query.text ?? '').trim()
  if (!text) {
    setResponseStatus(event, 400)
    return { error: 'missing text' }
  }
  if (text.length > 2000) {
    setResponseStatus(event, 400)
    return { error: 'text too long (max 2000 chars)' }
  }

  const voice = String(query.voice ?? '')
  const lang = String(query.lang ?? 'en-US')
  const rate = Number(query.rate ?? 1) || 1
  const volume = Number(query.volume ?? 100) || 100
  const key = `${voice}|${lang}|${rate}|${volume}|${text}`

  let audio = cache.get(key)
  if (!audio) {
    let task = inflight.get(key)
    if (!task) {
      task = synthesizeEdgeMp3({ text, voice: voice || undefined, lang, rate, volume })
      inflight.set(key, task)
      task.finally(() => inflight.delete(key)).catch(() => {})
    }
    try {
      audio = await task
      remember(key, audio)
    } catch (error) {
      setResponseStatus(event, 502)
      return { error: error instanceof Error ? error.message : 'tts failed' }
    }
  }

  setHeader(event, 'Content-Type', 'audio/mpeg')
  setHeader(event, 'Content-Length', String(audio.length))
  setHeader(event, 'Cache-Control', 'public, max-age=86400')
  setHeader(event, 'Access-Control-Allow-Origin', '*')
  return audio
})
