/**
 * 微软 Edge 神经语音合成（零依赖，纯 Node）。
 *
 * 用途：给本项目和任何外部程序提供「文字 → MP3」的能力，不用装 ffmpeg、
 * 不用任何 npm 包，也不依赖本机的语音引擎。
 *
 * 三个必须遵守的约束（都是实测出来的，改错任何一条都会 403）：
 * 1. 必须用桌面 Edge 的 UA，Chrome/Firefox/Safari/无 UA 一律 403；
 * 2. 必须走 speech.platform.bing.com 这个旧端点（Host 头要正确），
 *    新端点 api.msedgeservices.com 需要伪造 Host，纯 HTTP 栈做不到；
 * 3. 必须带 V2 版 Sec-MS-GEC 令牌（V1 已废弃，返回 403/429）。
 */

import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { request as httpsRequest, type ClientRequest } from 'node:https'

const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4'
const CHROMIUM_FULL_VERSION = '143.0.3650.75'
const SEC_MS_GEC_VERSION = `2-${CHROMIUM_FULL_VERSION}`
const WINDOWS_FILE_TIME_EPOCH = BigInt(11644473600)
const TOKEN_WINDOW_SECONDS = BigInt(300)
const TOKEN_PREFIX = 'Copyright (C) Microsoft Corporation. All rights reserved.'
const HOST = 'speech.platform.bing.com'
const PATH = '/consumer/speech/synthesize/readaloud/edge/v1'
const OUTPUT_FORMAT = 'audio-24khz-48kbitrate-mono-mp3'
const EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'

export const EDGE_VOICES = {
  'en-US-AriaNeural': '英文·女声 Aria（默认）',
  'en-US-GuyNeural': '英文·男声 Guy',
  'en-US-JennyNeural': '英文·女声 Jenny',
  'en-GB-SoniaNeural': '英音·女声 Sonia',
  'en-GB-RyanNeural': '英音·男声 Ryan',
  'zh-CN-XiaoxiaoNeural': '中文·女声 晓晓',
  'zh-CN-YunxiNeural': '中文·男声 云希',
} as const

export type EdgeVoice = keyof typeof EDGE_VOICES

export interface EdgeTtsOptions {
  text: string
  /** 音色，默认按 lang 选 en-US-AriaNeural / zh-CN-XiaoxiaoNeural */
  voice?: string
  /** 语速倍率，1 为常速，0.5–2 之间 */
  rate?: number
  /** 音量 0–100，默认 100 */
  volume?: number
  /** 语言，默认 en-US */
  lang?: string
  timeoutMs?: number
  signal?: AbortSignal
}

/* ------------------------------------------------------------------ */
/* Sec-MS-GEC V2 令牌                                                  */
/* ------------------------------------------------------------------ */

const COEFFICIENTS: Array<[number, number]> = [
  [0xE82E91B1, 0xB32700D0],
  [0x44DE24C6, 0x88DFF51D],
  [0x3BEB65BC, 0x29514038],
  [0xC89C5933, 0xB328CBDF],
  [0x8D1EC211, 0xD405B4D5],
  [0x314EF5D5, 0x26E55F3C],
  [0xE92491B1, 0x607801C6],
  [0xF0A5B9D5, 0x82B2C1FB],
  [0x06064CF3, 0xFA51A3DA],
  [0xDA79FA60, 0x207CC464],
  [0xBED20560, 0x3C3C74F3],
  [0x89F9C9F8, 0xD2D14B61],
  [0x35FA38C6, 0xBB04A2C1],
  [0xCB49E3C6, 0xC5626167],
]

const mul = Math.imul
const rol16 = (x: number) => ((x << 16) | (x >>> 16)) >>> 0

function cs64Digest(data: Buffer, shaDigest: Buffer): Buffer {
  const keyA = (shaDigest.readUInt32LE(0) | 1) >>> 0
  const keyB = (shaDigest.readUInt32LE(4) | 1) >>> 0
  const factors = [mul(keyA, 0x82893933) >>> 0, mul(keyB, 0x82893933) >>> 0]

  const terms: number[] = COEFFICIENTS.map(([coefficient], i) => mul(coefficient, factors[i % 2]) >>> 0)
  const offsets: number[] = COEFFICIENTS.map(([, offset]) => offset)

  const padded = Buffer.alloc(Math.ceil((data.length + 1) / 8) * 8)
  padded.set(data, 1)
  for (let i = 0; i < padded.length / 4; i++) {
    const word = padded.readUInt32LE(i * 4)
    let term = mul(word, i % 2 === 0 ? keyA : keyB)
    let offset = mul(rol16(word), i % 2 === 0 ? 0xEF0569FB : 0xC31713DB)
    if (i === 0) {
      term = (term + mul(0xF2F90B1A, factors[0]!)) >>> 0
      offset = (offset + 0x0B1A0000) >>> 0
    }
    terms.push(term >>> 0)
    offsets.push(offset >>> 0)
  }

  let swapAcc = 0
  let swapLast = 0
  let state = 0
  let acc = 0
  for (let i = 0; i < terms.length; i += 2) {
    const x = terms[i]!
    const y = terms[i + 1]!
    let t = rol16((offsets[i]! + x) >>> 0)
    let q = mul(t, 0x76F50F34)
    swapAcc += (mul(rol16(q), 0xC3EFEA97) + q) >>> 0
    t = rol16((offsets[i + 1]! + y) >>> 0)
    q = mul(t, 0x1881CE3C)
    swapLast = (mul(rol16(q), 0x35BD1EC9) + q) >>> 0
    swapAcc = (swapAcc + swapLast) >>> 0
    state = (mul(state, keyA) + x) >>> 0
    for (const k of [0xCF98B111, 0x87085B9F, 0x12CEB96D, 0x257E1D83]) {
      state = mul(rol16(state), k) >>> 0
    }
    acc += state
    t = (mul(state, keyB) + y) >>> 0
    t = mul(rol16(t), 0xA27416F5) >>> 0
    t = mul(rol16(t), 0xD38396FF) >>> 0
    state = mul(rol16(mul(rol16(t), 0x7C932B89)), 0xBFA49F69) >>> 0
    acc = (acc + state) >>> 0
  }

  const result = Buffer.allocUnsafe(8)
  result.writeUInt32LE((swapLast ^ state) >>> 0, 0)
  result.writeUInt32LE((swapAcc ^ acc) >>> 0, 4)
  return result
}

let tokenCache = { value: '', expires: 0 }

function secMsGecToken() {
  const now = Date.now()
  if (tokenCache.value && now < tokenCache.expires) return tokenCache.value

  const epochSeconds = BigInt(Math.floor(now / 1000)) + WINDOWS_FILE_TIME_EPOCH
  const rounded = epochSeconds - (epochSeconds % TOKEN_WINDOW_SECONDS)
  const ticks = rounded * BigInt(10000000)
  const data = Buffer.from(`${ticks}${TRUSTED_CLIENT_TOKEN}`, 'ascii')
  const sha = createHash('sha256').update(TOKEN_PREFIX, 'ascii').update(data).digest()
  const value = `${cs64Digest(data, sha).toString('hex').toUpperCase()}-${sha.toString('hex').toUpperCase()}`
  tokenCache = { value, expires: now + 240000 }
  return value
}

/* ------------------------------------------------------------------ */
/* 最小 WebSocket 客户端（只实现合成需要的那部分）                      */
/* ------------------------------------------------------------------ */

type WsHandlers = {
  onOpen: () => void
  onText: (text: string) => void
  onBinary: (data: Buffer) => void
  onError: (error: Error) => void
  onClose: (code: number, reason: string) => void
}

interface MiniSocket {
  send: (text: string) => void
  close: () => void
}

function encodeFrame(payload: Buffer, opcode: number): Buffer {
  const length = payload.length
  let headerLength = 2
  if (length >= 126 && length < 65536) headerLength += 2
  else if (length >= 65536) headerLength += 8

  const frame = Buffer.allocUnsafe(headerLength + 4 + length)
  frame[0] = 0x80 | opcode
  let offset = 2
  if (length < 126) {
    frame[1] = 0x80 | length
  } else if (length < 65536) {
    frame[1] = 0x80 | 126
    frame.writeUInt16BE(length, 2)
    offset = 4
  } else {
    frame[1] = 0x80 | 127
    frame.writeBigUInt64BE(BigInt(length), 2)
    offset = 10
  }
  const mask = randomBytes(4)
  mask.copy(frame, offset)
  for (let i = 0; i < length; i++) frame[offset + 4 + i] = payload[i]! ^ mask[i % 4]!
  return frame
}

/** 建立 WS 连接：自己写握手，避免依赖 ws 包 */
function connectWebSocket(url: string, handlers: WsHandlers): MiniSocket | null {
  const target = new URL(url)
  const key = Buffer.from(randomUUID().replace(/-/g, '').slice(0, 24)).toString('base64')

  const req: ClientRequest = httpsRequest({
    host: HOST,
    port: 443,
    path: `${target.pathname}${target.search}`,
    method: 'GET',
    headers: {
      Host: HOST,
      Upgrade: 'websocket',
      Connection: 'Upgrade',
      'Sec-WebSocket-Key': key,
      'Sec-WebSocket-Version': '13',
      'User-Agent': EDGE_UA,
      Origin: 'https://localhost',
      Pragma: 'no-cache',
      'Cache-Control': 'no-cache',
      'Accept-Encoding': 'gzip, deflate',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  })

  let closed = false
  let socket: import('node:net').Socket | null = null

  req.on('response', response => {
    // 只有 101 才是握手成功，其余（403/429）直接报错
    handlers.onError(new Error(`edge tts handshake ${response.statusCode}`))
    response.resume()
  })

  req.on('upgrade', (response, rawSocket) => {
    if (response.statusCode !== 101) {
      rawSocket.destroy()
      handlers.onError(new Error(`edge tts handshake ${response.statusCode}`))
      return
    }
    socket = rawSocket
    let pending = Buffer.alloc(0)
    let fragmentOpcode = 0
    let fragmentData: Buffer[] = []

    rawSocket.on('data', chunk => {
      pending = Buffer.concat([pending, chunk])
      for (;;) {
        if (pending.length < 2) return
        const first = pending[0]!
        const second = pending[1]!
        const fin = (first & 0x80) !== 0
        const opcode = first & 0x0f
        const masked = (second & 0x80) !== 0
        let length = second & 0x7f
        let offset = 2
        if (length === 126) {
          if (pending.length < 4) return
          length = pending.readUInt16BE(2)
          offset = 4
        } else if (length === 127) {
          if (pending.length < 10) return
          length = Number(pending.readBigUInt64BE(2))
          offset = 10
        }
        const maskOffset = offset
        if (masked) offset += 4
        if (pending.length < offset + length) return

        let payload = pending.subarray(offset, offset + length)
        if (masked) {
          const mask = pending.subarray(maskOffset, maskOffset + 4)
          payload = Buffer.from(payload.map((byte, i) => byte ^ mask[i % 4]!))
        }
        pending = pending.subarray(offset + length)

        if (opcode === 0x9) {
          // ping → pong
          socket?.write(encodeFrame(payload, 0xa))
          continue
        }
        if (opcode === 0xa) continue
        if (opcode === 0x8) {
          const code = length >= 2 ? payload.readUInt16BE(0) : 1006
          const reason = length > 2 ? payload.subarray(2).toString('utf8') : ''
          closed = true
          handlers.onClose(code, reason)
          rawSocket.destroy()
          return
        }
        // 分片：0x0 表示续帧
        if (opcode !== 0) {
          fragmentOpcode = opcode
          fragmentData = [payload]
        } else {
          fragmentData.push(payload)
        }
        if (!fin) continue
        const full = fragmentData.length === 1 ? fragmentData[0]! : Buffer.concat(fragmentData)
        const finalOpcode = fragmentOpcode
        fragmentOpcode = 0
        fragmentData = []
        if (finalOpcode === 0x1) handlers.onText(full.toString('utf8'))
        else if (finalOpcode === 0x2) handlers.onBinary(full)
      }
    })

    rawSocket.on('error', error => {
      if (!closed) handlers.onError(error instanceof Error ? error : new Error(String(error)))
    })
    rawSocket.on('close', () => {
      if (!closed) handlers.onClose(1006, 'socket closed')
    })

    handlers.onOpen()
  })

  req.on('error', (error: Error) => {
    if (!closed) handlers.onError(error)
  })
  req.end()

  return {
    send(text: string) {
      if (!socket || closed) return
      socket.write(encodeFrame(Buffer.from(text, 'utf8'), 0x1))
    },
    close() {
      if (closed) return
      closed = true
      try {
        socket?.write(encodeFrame(Buffer.alloc(0), 0x8))
        socket?.end()
      } catch {
        /* 已经断了 */
      }
    },
  }
}

/* ------------------------------------------------------------------ */
/* 对外接口                                                            */
/* ------------------------------------------------------------------ */

function escapeXml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 按语言挑默认音色：英式用 Sonia，美式用 Aria，中文用晓晓 */
function defaultVoiceFor(lang: string) {
  const lower = lang.toLowerCase()
  if (lower.startsWith('zh')) return 'zh-CN-XiaoxiaoNeural'
  if (lower.startsWith('en-gb') || lower.startsWith('en-uk')) return 'en-GB-SoniaNeural'
  return 'en-US-AriaNeural'
}

/**
 * 把一段文字合成为 MP3。
 * 中文音色按 lang 自动选，长句不需要拆分（微软对单句没有严格字数上限）。
 */
export function synthesizeEdgeMp3(options: EdgeTtsOptions): Promise<Buffer> {
  const text = options.text?.trim()
  if (!text) return Promise.reject(new Error('empty text'))

  const lang = options.lang || 'en-US'
  const voice = options.voice || defaultVoiceFor(lang)
  const rate = Math.min(Math.max(options.rate ?? 1, 0.5), 2)
  const volume = Math.min(Math.max(options.volume ?? 100, 0), 100)
  const timeoutMs = options.timeoutMs ?? 15000

  return new Promise<Buffer>((resolve, reject) => {
    const url = `wss://${HOST}${PATH}?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}`
      + `&Sec-MS-GEC=${secMsGecToken()}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`
      + `&ConnectionId=${randomUUID().replace(/-/g, '')}`

    const chunks: Buffer[] = []
    let settled = false
    let socket: MiniSocket | null = null

    const finish = (error?: Error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onAbort)
      socket?.close()
      if (error) return reject(error)
      if (!chunks.length) return reject(new Error('empty audio'))
      resolve(Buffer.concat(chunks))
    }

    const onAbort = () => finish(new DOMException('The operation was aborted.', 'AbortError'))
    const timer = setTimeout(() => finish(new Error('timeout')), timeoutMs)

    if (options.signal) {
      if (options.signal.aborted) return finish(new DOMException('The operation was aborted.', 'AbortError'))
      options.signal.addEventListener('abort', onAbort, { once: true })
    }

    socket = connectWebSocket(url, {
      onOpen: () => {
        socket!.send(
          'Content-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n'
          + JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
                  outputFormat: OUTPUT_FORMAT,
                },
              },
            },
          }),
        )
        socket!.send(
          `X-RequestId:${randomUUID().replace(/-/g, '')}\r\n`
          + 'Content-Type:application/ssml+xml\r\nPath:ssml\r\n\r\n'
          + `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">`
          + `<voice name="${voice}"><prosody rate="${Math.round((rate - 1) * 100)}%" volume="${volume - 100}">`
          + escapeXml(text)
          + '</prosody></voice></speak>',
        )
      },
      onText: text => {
        if (text.includes('Path:turn.end')) finish()
      },
      onBinary: frame => {
        if (frame.length < 2) return
        const headerLength = frame.readUInt16BE(0)
        const header = frame.subarray(2, 2 + headerLength).toString('utf8')
        const payload = frame.subarray(2 + headerLength)
        if (!payload.length) return
        if (!header.includes('Path:') || header.includes('Path:audio')) chunks.push(payload)
      },
      onError: error => finish(error),
      onClose: (code, reason) => finish(new Error(`closed ${code}${reason ? ` ${reason}` : ''}`)),
    })
  })
}
