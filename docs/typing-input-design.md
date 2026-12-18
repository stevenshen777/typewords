# TypeWords 打字输入实现说明（可移植到其他程序）

> 目标：在「WebView / 浏览器 + 安卓输入法 + Type-C 或蓝牙实体键盘」这种最恶劣的组合下，做到
> **打一个字母、对应字母立刻变绿；打对就过关；空格切下一个词；退格能删；不会莫名跳页。**
>
> 本文描述的是 APK 1.3.3 的实际实现（`app/core/hooks/event.ts`、`app/core/composables/practice-words/usePracticeWordTyping.ts`、`app/core/composables/practice-words/visible-word-typing.ts`）。
> 文末给出一份不依赖框架的最小可运行实现，可直接移植。

---

## 1. 一句话架构

**一个隐藏输入框当"输入法落点"，三种事件（物理 keydown / input 值差分 / composition 结束）汇入同一条字符流，由"每种来源只允许一条通道交付同一个字符"的去重规则保证不重不漏，最后交给一个纯逻辑状态机逐字判定。**

```
物理键盘 ──keydown(真 key)──┐
                            ├─→ 去重闸门 ─→ 状态机 typeCharacter(逐字比较) ─→ 视图(绿/红)
输入法 ────input 值差分─────┤
输入法 ────composition 结束 ─┘（只补空格）
```

三层职责严格分离：

| 层 | 文件 | 职责 | 不做什么 |
|---|---|---|---|
| 采集层 | `core/hooks/event.ts` | 造输入框、抢焦点、把各种输入法行为归一成「一个字符 / 一个退格 / 一个空格」 | 不判断对错 |
| 状态机 | `practice-words/usePracticeWordTyping.ts` | 输入串、锁定、错误、空格推进、退格、重写次数 | 不碰 DOM、不认识 KeyboardEvent |
| 字符规则 | `practice-words/visible-word-typing.ts` | 大小写归位、全角映射、单字符/整词判定 | 无状态 |

状态机只吃 `{key, code, shiftKey}` 这种纯数据，所以同一套逻辑可以搬到任何 UI（Vue / React / 小程序 / 原生）。

---

## 2. 采集层：隐藏输入框（最关键的一步）

### 2.1 为什么必须有它

安卓上第三方输入法（微信输入法、搜狗、Gboard）接管硬件键盘后，按键不再以 `keydown` 直达页面，而是先交给输入法，输入法需要一个**可编辑落点（InputConnection）**才能把字符吐出来。WebView 里如果没有聚焦的输入控件，输入法拿不到 InputConnection，整串按键被静默吞掉 —— 表现就是"一个字也打不进"。

所以页面必须常驻一个隐藏 input，并始终持有焦点。

### 2.2 为什么是 `type="password"` + `inputMode="latin"`

这是本项目踩了最多坑之后定下的组合：

| 设置 | 作用 |
|---|---|
| `type="password"` | 让系统输入法进入**直通字符**模式：不组拼音、不弹候选栏、不自动大写、不吃空格。输入法从 `com.tencent.wetype` 自动切到 `com.miui.securityinputmethod/.latin.LatinIME`（可用 `adb shell dumpsys input_method \| grep mCurMethodId` 验证）。字段本身不可见，掩码效果看不到；`.value` 照常可读 |
| `inputMode="latin"` | 提示软键盘出英文布局 |
| `autocapitalize="off"` `autocorrect=false` `spellcheck=false` `autocomplete="off"` | 关掉 iOS/安卓的自动大写、自动纠错、拼写建议（`type=text` 时这些照样会生效） |
| `tabIndex=-1` `aria-hidden` 1×1 透明 `pointerEvents:none` | 不进 Tab 序、不被读屏、不挡点击、不触发页面滚动 |
| 固定在 `top:50vh; left:50vw` | 软键盘弹出时不把页面顶飞（不要用 `left:-9999px`） |

**用 `type="text"` 时实测的失败现象**：中文拼音态下字母进候选栏，页面只能拿到"整串提交"；句首自动大写导致小写单词判错；`point of view` 的空格被输入法当成"选词"，最终得到 `pointofview ew`。

### 2.3 三条输入通道

#### 通道 A：物理键盘 keydown（真字符）

```ts
window.addEventListener('keydown', handler, {capture: true})
```

判定条件（任一成立即视为"打字"，而不是快捷键）：

```ts
(e.keyCode >= 65 && e.keyCode <= 90) ||   // A-Z
(e.keyCode >= 48 && e.keyCode <= 57) ||   // 0-9
(e.keyCode >= 96 && e.keyCode <= 105) ||  // 小键盘
['Slash','Quote','Comma','BracketLeft','BracketRight','Period','Minus','Equal','Semicolon'].includes(e.code) ||
e.code === 'Backspace' || e.key === 'Backspace' || e.keyCode === 8 ||
e.code === 'Space' ||
e.keyCode === 229
// 且 !e.ctrlKey && !e.altKey
```

命中后：`e.preventDefault()` 再交给状态机。

`keyCode === 229` 是安卓的分水岭：

```ts
if (isMobile() && e.keyCode === 229 && !/^[\x20-\x7E]$/.test(e.key)) {
  e.preventDefault()   // 必须！否则空格会去点"当前有焦点的按钮"
  return               // 软键盘此阶段不给字符，等 input 通道
}
```

- `229 + 无字符 key` → 软键盘/组合输入，keydown 阶段放弃，等 input 通道。
- `229 + 有字符 key` → 实体键盘（微信输入法也会给 229，但 `e.key` 是真实字符），必须照常输入，不能一刀切丢弃。

> 实测 1.3 版本的一处 bug：空格既没被拦、又被当按钮点击触发，结算后页面直接跳回首页。`preventDefault` 就是修这个。

#### 通道 B：input 值差分（唯一能覆盖所有输入法的通道）

不解析按键，只看输入框内容的**变化量**：

```ts
function applyValueDiff(value: string) {
  if (value === lastValue) return
  const prefix = commonPrefixLength(lastValue, value)   // 公共前缀
  const removed = lastValue.length - prefix
  for (let i = 0; i < removed; i++) dispatchChar('Backspace')   // 变短 → 派发退格
  const chars = value.slice(prefix).split('')
    .filter(ch => /[A-Za-z0-9 .,'\-]/.test(ch))          // 白名单，挡掉中文/emoji
  lastValue = value                                     // 只推进基线，不清空输入框！
  if (chars.length > 1) chars.forEach(emitBatchChar)     // 整串提交 → 逐个派发
  else if (chars.length === 1) dispatchChar(chars[0])
}
```

两个反直觉但必须遵守的细节：

1. **输入框永远不清空**。清空会让输入法把它已上屏的整词再提交一遍，新单词里就冒出上一个词的内容（实测出现 `pointofview ew`）。只维护 `lastValue` 基线，让 value 无限增长也没关系。
2. **整串提交必须逐个派发**。输入法一次塞进 5 个字母时，直接渲染会让 5 个字母同时变绿（"整词跳变"）。逐个派发才能保持逐字母变绿的视觉节奏；且这批派发要跳过按键去重窗口，否则 `ll`、`ss`、两个 `i` 会被当成重复按键吞掉。

#### 通道 C：composition 结束 → 补空格

部分输入法把空格当成"上屏/选词"，只结束组合、提交文本，**不会把空格本身写进输入框**，页面就永远等不到空格。处理：

```ts
onCompositionEnd: data => {
  if (/[^\x20-\x7E]/.test(data)) { Toast.warning('请切换到英文输入'); resetBuffer() }
  else if (data) {
    setTimeout(() => {
      if (Date.now() - lastSpaceAt < 250) return          // 刚有过真空格
      if (hiddenInput.value.endsWith(' ')) return          // 输入法已经上屏了空格
      dispatchChar(' ')                                    // 补一个
      lastValue = hiddenInput.value
    }, 220)                                                // 220ms 等输入法收尾
  }
}
```

#### 通道去重（保证"不多一个字"）

```ts
const typingHandledKeys = new Set<string>()   // 已被 keydown 消费的键
markTypingHandled(key)  →  add + 60ms 后自动删除

const emitInputKeys = new Set<string>()       // 刚由差分派发的字符（回声抑制）
dispatchChar(char)  →  add + 12ms 后自动删除
```

三处判断把它串起来：

```ts
// 1. 差分派发前：物理 keydown 已经给过这个字符，就不再派发
const dispatchChar = char => { if (typingHandledKeys.has(char)) return; ... }

// 2. 差分派发出来的合成事件打标记，keydown 处理器不给它记去重账
;(synthetic as any).__twSynthetic = true
if (!(e as any).__twSynthetic) markTypingHandled(e.key)

// 3. 窗口 keydown 入口：如果这个字符刚被差分派发过（Safari 里 input 先于 keydown），忽略它
if (emitInputKeys.has(e.key)) return
```

结果：**同一个物理按键，无论输入法走 keydown 还是走 composition/input，都只会进状态机一次。** 连续相同字母也不会被误吞（去重键按"字符"记账，且合成事件不参与记账）。

### 2.4 焦点保活

实体键盘场景下焦点一旦被夺走，输入法就吞键，页面表现为"敲字没反应"。两条保活：

```ts
// ① 轮询：每 800ms 检查一次，仅在有实体键盘、在练习页、无弹窗、焦点不在真实输入控件时才抢回
setInterval(() => {
  if (!hasHardwareKeyboard()) return
  if (!isPracticePage()) return
  if (document.querySelector('[role="dialog"], dialog[open]')) return
  const active = document.activeElement
  if (active?.closest('input, textarea, select, [contenteditable="true"]')) return
  if (hiddenInput !== document.activeElement) hiddenInput.focus()
}, 800)

// ② 手势：点练习区任意位置即聚焦（安卓软键盘必须在用户手势内 focus 才会弹出）
window.addEventListener('click', e => {
  if (!e.target.closest('#PracticeArea')) return
  hiddenInput.focus()
  setTimeout(() => hiddenInput.focus(), 160)   // 兜底，防系统收回键盘
})
```

`hasHardwareKeyboard()` 由原生层提供（Android）：

```java
Configuration cfg = getResources().getConfiguration();
return cfg.keyboard != Configuration.KEYBOARD_NOKEYS
    || cfg.hardKeyboardHidden == Configuration.HARDKEYBOARDHIDDEN_NO;

// 注入到 JS
webView.addJavascriptInterface(new HardwareKeyboardBridge(), "TwHardware");
// onConfigurationChanged 时再推一次，供 JS 感知插拔
webView.evaluateJavascript("window.__twHwKeyboard = " + hasHardwareKeyboard(), null);
```

Web 端没有这个接口时，普通桌面浏览器靠 keydown 就能工作，块里的 `try/catch` 保证不报错。

### 2.5 每换一个词，清基线

```ts
emitter.on('resetWord', () => { lastValue = ''; if (hiddenInput.value) hiddenInput.value = '' })
```

切换单词是唯一允许清空输入框的时机（此时输入法的已上屏内容已经没用），否则退格会作用到上一个词。

---

## 3. 状态机：逐字判定

### 3.1 状态

```
input            已正确输入的字符（只存正确的，所以"输入串显示为绿色"）
wrong            最后一个错误字符（红色短暂显示）
wholeInputAttempt  null=未定 / true=整词模式（遮词时）/ false=逐字模式
inputLock         本次按键处理中，防重入
```

视图层只做一件事：`剩余待输入 = word.slice(input.length + wrong.length)`，`input` 里每个字符都是绿色的。

### 3.2 单字符入口

```ts
function typeCharacter(event) {
  if (isBackspace(event)) return backspace()

  // 已锁定（词已打完 或 正在等待下一次输入）时，只接受"空格推进"
  if (inputLock) {
    if (isSpace(event) && isWordCorrect) { completeTypeWord(false); inputLock = false }
    else { /* 提示"按删除重输" / "按空格继续" */ }
    return
  }

  const target = word.word
  const pos = input.value.length
  const targetChar = target[pos]
  const letter = normalizePracticeInputCharacter(event, targetChar)   // ← 大小写归位

  if (!wholeInputAttempt) wholeInputAttempt = !isWordMasked        // 没遮词=逐字模式

  if (wholeInputAttempt) {          // 整词模式：全部打完再判
    input.value += letter
    if (input.value.length === target.length) {
      isWholeCorrect ? onComplete() : playBeep()
    }
    return
  }

  // 逐字模式：对了立刻追加（立刻变绿）
  if (isPracticeCharacterCorrect(letter, targetChar, ignoreCase)) {
    input.value += letter
    playKeyboardAudio()
    if (isWordCorrect) completeCurrentInput()      // 打完最后一个字母即刻过关
  } else {
    playBeep(); wrong.value = letter
    setTimeout(() => { if (inputWrongClear) input.value = ''; wrong.value = '' }, 500)
  }
}
```

### 3.3 空格推进

```ts
const isSpace = e => e.code === 'Space' || e.key === ' '

if (inputLock && isSpace(event)) {
  if (!isWordCorrect) return                      // 没打完，空格无效
  if (now() - wordCompletedTime < spaceCooldownTime) return   // 冷却，防连按跳两词
  completeTypeWord(false)                          // → 下一词
}
```

**空格有两种身份，这是含空格词组能过的关键：**

| 状态 | 空格的角色 |
|---|---|
| 词未打完，且 `target[input.length] === ' '`（如 `point of view` 的第 6 位） | **普通字符**，照常走逐字判定、追加到 `input` |
| 词已打完（`inputLock`，全对） | **推进键**，切到下一个词 |

所以状态机不要在入口把空格一律当"推进"处理 —— 否则 `point of view` 永远只能打到 `point`。

打完后自动推进（`autoNextWord`）走 `completeTypeWord(true)`，延迟 `waitTimeForChangeWord` 毫秒，并且**校验词没变过**才推进（防止延迟期间用户已手动切词）。

### 3.4 退格

```ts
function backspace(nextValue?) {
  if (wrong.value) wrong.value = ''                       // 先清掉错误显示
  else input.value = nextValue ?? input.value.slice(0, -1)
  if (!input.value) { showWordResult = false; wholeInputAttempt = null }
}
```

注意：软键盘退格只有"输入框里有内容"时才会触发 `input`，这也是"输入框不清空"的另一半理由。

---

## 4. 字符规则：大小写与全角

```ts
export function normalizePracticeInputCharacter(event, targetChar = '') {
  // ① 全角标点按 code 还原（输入法在中文标点下给 '。' 而不是 '.'）
  const map = event.shiftKey ? SHIFT_FULL_WIDTH_MAP : FULL_WIDTH_MAP
  if (map[targetChar]?.includes(event.code)) return targetChar

  // ② 字母一律按"目标字母"的大小写归位
  if (event.key.length === 1 && /[A-Za-z]/.test(event.key) && /[A-Za-z]/.test(targetChar)) {
    return targetChar === targetChar.toLowerCase()
      ? event.key.toLowerCase()
      : event.key.toUpperCase()
  }
  return event.key
}
```

第 ② 条同时解决两个症状：

- **判错**：输入法句首自动大写，学 `character` 时实际送进 `Character`，小写词永远过不了关。
- **闪现**：先渲染大写再被纠正，用户会看到"大写字母一闪而过"。归位在入状态机之前发生，界面根本不会出现大写。

判定函数（`ignoreCase` 用 `localeCompare` 而非 `===`，避免某些语言环境的字符折叠差异）：

```ts
export function isPracticeCharacterCorrect(input, target, ignoreCase) {
  if (target === undefined) return false
  return ignoreCase
    ? input.localeCompare(target, undefined, {sensitivity:'accent', usage:'search'}) === 0
    : input === target
}
```

---

## 5. 参数表（照抄即可）

| 常量 | 值 | 含义 |
|---|---|---|
| 焦点轮询 | 800 ms | 实体键盘焦点保活间隔 |
| 初次聚焦 | 100 ms | 创建输入框后延迟聚焦 |
| 手势聚焦兜底 | 160 ms | 第二次 focus |
| 按键去重窗口 | 60 ms | `typingHandledKeys` 存活时间 |
| 回声抑制窗口 | 12 ms | `emitInputKeys` 存活时间 |
| 空格补发延迟 | 220 ms | composition 结束后等输入法收尾 |
| 空格判重窗口 | 250 ms | 与 `lastSpaceAt` 比较 |
| 错误清除 | 500 ms | 红字显示时长 |
| 自动推进延迟 | `waitTimeForChangeWord` | 默认 300~800 ms |
| 空格冷却 | `spaceCooldownTime` | 防连按跳词，约 200 ms |

---

## 6. 最小可移植实现（不依赖任何框架）

完整可运行版本已放在 `docs/typing-core-demo.html`（双击用浏览器打开即跑，安卓 WebView 里同样有效）。核心代码如下，逻辑与上面的说明逐条对应；换任何 UI 框架只需替换 `render()`。

```html
<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Typing Core</title>
<style>
  body{margin:0;height:100vh;display:grid;place-items:center;background:#f5f6f8;
       font-family:ui-monospace,Menlo,Consolas,monospace;-webkit-user-select:none;user-select:none}
  #app{text-align:center}
  #word{font-size:56px;letter-spacing:4px;color:#222}
  #word .ok{color:#18a058}
  #word .bad{color:#d03050}
  #word .rest{color:#999}
  #hint{margin-top:24px;color:#888;font-size:14px}
</style>
</head>
<body>
<div id="app">
  <div id="word"></div>
  <div id="hint">点一下这里开始打字</div>
</div>
<script>
const WORDS = ['character', 'point of view', 'ups and downs', 'relate']
const IGNORE_CASE = true

let wordIndex = 0
let input = ''        // 只存"正确"的字符
let wrongChar = ''    // 最后一个错误字符
let locked = false
let completedAt = 0

const wordEl = document.getElementById('word')

/* ================= 视图 ================= */
function render() {
  const target = WORDS[wordIndex]
  const ok = input.split('').map(c => `<span class="ok">${c}</span>`).join('')
  const bad = wrongChar ? `<span class="bad">${wrongChar}</span>` : ''
  const rest = target.slice(input.length + wrongChar.length)
    .split('').map(c => `<span class="rest">${c === ' ' ? '␣' : c}</span>`).join('')
  wordEl.innerHTML = ok + bad + rest
}
function unlock() { locked = false }

/* ================= 状态机 ================= */
function pushChar(ch) {
  const target = WORDS[wordIndex]
  if (ch === ' ') {
    lastSpaceAt = Date.now()
    if (locked) return onSpace()               // 词已打完 → 空格是"切词"键
    if (target[input.length] !== ' ') return   // 目标这一位不是空格 → 无效
    // 目标这一位就是空格（point of view）：空格当普通字符吃掉，继续往后打
  }
  if (locked) return

  const pos = input.length
  const targetChar = target[pos]
  if (targetChar === undefined) return

  // 大小写按目标归位（输入法句首自动大写的克星）
  let letter = ch
  if (/[A-Za-z]/.test(ch) && /[A-Za-z]/.test(targetChar)) {
    letter = targetChar === targetChar.toLowerCase() ? ch.toLowerCase() : ch.toUpperCase()
  }

  const same = IGNORE_CASE
    ? letter.toLowerCase() === targetChar.toLowerCase()
    : letter === targetChar

  if (same) {
    input += letter
    if (input.length === target.length) {     // 打完全词 → 立即过关（等空格推进）
      locked = true
      completedAt = Date.now()
    }
  } else {
    wrongChar = letter
    setTimeout(() => { wrongChar = ''; render() }, 500)  // 红字 500ms 后自动消失
  }
  render()
}

function onSpace() {
  if (!locked) return
  if (Date.now() - completedAt < 200) return   // 冷却，防一次空格跳两词
  wordIndex = (wordIndex + 1) % WORDS.length
  input = ''; wrongChar = ''; locked = false
  render()
}

function backspace(nextValue) {
  if (wrongChar) wrongChar = ''
  else if (typeof nextValue === 'string') input = nextValue
  else input = input.slice(0, -1)
  locked = false
  render()
}

/* ================= 采集层 ================= */
const hidden = document.createElement('input')
hidden.type = 'password'          // ← 直通英文字符，不组拼音、不自动大写、不吃空格
hidden.inputMode = 'latin'
hidden.autocomplete = 'off'
hidden.autocapitalize = 'off'
hidden.setAttribute('autocorrect', 'off')
hidden.spellcheck = false
hidden.tabIndex = -1
hidden.setAttribute('aria-hidden', 'true')
Object.assign(hidden.style, {
  position: 'fixed', top: '50vh', left: '50vw', width: '1px', height: '1px',
  opacity: '0', pointerEvents: 'none', zIndex: '-1',
})
document.body.appendChild(hidden)

const handled = new Set()   // 已被 keydown 消费
const echoed = new Set()    // 刚由差分派发（回声抑制）

function markHandled(k) { if (!k) return; handled.add(k); setTimeout(() => handled.delete(k), 60) }
function markEcho(k)    { if (!k) return; echoed.add(k);  setTimeout(() => echoed.delete(k), 12) }

let lastValue = ''
let lastSpaceAt = 0

function dispatchChar(ch) {
  if (!ch) return
  if (handled.has(ch)) return                        // keydown 已经给过（含退格），不重复
  if (ch === ' ') lastSpaceAt = Date.now()
  else markEcho(ch)
  ch === 'Backspace' ? backspace() : pushChar(ch)
}

function commonPrefix(a, b) {
  let i = 0
  while (i < a.length && i < b.length && a.charCodeAt(i) === b.charCodeAt(i)) i++
  return i
}

function applyValueDiff(value) {
  if (value === lastValue) return
  const prefix = commonPrefix(lastValue, value)
  const removed = lastValue.length - prefix
  for (let i = 0; i < removed; i++) dispatchChar('Backspace')

  const chars = value.slice(prefix).split('').filter(c => /[A-Za-z0-9 .,'\-]/.test(c))
  lastValue = value                     // 只推进基线，绝不清空输入框

  if (chars.length > 1) chars.forEach(c => pushChar(c))   // 整串提交 → 逐个上屏
  else if (chars.length === 1) dispatchChar(chars[0])
}

hidden.addEventListener('input', () => applyValueDiff(hidden.value), { capture: true })

let isComposing = false
hidden.addEventListener('compositionstart', () => { isComposing = true })
hidden.addEventListener('compositionend', e => {
  isComposing = false
  lastValue = hidden.value
  const data = e.data ?? ''
  if (!/^[\x20-\x7E]*$/.test(data)) {       // 中文等非英文字符：提示并丢弃
    console.warn('请切换到英文输入')
    hidden.value = ''; lastValue = ''
    return
  }
  if (data) {                                // 用"结束组合"当空格上屏 → 补一个空格
    setTimeout(() => {
      if (Date.now() - lastSpaceAt < 250) return
      if (hidden.value.endsWith(' ')) return
      dispatchChar(' ')
      lastValue = hidden.value
    }, 220)
  }
})

/* 物理键盘 */
const TYPING_CODES = new Set(['Slash','Quote','Comma','BracketLeft','BracketRight',
  'Period','Minus','Equal','Semicolon','Space','Backspace'])

window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (echoed.has(e.key)) return                    // 差分刚派发过
  if (!hidden.contains(document.activeElement)) hidden.focus()

  const isTyping =
    (e.keyCode >= 65 && e.keyCode <= 90) ||
    (e.keyCode >= 48 && e.keyCode <= 57) ||
    (e.keyCode >= 96 && e.keyCode <= 105) ||
    TYPING_CODES.has(e.code) || e.key === 'Backspace' || e.keyCode === 8 ||
    e.keyCode === 229
  if (!isTyping) return

  if (e.keyCode === 229 && !/^[\x20-\x7E]$/.test(e.key)) {
    e.preventDefault();                            // 软键盘/组合输入：交给 input 通道
    return                                         // 必须拦，否则空格会点按钮
  }

  e.preventDefault()
  markHandled(e.key)
  if (e.code === 'Backspace' || e.key === 'Backspace') backspace()
  else pushChar(e.key)
}, { capture: true })

/* 焦点：点页面即聚焦；有实体键盘时轮询保活 */
document.addEventListener('click', () => {
  hidden.focus()
  setTimeout(() => hidden.focus(), 160)
})
setInterval(() => {
  const a = document.activeElement
  if (a && a.closest && a.closest('input,textarea,select,[contenteditable="true"]')) return
  if (document.querySelector('[role="dialog"],dialog[open]')) return
  if (hidden !== document.activeElement) hidden.focus()
}, 800)

render()
</script>
</body>
</html>
```

---

## 7. 移植清单（按顺序做，少一步就出问题）

1. 先做**隐藏输入框**，参数照 2.2 抄。只做 keydown 的版本在安卓上一定失败。
2. 再做**input 值差分**，记住：只推进基线、不清空、整串逐个派发。
3. 加**去重闸门**（60ms 记账 + 12ms 回声抑制）。没有它，逐字上屏和 keydown 会互相抢，出现重字。
4. 加 **`229` 分支的 `preventDefault`**。没有它，空格会触发"当前有焦点的按钮"，表现为莫名跳页。
5. 加 **composition 结束补空格**，覆盖"空格被输入法吃掉"的机型。
6. 加**焦点保活**（800ms 轮询 + 点击聚焦 + 原生 `hasHardwareKeyboard()`）。
7. 最后接状态机，保证"错一个字母不回退已正确的部分"。

### 踩坑对照表

| 现象 | 原因 | 修法 |
|---|---|---|
| 一个字都打不进 | WebView 无聚焦输入控件，输入法吞键 | 常驻隐藏 input + 焦点保活 |
| 整词一次性变绿，看不到逐字母 | 输入法整串提交，直接渲染 | 值差分 + 逐个派发 |
| 打 `ll`、`ss` 少一个字母 | 按键去重把相同字符当重复键 | 合成事件跳过去重记账 |
| 空格切不了词 / 空格跳首页 | 空格被输入法吃掉；空格点到了有焦点的按钮 | composition 结束补空格；`preventDefault` |
| 新单词里混进上一个词 | 清空了隐藏输入框，输入法重提交 | 永不清空，只推进 `lastValue` |
| 小写单词过不了关、大写闪一下 | 输入法句首自动大写 | 按目标字母大小写归位（前置到判定之前） |
| 退格删不掉 | 输入框被清空，IME 没有可删内容 | 同上：保留内容；值变短即派发退格 |
| 中文拼音模式打下整词才上屏 | 输入法在组拼音 | `type=password` + `inputMode=latin` 走直通字符 |
| 敲字偶尔没反应 | 焦点被弹窗/按钮夺走 | 点练习区聚焦；轮询保活跳过弹窗 |

### 验证手法（安卓真机）

```bash
adb shell input keyboard text "point%sof%sview"    # 空格写 %s
adb shell input keyevent 29                        # a=29 … z=54，空格 62，退格 67
adb shell dumpsys input_method | grep mCurMethodId # 确认落到 latin IME
adb shell screencap -p /sdcard/s.png && adb pull /sdcard/s.png
```

判定标准：从第一个字母开始就应该逐个变绿；`word` 打完立即全绿；按一次空格只前进一个词；退格一次只回退一个字符。
