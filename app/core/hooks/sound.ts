import { onMounted, watchEffect } from 'vue'
import { useSettingStore } from '../stores/setting'
import { ref } from 'vue'

import { ENV, PronunciationApi, SoundFileOptions } from '../config/env'
import { Toast } from '@/base'

/**
 * 获取当前浏览器的 OS+浏览器 组合 key，用于 ttsVoiceMap 的索引
 * 返回如 "mac+chrome" / "windows+edge" / "ios+safari" 等固定组合
 */
export function getBrowserKey(): string {
  if (typeof navigator === 'undefined') return 'unknown+unknown'
  const ua = navigator.userAgent

  let os = 'unknown'
  if (/iPad|iPhone|iPod/.test(ua)) {
    os = 'ios'
  } else if (/Android/.test(ua)) {
    os = 'android'
  } else if (/Macintosh|Mac OS X/.test(ua)) {
    os = 'mac'
  } else if (/Windows/.test(ua)) {
    os = 'windows'
  } else if (/Linux/.test(ua)) {
    os = 'linux'
  }

  let browser = 'unknown'
  if (/Edg\//.test(ua)) {
    browser = 'edge'
  } else if (/OPR\/|Opera/.test(ua)) {
    browser = 'opera'
  } else if (/Chrome\//.test(ua)) {
    browser = 'chrome'
  } else if (/Firefox\//.test(ua)) {
    browser = 'firefox'
  } else if (/Safari\//.test(ua)) {
    browser = 'safari'
  }

  return `${os}+${browser}`
}

export function useSound(audioSrcList?: string[], audioFileLength?: number) {
  let audioList = ref<HTMLAudioElement[]>([])
  let audioLength = ref(1)
  let index = ref(0)

  onMounted(() => {
    if (audioSrcList) setAudio(audioSrcList, audioFileLength)
  })

  //这里同一个音频弄好几份是为了快速打字是，可同时发音
  function setAudio(audioSrcList2: string[], audioFileLength2?: number) {
    //@ts-ignore
    if (import.meta.server) return
    if (audioFileLength2) audioLength.value = audioFileLength2
    audioList.value = []
    for (let i = 0; i < audioLength.value; i++) {
      audioSrcList2.map(src => audioList.value.push(new Audio(ENV.RESOURCE_URL + src)))
    }
    index.value = 0
  }

  function play(volume: number = 100) {
    index.value++
    if (audioList.value.length > 1 && audioList.value.length !== audioLength.value) {
      let htmlAudioElement = audioList.value[index.value % audioList.value.length]
      if (htmlAudioElement) {
        htmlAudioElement.volume = volume / 100
        void htmlAudioElement.play().catch(() => {})
      }
    } else {
      let htmlAudioElement1 = audioList.value[index.value % audioLength.value]
      if (htmlAudioElement1) {
        htmlAudioElement1.volume = volume / 100
        void htmlAudioElement1.play().catch(() => {})
      }
    }
  }

  return { play, setAudio }
}

let keyboardPlayFn: ((volume: number) => void) | null = null
export function usePlayKeyboardAudio() {
  const settingStore = useSettingStore()

  if (!keyboardPlayFn) {
    const { play, setAudio } = useSound()

    watchEffect(() => {
      if (!settingStore.keyboardSound) return
      if (!SoundFileOptions.find(v => v.label === settingStore.keyboardSoundFile)) {
        settingStore.keyboardSoundFile = '机械键盘2'
      }
      let urlList = getAudioFileUrl(settingStore.keyboardSoundFile)
      setAudio(urlList, urlList.length === 1 ? 4 : 1)
    })

    keyboardPlayFn = play
  }

  function playAudio() {
    if (settingStore.keyboardSound) {
      keyboardPlayFn!(settingStore.keyboardSoundVolume)
    }
  }

  return playAudio
}

let playBeep = null
export function usePlayBeep() {
  const settingStore = useSettingStore()
  if (!playBeep) {
    const { play } = useSound([`/sound/beep.wav`], 1)
    playBeep = play
  }

  function playAudio() {
    if (settingStore.effectSound) {
      playBeep(settingStore.effectSoundVolume)
    }
  }

  return playAudio
}

export function usePlayCorrect() {
  const settingStore = useSettingStore()
  const { play } = useSound([`/sound/correct.wav`], 1)

  function playAudio() {
    if (settingStore.effectSound) {
      play(settingStore.effectSoundVolume)
    }
  }

  return playAudio
}

const activeWordPlayCountMap = new Map<string, number>()
let resetWordPlayCountTimer = -1

export function resetActiveWordPlayCount(word: string) {
  if (!word) return
  activeWordPlayCountMap.delete(word.trim().toLowerCase())
}

let cachedWordAudio: HTMLAudioElement | null = null
let cachedTtsAudio: HTMLAudioElement | null = null
let wordPlaybackGeneration = 0
let ttsPlaybackGeneration = 0

function getCachedWordAudio(): HTMLAudioElement | null {
  if (!cachedWordAudio && typeof Audio !== 'undefined') {
    cachedWordAudio = new Audio()
  }
  return cachedWordAudio
}

function getCachedTtsAudio(): HTMLAudioElement | null {
  if (!cachedTtsAudio && typeof Audio !== 'undefined') {
    cachedTtsAudio = new Audio()
  }
  return cachedTtsAudio
}

export function cancelWordPracticeAudio() {
  wordPlaybackGeneration++
  ttsPlaybackGeneration++
  if (typeof speechSynthesis !== 'undefined') {
    speechSynthesis.pause()
    speechSynthesis.cancel()
  }
  const wordAudio = getCachedWordAudio()
  if (wordAudio) {
    wordAudio.onended = null
    wordAudio.onerror = null
    wordAudio.pause()
    wordAudio.currentTime = 0
  }
  // 同时打断正在播放的例句/短语音频
  const ttsAudio = getCachedTtsAudio()
  if (ttsAudio) {
    ttsAudio.onended = null
    ttsAudio.onerror = null
    ttsAudio.pause()
    ttsAudio.currentTime = 0
  }
}

export function usePlayWordAudio() {
  const settingStore = useSettingStore()

  onMounted(() => {
    // @ts-ignore SSR guard
    if (import.meta.server) return
    getCachedWordAudio()
  })

  function playAudio(word: string, handle: boolean = true, onEnd?: () => void, onPlay?: () => void) {
    const wordAudio = getCachedWordAudio()
    if (!word || !wordAudio) return
    cancelWordPracticeAudio()
    const generation = ++wordPlaybackGeneration
    let playbackRate = settingStore.wordSoundSpeed
    if (handle) {
      const key = word.trim().toLowerCase()
      const count = activeWordPlayCountMap.get(key) ?? 0
      if (count % 3 !== 0) {
        playbackRate = playbackRate * 0.75
        Toast.success('0.75倍速播放')
      } else {
        Toast.closeAll()
      }
      activeWordPlayCountMap.set(key, count + 1)

      //5秒后重置，以免隔了很久播放，还是0.75倍
      clearTimeout(resetWordPlayCountTimer)
      resetWordPlayCountTimer = setTimeout(() => {
        activeWordPlayCountMap.set(key, 0)
      }, 5000)
    }
    // console.log('playAudio-handle', handle, playbackRate)
    let url = `${PronunciationApi}${word}&type=2`
    if (settingStore.soundType === 'uk') {
      url = `${PronunciationApi}${word}&type=1`
    }
    let onended = () => {
      if (generation !== wordPlaybackGeneration) return
      onEnd?.()
    }
    wordAudio.onended = onended
    wordAudio.onplay = () => onPlay?.()
    wordAudio.onerror = () => {
      if (generation !== wordPlaybackGeneration) return
      const ttsPlay = useTTsPlayAudio()
      ttsPlay(word, { rate: playbackRate, onEnd: onended })
    }
    wordAudio.src = url
    wordAudio.volume = settingStore.wordSoundVolume / 100
    wordAudio.playbackRate = playbackRate
    void wordAudio.play()
  }

  return playAudio
}

function getVoicesAsync() {
  return new Promise<SpeechSynthesisVoice[]>(resolve => {
    if (typeof speechSynthesis === 'undefined') return resolve([])
    const voices = speechSynthesis.getVoices()
    if (voices.length) return resolve(voices)

    // 部分浏览器（无语音包）永远不会触发 onvoiceschanged，必须超时兜底，否则会一直不出声
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      resolve(speechSynthesis.getVoices())
    }, 900)
    speechSynthesis.onvoiceschanged = () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(speechSynthesis.getVoices())
    }
  })
}

export interface TTsPlayOptions {
  rate?: number
  volume?: number
  pitch?: number
  lang?: string
  onEnd?: () => void
}

// ============ 例句/短语朗读音源（多平台轮换） ============
// 浏览器内置 speechSynthesis 在部分环境（无语音包、精简版系统）完全无声，
// 因此网页端与 APK 统一改为「在线音源优先 + 系统语音兜底」，
// 并按可用性在多个免费平台之间轮换，避免单一平台限流。
export type TtsRemoteId = 'microsoft' | 'youdao' | 'baidu' | 'sogou' | 'google'

interface TtsRemoteProvider {
  id: TtsRemoteId
  label: string
  /** 单次请求最大字符数，超出则跳过该音源 */
  maxChars?: number
  build: (text: string, opts: { type: 1 | 2; lang: string; spd: number }) => string
}

/** 服务端 /api/tts 是否可用：静态导出的 APK 里没有 Nitro，只能走在线直链 */
function canUseServerTts() {
  if (typeof window === 'undefined') return false
  const cap = (globalThis as any).Capacitor
  if (cap?.isNativePlatform?.()) return false
  if (location.protocol === 'file:' || location.protocol === 'capacitor:') return false
  return true
}

export const TTS_REMOTE_PROVIDERS: TtsRemoteProvider[] = [
  {
    // 微软神经语音：音质和连读最自然，但只有带 Nitro 服务端的网页/EXE 能走
    id: 'microsoft',
    label: '微软',
    maxChars: 2000,
    build: (text, o) =>
      `/api/tts?text=${encodeURIComponent(text)}&lang=${o.lang}&rate=${(o.spd / 3).toFixed(2)}`,
  },
  {
    id: 'youdao',
    label: '有道',
    build: (text, o) => `${PronunciationApi}${encodeURIComponent(text)}&type=${o.type}`,
  },
  {
    id: 'baidu',
    label: '百度',
    maxChars: 600,
    build: (text, o) =>
      `https://fanyi.baidu.com/gettts?lan=${o.lang}&text=${encodeURIComponent(text)}&spd=${o.spd}&source=web`,
  },
  {
    id: 'sogou',
    label: '搜狗',
    maxChars: 600,
    build: (text, o) =>
      `https://fanyi.sogou.com/reventondc/synthesis?text=${encodeURIComponent(text)}&speed=${o.spd}&lang=${o.lang}&from=translateweb&speaker=6`,
  },
  {
    id: 'google',
    label: '谷歌',
    maxChars: 180,
    build: (text, o) =>
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${o.lang}&ttsspeed=${o.spd}&q=${encodeURIComponent(text)}`,
  },
]

/** 音源失败冷却（毫秒）：失败后 10 分钟内不再优先尝试 */
const TTS_FAIL_COOLDOWN = 10 * 60 * 1000
const ttsFailUntil = new Map<string, number>()
/** 轮换游标，持久化到 localStorage，避免每次刷新都从同一个音源开始 */
const TTS_CURSOR_KEY = 'tw_tts_rotate_cursor'
/** 曾经成功出声的音源，持久化，用来把轮换限制在「确实能用」的平台之间 */
const TTS_OK_KEY = 'tw_tts_ok_sources'
/** 首次使用时的静态优先顺序：按国内可达性从高到低 */
const TTS_DEFAULT_ORDER: TtsRemoteId[] = ['youdao', 'baidu', 'sogou', 'google']

function readTtsCursor() {
  try {
    return Number(localStorage.getItem(TTS_CURSOR_KEY) ?? '0') || 0
  } catch {
    return 0
  }
}

function writeTtsCursor(value: number) {
  try {
    localStorage.setItem(TTS_CURSOR_KEY, String(value))
  } catch {
    // ignore
  }
}

function readTtsOkSources(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(TTS_OK_KEY) ?? '[]')
    return Array.isArray(list) ? list.filter(v => typeof v === 'string') : []
  } catch {
    return []
  }
}

function markTtsFail(id: string) {
  ttsFailUntil.set(id, Date.now() + TTS_FAIL_COOLDOWN)
}

function markTtsOk(id: string) {
  ttsFailUntil.delete(id)
  if (id === 'custom') return
  const list = readTtsOkSources()
  if (list.includes(id)) return
  try {
    localStorage.setItem(TTS_OK_KEY, JSON.stringify([...list, id]))
  } catch {
    // ignore
  }
}

/** 按设置与健康度生成候选音源顺序，最后追加系统语音兜底 */
function buildTtsQueue(text: string, settingStore: ReturnType<typeof useSettingStore>): string[] {
  const source = settingStore.ttsSource || 'auto'
  if (source === 'system') return ['system']

  const now = Date.now()
  const healthy = TTS_REMOTE_PROVIDERS.filter(
    p =>
      (p.id !== 'microsoft' || canUseServerTts()) &&
      (ttsFailUntil.get(p.id) ?? 0) < now &&
      (!p.maxChars || text.length <= p.maxChars)
  ).map(p => p.id)

  if (source === 'custom') {
    if (settingStore.ttsCustomUrl?.trim()) return ['custom', ...healthy, 'system']
    return [...healthy, 'system']
  }
  if (source !== 'auto') {
    const others = healthy.filter(id => id !== source)
    return [source, ...others, 'system']
  }

  // 自动模式：优先在「曾经成功过」的音源之间轮换；一次都没成功过则按静态优先级来，
  // 避免每个平台都等一遍超时（首句要等十几秒才出声）。
  const okSet = readTtsOkSources()
  const okHealthy = healthy.filter(id => okSet.includes(id))
  const pool = okHealthy.length
    ? okHealthy
    : healthy.length
      ? healthy
      : TTS_DEFAULT_ORDER.filter(id => TTS_REMOTE_PROVIDERS.some(p => p.id === id))
  const ordered = pool.length === 1 ? pool : (() => {
    const start = readTtsCursor() % pool.length
    writeTtsCursor((start + 1) % pool.length)
    return [...pool.slice(start), ...pool.slice(0, start)]
  })()
  const rest = TTS_REMOTE_PROVIDERS.map(p => p.id).filter(id => !ordered.includes(id))
  const queue = [...ordered, ...rest, 'system']

  // 有服务端时把微软顶到最前：音质最好，且不需要跨域直连第三方
  if (canUseServerTts() && healthy.includes('microsoft')) {
    const at = queue.indexOf('microsoft')
    if (at > 0) {
      queue.splice(at, 1)
      queue.unshift('microsoft')
    }
  }
  return queue
}

function buildCustomTtsUrl(text: string, settingStore: ReturnType<typeof useSettingStore>) {
  const template = settingStore.ttsCustomUrl?.trim()
  if (!template) return ''
  return template.includes('{text}')
    ? template.replace('{text}', encodeURIComponent(text))
    : template + encodeURIComponent(text)
}

export function useTTsPlayAudio() {
  const settingStore = useSettingStore()

  function getTtsRequestOptions() {
    return {
      type: (settingStore.soundType === 'uk' ? 1 : 2) as 1 | 2,
      lang: settingStore.soundType === 'uk' ? 'en-GB' : 'en-US',
      spd: Math.min(Math.max(Math.round((settingStore.sentenceSoundSpeed || 1) * 3), 1), 9),
    }
  }

  function speakSystem(
    text: string,
    options: TTsPlayOptions,
    generation: number,
    onEnd: () => void,
    onFail: () => void
  ) {
    if (typeof speechSynthesis === 'undefined') return onFail()
    const rate = options.rate ?? settingStore.sentenceSoundSpeed
    const volume = options.volume ?? settingStore.sentenceSoundVolume / 100
    let done = false
    const finish = () => {
      if (done) return
      done = true
      onEnd()
    }
    getVoicesAsync().then((voices: SpeechSynthesisVoice[]) => {
      if (generation !== ttsPlaybackGeneration) return
      if (!Array.isArray(voices) || !voices.length) return onFail()
      speechSynthesis.cancel()
      const msg = new SpeechSynthesisUtterance(text)
      msg.rate = rate
      msg.volume = volume
      msg.pitch = options.pitch ?? 1
      msg.lang = options.lang ?? 'en-US'
      msg.onend = finish
      msg.onerror = () => (done ? undefined : onFail())
      const browserKey = getBrowserKey()
      const savedVoiceName = settingStore?.ttsVoiceMap?.find(v => v.key === browserKey)?.voice
      const savedVoice = savedVoiceName ? voices.find(v => v.name === savedVoiceName) : undefined
      if (savedVoice) {
        msg.voice = savedVoice
      } else {
        const enVoices = voices.filter(v => v.lang?.toLowerCase().startsWith('en'))
        if (enVoices.length) {
          msg.voice = enVoices.find(v => v.name.includes('US') || v.name.includes('Emma')) ?? enVoices[0]
        }
      }
      speechSynthesis.speak(msg)
    })
  }

  function tryRemoteAudio(
    audio: HTMLAudioElement,
    id: string,
    url: string,
    options: TTsPlayOptions,
    generation: number,
    onEnd: () => void,
    onFail: () => void
  ) {
    audio.onended = null
    audio.onerror = null
    audio.onplaying = null
    audio.pause()
    audio.currentTime = 0

    let settled = false
    let started = false
    // 2200ms 内没有真正开始播放（被墙、返回非音频、限流）就换下一个音源
    const guard = setTimeout(() => {
      if (settled || started) return
      settled = true
      audio.onended = null
      audio.onerror = null
      audio.onplaying = null
      audio.pause()
      markTtsFail(id)
      onFail()
    }, 2200)

    audio.onplaying = () => {
      if (started) return
      started = true
      clearTimeout(guard)
      markTtsOk(id)
    }
    audio.onended = () => {
      if (generation !== ttsPlaybackGeneration) {
        // 播放权已被新的朗读接管：这一段按结束处理，别让调用方挂在等待里
        onEnd()
        return
      }
      if (!started) {
        markTtsFail(id)
        onFail()
        return
      }
      onEnd()
    }
    audio.onerror = () => {
      if (settled || started) return
      settled = true
      clearTimeout(guard)
      markTtsFail(id)
      onFail()
    }

    audio.src = url
    audio.volume = options.volume ?? settingStore.sentenceSoundVolume / 100
    audio.playbackRate = Math.min(Math.max(options.rate ?? settingStore.sentenceSoundSpeed ?? 1, 0.5), 3)
    void audio.play().catch(() => {
      // 自动播放被拦截或音源不可用：立刻换下一个音源，不要干等
      if (settled || started) return
      settled = true
      clearTimeout(guard)
      markTtsFail(id)
      onFail()
    })
  }

  function play(text: string, options: TTsPlayOptions = {}) {
    // 没有文本或拿不到音频元素时也要回调结束，否则调用方（自动学习例句推进）会永远等下去
    if (!text) return options.onEnd?.()
    const audio = getCachedTtsAudio()
    if (!audio) return options.onEnd?.()
    const generation = ++ttsPlaybackGeneration
    const queue = buildTtsQueue(text, settingStore)
    const requestOptions = getTtsRequestOptions()
    let cursor = 0
    let ended = false
    const finish = () => {
      if (ended) return
      ended = true
      // 即使播放权已被新的朗读接管，也必须回调结束；否则调用方（自动学习读例句后推进）会一直等下去
      options.onEnd?.()
    }
    const next = () => {
      if (generation !== ttsPlaybackGeneration) return finish()
      if (cursor >= queue.length) return finish()
      const id = queue[cursor++]
      if (id === 'system') return speakSystem(text, options, generation, finish, next)
      const url =
        id === 'custom'
          ? buildCustomTtsUrl(text, settingStore)
          : (TTS_REMOTE_PROVIDERS.find(p => p.id === id)?.build(text, requestOptions) ?? '')
      if (!url) return next()
      tryRemoteAudio(audio, id, url, options, generation, finish, next)
    }
    next()
  }

  return play
}

export function usePlayAudio(url: string) {
  void new Audio(url).play().catch(() => {})
}

export function getAudioFileUrl(name: string) {
  if (name === '机械键盘') {
    return [
      `/sound/key-sounds/jixie/机械0.mp3`,
      `/sound/key-sounds/jixie/机械1.mp3`,
      `/sound/key-sounds/jixie/机械2.mp3`,
      `/sound/key-sounds/jixie/机械3.mp3`,
    ]
  } else {
    return [`/sound/key-sounds/${name}.mp3`]
  }
}
