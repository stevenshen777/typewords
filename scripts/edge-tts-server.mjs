#!/usr/bin/env node
/**
 * 微软 Edge 神经语音 —— 独立 HTTP 接口服务（零依赖，任何语言都能调）
 *
 * 启动：
 *   node scripts/edge-tts-server.mjs            # 默认 http://127.0.0.1:7788
 *   node scripts/edge-tts-server.mjs --port 9000 --host 0.0.0.0
 *
 * 接口：
 *   GET  /health                       → { ok, voices }
 *   GET  /voices                       → { voices: [{ id, label }] }
 *   GET  /tts?text=Hello&voice=..&rate=1&lang=en-US   → audio/mpeg
 *   POST /tts   body: {"text":"Hello","voice":"...","rate":1,"lang":"en-US"} | 纯文本
 *
 * 例：
 *   curl "http://127.0.0.1:7788/tts?text=Hello%20world" -o hello.mp3
 *   curl -X POST http://127.0.0.1:7788/tts -H "Content-Type: application/json" -d '{"text":"Hello"}' -o hello.mp3
 */

import { createServer } from 'node:http'
import { EDGE_VOICES, synthesizeEdgeMp3 } from '../server/utils/edgeTts.ts'

const args = process.argv.slice(2)
function arg(name, fallback) {
  const at = args.indexOf(name)
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback
}

const PORT = Number(arg('--port', process.env.PORT || 7788))
const HOST = arg('--host', '127.0.0.1')

const CACHE_LIMIT = 300
const cache = new Map()
const inflight = new Map()

function remember(key, audio) {
  cache.set(key, audio)
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value
    if (!oldest) break
    cache.delete(oldest)
  }
}

async function synthesize(key, options) {
  let task = inflight.get(key)
  if (!task) {
    task = synthesizeEdgeMp3(options)
    inflight.set(key, task)
    task.finally(() => inflight.delete(key)).catch(() => {})
  }
  return task
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Access-Control-Allow-Origin': '*',
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > 1_000_000) {
        reject(new Error('body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function handleTts(res, params) {
  const text = String(params.text ?? '').trim()
  if (!text) return sendJson(res, 400, { error: 'missing text' })
  if (text.length > 2000) return sendJson(res, 400, { error: 'text too long (max 2000 chars)' })

  const voice = String(params.voice ?? '')
  const lang = String(params.lang ?? 'en-US')
  const rate = Number(params.rate ?? 1) || 1
  const volume = Number(params.volume ?? 100) || 100
  const key = `${voice}|${lang}|${rate}|${volume}|${text}`

  const cached = cache.get(key)
  if (cached) {
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': cached.length,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    })
    return res.end(cached)
  }

  try {
    const audio = await synthesize(key, { text, voice: voice || undefined, lang, rate, volume })
    remember(key, audio)
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg',
      'Content-Length': audio.length,
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*',
    })
    res.end(audio)
  } catch (error) {
    sendJson(res, 502, { error: String(error?.message || error) })
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    })
    return res.end()
  }

  if (url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, voices: Object.keys(EDGE_VOICES).length })
  }

  if (url.pathname === '/voices') {
    return sendJson(res, 200, {
      voices: Object.entries(EDGE_VOICES).map(([id, label]) => ({ id, label })),
    })
  }

  if (url.pathname === '/tts') {
    if (req.method === 'POST') {
      const raw = await readBody(req).catch(error => {
        sendJson(res, 400, { error: String(error?.message || error) })
        return null
      })
      if (raw === null) return
      let params = {}
      const type = String(req.headers['content-type'] || '')
      if (type.includes('application/json')) {
        try {
          params = JSON.parse(raw)
        } catch {
          return sendJson(res, 400, { error: 'invalid json' })
        }
      } else {
        params = { text: raw }
      }
      return handleTts(res, { ...Object.fromEntries(url.searchParams), ...params })
    }
    return handleTts(res, Object.fromEntries(url.searchParams))
  }

  sendJson(res, 404, { error: 'not found', paths: ['/tts', '/voices', '/health'] })
})

server.listen(PORT, HOST, () => {
  console.log(`edge-tts 已启动：http://${HOST}:${PORT}`)
  console.log(`  试一下：curl "${'http://' + HOST + ':' + PORT}/tts?text=Hello%20world" -o hello.mp3`)
})
