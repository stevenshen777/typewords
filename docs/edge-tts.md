# 微软 Edge 神经语音接口

零依赖的「文字 → MP3」能力，给本项目和任何外部程序用。不装 npm 包、不装 ffmpeg、不依赖本机语音引擎，联网即可。

## 文件

| 文件 | 作用 |
|---|---|
| `server/utils/edgeTts.ts` | 核心实现：令牌生成 + 最小 WebSocket 客户端 + 合成函数 `synthesizeEdgeMp3()` |
| `server/api/tts.get.ts` | Nuxt 服务端接口 `GET /api/tts`，带内存缓存与并发去重 |
| `scripts/edge-tts-server.mjs` | 独立 HTTP 服务，任何语言都能调（复制走这两个文件即可） |

零依赖指的是不需要 `ws` / `axios` / `node-edge-tts` 之类，只用 Node 内置的 `node:https` 和 `node:crypto` 自己完成 WebSocket 握手与帧编解码。

## 一、Nuxt 内部接口（网页、EXE 直接可用）

`app/core/hooks/sound.ts` 已经接进朗读队列：有服务端时「微软」排在第一位，失败自动轮到有道 / 百度 / 搜狗 / 谷歌，最后系统语音兜底。静态导出的 APK 没有 Nitro，会自动跳过微软这一源。

```
GET /api/tts?text=Hello%20world&lang=en-US&rate=1&voice=en-US-AriaNeural
```

| 参数 | 必填 | 说明 |
|---|---|---|
| `text` | 是 | 要朗读的文字，最长 2000 字符 |
| `lang` | 否 | `en-US`（默认）/ `en-GB` / `zh-CN`，决定默认音色 |
| `voice` | 否 | 指定音色会覆盖 `lang` 的默认选择，见下表 |
| `rate` | 否 | 语速倍率，0.5–2，默认 1 |
| `volume` | 否 | 音量 0–100，默认 100 |

返回：`200 audio/mpeg`（`Cache-Control: public, max-age=86400`）；缺 `text` 或超长返回 `400`，合成失败返回 `502 {"error": "..."}`。

页面里直接当音频地址用：

```html
<audio src="/api/tts?text=Hello%20world&lang=en-US" controls></audio>
```

```ts
const audio = new Audio(`/api/tts?text=${encodeURIComponent(text)}&lang=en-US&rate=0.9`)
await audio.play()
```

## 二、独立 HTTP 服务（给别的程序调用）

```bash
pnpm tts:serve                 # 等价于 node scripts/edge-tts-server.mjs
node scripts/edge-tts-server.mjs --port 9000 --host 0.0.0.0
```

默认监听 `http://127.0.0.1:7788`。需要局域网内其他机器访问时才加 `--host 0.0.0.0`。

```
GET  /health                                           → {"ok":true,"voices":7}
GET  /voices                                           → {"voices":[{"id":"en-US-AriaNeural","label":"英文·女声 Aria（默认）"}, ...]}
GET  /tts?text=Hello&voice=&rate=1&lang=en-US           → audio/mpeg
POST /tts   {"text":"Hello","lang":"zh-CN"}             → audio/mpeg
POST /tts   纯文本 body                                 → audio/mpeg
```

```bash
curl "http://127.0.0.1:7788/tts?text=Hello%20world" -o hello.mp3
curl -X POST http://127.0.0.1:7788/tts \
     -H "Content-Type: application/json" \
     -d '{"text":"今天开始朗读第二句。","lang":"zh-CN"}' -o zh.mp3
```

Python：

```python
import requests
r = requests.get("http://127.0.0.1:7788/tts", params={"text": "Hello world", "lang": "en-US"})
open("hello.mp3", "wb").write(r.content)
```

带 CORS（`Access-Control-Allow-Origin: *`），浏览器页面也能直接 `fetch`。

## 三、Node 代码里直接调用

```ts
import { synthesizeEdgeMp3, EDGE_VOICES } from './server/utils/edgeTts.ts'

const mp3: Buffer = await synthesizeEdgeMp3({
  text: 'He called the animals together.',
  voice: 'en-US-AriaNeural', // 可选
  rate: 1,                   // 0.5–2
  volume: 100,
})
writeFileSync('out.mp3', mp3)
```

Node 22 可以直接 `node xxx.ts`（原生类型剥离），不需要 ts-node / tsx。

## 四、音色

| id | 说明 |
|---|---|
| `en-US-AriaNeural` | 英文·女声 Aria（美音，默认） |
| `en-US-GuyNeural` | 英文·男声 Guy |
| `en-US-JennyNeural` | 英文·女声 Jenny |
| `en-GB-SoniaNeural` | 英音·女声 Sonia（`lang=en-GB` 时默认） |
| `en-GB-RyanNeural` | 英音·男声 Ryan |
| `zh-CN-XiaoxiaoNeural` | 中文·女声 晓晓（`lang=zh-CN` 时默认） |
| `zh-CN-YunxiNeural` | 中文·男声 云希 |

## 五、必须知道的限制

1. **只认桌面 Edge 的 UA**。Chrome / Firefox / Safari / Android / 无 UA 一律 403，实测如此。Node 侧代码里写死了 Edge UA；浏览器直连（APK）需要把 WebView 的 UA 覆盖成 Edge，见 TypeArticles 项目的 `app/utils/edgeTts.ts` 与 `capacitor.config.ts`。
2. **令牌 5 分钟一换**。`Sec-MS-GEC` 是 V2 格式（cs64 混合哈希 + SHA-256），代码里按 300 秒取整并在 4 分钟后提前换新，别自己缓存更久。V1 令牌已废弃，会返回 403/429。
3. **端点固定**。必须走 `speech.platform.bing.com` 的旧端点；新端点 `api.msedgeservices.com` 要伪造 `Host` 头，纯 HTTP 栈做不到。
4. **单次 2000 字符上限**，是接口自己加的保护，超过返回 400。长文请按句切。
5. **每次合成约 0.8–1.3 秒**，同一句第二次走缓存（10–30 ms）。`/api/tts` 缓存 300 条，独立服务同样 300 条，进程内 LRU，重启清空。
6. 这是微软消费级朗读口，非商用授权，别拿去当商用 TTS 服务。

## 六、搬到别的项目

把 `server/utils/edgeTts.ts` 和 `scripts/edge-tts-server.mjs` 两个文件一起复制，保持相对路径 `../server/utils/edgeTts.ts`，然后 `node scripts/edge-tts-server.mjs` 即可。不需要任何依赖。
