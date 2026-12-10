<h1 align=center>
  <img src="https://github.com/user-attachments/assets/9d626e0f-0601-4640-8981-ad66d8ac4853" alt="TypeWords" style="width: 500px;"/>
</h1>

<p align="center">
  <a href="/README.md">English</a> |
  <a href="/docs/README.es.md">Español</a> |
  <a href="/docs/README.de.md">Deutsch</a> |
  <a href="/docs/README.fr.md">Français</a> |
  <a href="/docs/README.pt.md">Português</a> |
  <a href="/docs/README.ru.md">Русский</a> |
  <a href="/docs/README.uk.md">Українська</a> |
  <a href="/docs/README.ja.md">日本語</a> |
  <a href="/docs/README.ko.md">한국인</a> |
  <a href="/docs/README.th.md">ไทย</a> |
  <a href="/docs/README.vi.md">Tiếng Việt</a> |
  <a href="/docs/README.id.md">Bahasa Indonesia</a> |
  <a href="/docs/README.zh-TW.md">繁體中文</a> |
  <a href="/docs/README.zh-CN.md">简体中文</a> 
</p>

<p align="center">
  <b>Learn English, one keystroke at a time; smarter memorization, more efficient learning - an open-source word and article practice tool</b>
</p>

## 本仓库说明（改编版）

本项目在 [zyronon/TypeWords](https://github.com/zyronon/TypeWords) 基础上改编，**只保留词汇学习功能**（文章练习、资源分享页、反馈页、关于页、Supabase 同步等模块已移除），并做了三处扩展：

1. **可以在 Android 上使用**：用精简后的静态站点 + Capacitor 打包成 APK（`apk/build-web.mjs`，产物见 `apk/`、`TypeWords-lite.apk`），手机上不依赖服务器，纯本地背单词。
2. **可以打包成 Windows 单文件 EXE**：`desktop/build-exe.mjs` 生成静态站点并内嵌进 C# 启动器，输出 `release/TypeWords.exe`（约 11 MB，双击即用，运行时不需要 Node.js，详见 [desktop/README.md](desktop/README.md)）。
3. **词库大幅扩充**：在保留原程序 CET-4 词库的基础上，新增初中、高中、六级、考研、托福、雅思、GRE 七本词库，全部本地离线可用。

### 内置词库（8 本，合计 17,861 条）

| 词典 | 词条数 | 说明 |
|---|---:|---|
| 大学英语四级（CET-4） | 2607 | 原程序自带，字段整条保留 |
| 高中英语 | 2366 | 新增，人教版必修 + 选修课文词表 |
| 初中英语 | 2368 | 新增，人教版 7–9 年级六册课文词表（含课文词组） |
| 六级英语（CET-6） | 1521 | 新增，ECDICT 考纲标签筛出的四级以上增量 |
| 考研英语 | 967 | 新增，同上口径，剔除四级及以下 |
| TOEFL 词汇 | 3253 | 新增，托福增量（不含四级/六级） |
| 雅思词汇 | 1325 | 新增，雅思增量（不含四级/六级） |
| GRE 词汇 | 3454 | 新增，GRE 增量（不含四/六/托/雅） |

每本词库统一字段：音标、词性与中文释义、双语例句、短语、同近义词、同根词、词形变化、英英释义、词源、单元/册次标签（初中、高中）。

字段来源与生成流程：`CET4_T.json` 与高中词库整条复用 → 有道词典在线补全例句/短语/同义 → ECDICT 兜底音标/释义/词形/英释 → 本地《牛津高阶》补词源。生成脚本：`scripts/build-gaozhong-dict.py`、`scripts/build-graded-dicts.py`、`scripts/build-chuzhong-dict.py`、`scripts/fill-sentences.py`，各库生成报告位于 `dict_resource/*生成报告.md`。

### 构建命令速查

```powershell
pnpm install                 # 安装依赖
pnpm dev                     # 网页开发调试 http://localhost:5567
node apk\build-web.mjs       # 生成 Android 用的精简静态站点
node desktop\build-exe.mjs   # 生成 release\TypeWords.exe（约 3~5 分钟）
node desktop\build-exe.mjs --reuse   # 复用已有站点文件，只重编译 exe，约 10 秒
```

> 词典数据的商业来源（有道、ECDICT、牛津高阶）建议仅用于本地个人学习，不要二次分发。

### 2026-12-10 精简记录（网页端）

只改动网页端源码，**未重编译 APK / EXE**（两者此前已单独精简）。移除内容：

| 类别 | 移除项 |
|---|---|
| 营销/导流页 | 首页落地页（改为 302 跳 `/words`）、`/doc` 网盘资源分享页、`/feedback`、`/about`、`/help` |
| 文章模块 | `/articles`、`/book/:id`、`/practice-articles/:id` 及 `components/article/*`（`Space.vue`、`EditBook.vue` 移至 `components/word`、`components/dict` 保留） |
| 弹窗/推广 | 收藏本站提示、小程序码弹窗、IE 提示、输入法冲突弹窗、「无法输入？」悬浮提示、例句 TTS「若无声请前往设置」常驻提示、Shepherd 四步新手引导、结算页分享图标 |
| 第三方统计 | `libs/t.js` 及 51.LA、百度统计、umami 脚本（`plugins/02.init.client.ts` 注入逻辑 + 全部 `umami.track` 埋点） |
| 设置页 | 文章设置、数据同步（Supabase）入口、关于标签页；保留通用/FSRS/单词/音效/数据管理/快捷键/更新日志 |
| 静态资源 | `list/article.json`、`list/recommend_article.json`、`dicts/en/article/`、`sound/article/`、`imgs/{channel,share,covers}`、`mini.png`、`articles.png`、`words.png`、Shepherd 库文件 |

保留说明：导出/导入/历史备份、`useDataSyncPersistence` 本地快照逻辑不动（Supabase 仅去掉界面入口）；文章练习缓存字段仍在存档格式中，避免破坏旧备份兼容。

### 2026-12-10 教材单元学习（网页端）

初中英语、高中英语两本词库的详情页新增「教材单元」面板：

- 按册分组：初中 6 册（七年级上/下、八年级上/下、九年级上/下，共 47 个单元），高中 7 册（必修 1–3、选修 1–4，共 36 个单元）。
- 点册切换、点单元筛选词表，并显示该单元词数；面板下方「学习本单元」直接把该单元词条（示例：七册上 Unit 3 共 44 词）作为一次练习任务开始，不改变整册顺序学习的进度。
- 实现：`app/core/utils/word-unit.ts`（解析 `unit` 标签、按册聚合排序）、`app/pages/(words)/dict.vue`（单元面板与入口）、`app/components/BaseTable.vue`（筛选后重置页码）。词库本身无需重建，`unit` 字段已含册次+单元。

版本记录与回滚：

```powershell
git tag                                  # 精简前基线：before-cleanup-20261210
git reset --hard before-cleanup-20261210 # 整体回滚到精简前
git checkout before-cleanup-20261210 -- app/pages/help.vue   # 只恢复某个文件
git reset --hard <本次精简 commit>        # 从基线再前进回精简后
```

### 2026-12-10 自动学习（网页端）

练习页新增一键自动学习，全程无人值守，可长时间循环整本词库：

1. 入口：设置 → 单词设置 → 自动学习 → 打开「显示自动学习按钮」（**默认关闭**）。打开后练习页右下角出现「自动学习 / 停止自动学习」悬浮按钮。
2. 单个词的节奏：自动朗读单词 → 逐字自动输入（含多词短语，如 `starter unit` 的空格）→ 自动朗读第一条例句 → 自动按空格进入下一个词。听写、默写阶段自动补空格（默写为「空格显示答案 + 空格继续」两次）。
3. 自测阶段（复习自测、单词测试）自动选中正确答案并继续，无需人工点击。
4. 学完整组词汇弹出结算后自动重开下一轮（1.6 秒），形成无限循环；随时点「停止自动学习」立即停止。
5. 速度：设置 → 自动学习速度（0.5x–3x，默认 1x），影响逐字输入间隔与切词停顿；例句朗读改为「音频播完即推进」（`onEnd` 回调），长句不会被截断，短句也不用干等；另设 12 秒安全超时，音源全挂时仍会继续。

运行期间程序会临时接管并随后恢复这些设置（不写入用户配置）：单词发音（强制开）、自动切换下一个单词（强制关，节奏由自动学习控制）、练习例句打字（强制关，改为朗读首句）、单词循环次数（强制 1）。在 APK 精简版里没有设置入口，因此该功能默认不可见。

实现文件：

- `app/core/stores/setting.ts`：`autoStudy`、`autoStudySpeed` 设置项与默认值
- `app/core/stores/runtime.ts`：`autoStudyRunning` 运行态（不持久化）
- `app/components/word/WordTypingCore.vue`：逐字自动输入（直接驱动 `usePracticeWordTyping.typeCharacter`），完成后抛 `autoTyped`
- `app/components/word/TypeWord.vue`：读例句、按空格推进、自测答对后继续；运行期间临时设置覆盖
- `app/components/word/WordIdentifyPanel.vue`：自测自动选中正确答案
- `app/pages/(words)/practice-words/[id].vue`：自动学习按钮 + 结算后自动重开（无限循环）
- `app/pages/(words)/words-test/[id].vue`：单词测试自动作答、自动下一题、到底自动从头再来

版本记录与回滚：

```powershell
git tag                                            # 自动学习前基线：before-autostudy-20261210
git reset --hard before-autostudy-20261210         # 回滚自动学习功能
git reset --hard autostudy-web-20261210            # 再前进回本次改动
```

### 2026-12-10 例句朗读多音源（网页端）

**问题**：例句朗读原先只用浏览器内置 `speechSynthesis`，在没有语音包的环境（精简系统、部分 Chromium 内核、WebView）里 `getVoices()` 返回空，且 `onvoiceschanged` 不触发，Promise 永不 resolve，于是 `speak()` 根本不执行——表现为「第一条例句没有声音」。

**改造**：

1. 朗读改为「在线音源优先 + 系统语音兜底」，APK 与网页端共用同一套逻辑，不再依赖本机语音包。
2. 多平台轮换：有道 `dict.youdao.com/dictvoice`、百度 `fanyi.baidu.com/gettts`、搜狗 `fanyi.sogou.com/reventondc/synthesis`、谷歌 `translate.google.com/translate_tts`；单次最多试 3 个，失败自动降级到下一个。
3. 健康度记忆：音源失败进 10 分钟冷却（内存 Map），成功记入 `localStorage.tw_tts_ok_sources`；自动模式只在「成功过的音源」之间轮换（游标 `tw_tts_rotate_cursor`），一次都没成功过时按「有道 → 百度 → 搜狗 → 谷歌」的国内可达性顺序来，避免每个平台都等超时。
4. 单个音源判定失败：触发 `error`、`play()` 被拒，或 2.2 秒内没进入 `playing`。全链路失败才退回系统语音；系统语音再没有就直接按「播完」处理，不卡流程。
5. 修掉 `getVoicesAsync()` 永不 resolve 的隐患：加 900ms 超时兜底。
6. 设置新增两项（设置 → 音效设置 → 例句发音）：
   - **例句朗读音源**：自动轮换（默认）/ 有道 / 百度 / 搜狗 / 谷歌 / 自定义镜像地址 / 浏览器系统语音
   - **自定义音源地址**：URL 模板，用 `{text}` 占位，例如 `https://your-mirror.com/tts?text={text}`；留空回退在线默认音源
   - 另有「试听当前音源」直接验证是否出声；「TTS 声色」仅在系统语音兜底时生效。

实测（当前网络）：有道 `dictvoice` 返回 `audio/mpeg` 且可播放（示例句 3.336s）；百度 `gettts`、搜狗 `synthesis`、百度 `text2audio` 均请求失败；谷歌超时（国内不可达）；微软 Edge 的 `wss://speech.platform.bing.com/...` 因浏览器无法自定义 header 而 403。因此默认顺序把有道放第一位。

实现文件：

- `app/core/hooks/sound.ts`：`TTS_REMOTE_PROVIDERS`、`buildTtsQueue`（轮换/冷却/成功记忆）、`tryRemoteAudio`、`speakSystem`、`getVoicesAsync` 超时兜底
- `app/core/stores/setting.ts`：`ttsSource`、`ttsCustomUrl`
- `app/components/setting/SoundSetting.vue`：音源选择、自定义 URL、试听按钮
- `app/components/word/WordMetaPanel.vue`：`playSentence(index, { onEnd })` 透传结束回调
- `app/components/word/TypeWord.vue`：自动学习按例句音频 `onEnd` 推进 + 12 秒安全超时
- `i18n/locales/*.json`：新增音源相关文案（13 个语种）

版本记录与回滚：

```powershell
git tag                                            # 本次改造前基线：before-tts-source-20261210
git reset --hard before-tts-source-20261210        # 回滚到只用浏览器语音的版本
git reset --hard tts-source-20261210               # 再前进回多音源版本
```

### 2026-12-10 自动学习循环范围（分组 / 单元 / 全册）

原来自动学习只会「练完这一组 → 再把这一组从头练一遍」，学到教材末尾就一直原地打转。现在结算后按「循环范围」推进：

1. 设置 → 单词设置 → 自动学习 → 新增「循环范围」下拉，三档：
   - **分组循环**（默认）：当前这一组练完，再从头练同一组。
   - **单元循环**：本组练完接着学本单元下一组；本单元学完回到该单元开头。适用于初中/高中这类带 `unit` 标签的教材词库，其他词库没有单元信息时自动按全册循环走。
   - **全册循环**：一组接一组学到整本结束，再回到第 1 组。
2. 随机练习没有分组/单元概念，三种范围下都仍然是「重学当前这一批」。
3. 循环判定抽成纯函数 `app/core/utils/auto-study-loop.ts`（`findUnitRange` / `decideAutoLoop`），配 `scripts/check-auto-loop.ts` 自检：`node --experimental-strip-types scripts/check-auto-loop.ts`。实测初中词库 2368 词共 47 个连续单元段（第 1 段 0–12，七册上 Unit 1 = 28–56），三档范围的判定全部通过。
4. 单元范围按词序**连续段**取（左右扩展遇到缺口即停），避免跨单元复现词把范围拉到很远、导致「单元循环」实际变成全册狂奔。
5. 修掉一个会让循环彻底卡住的问题：结算时要等两帧渲染再做统计/持久化，而 `requestAnimationFrame` 在后台标签页、无头/自动化环境里不触发，导致结算永远停在「结算中」、`settling` 一直为 true，循环守卫直接拦掉推进。现在改成双 rAF + 120ms 超时兜底（`waitTwoFrames`）。

实现文件：

- `app/core/stores/setting.ts`：`autoStudyLoopMode`（`group` / `unit` / `dict`，默认 `group`）
- `app/core/utils/auto-study-loop.ts`：单元连续段查找 + 三档循环决策
- `app/core/composables/practice-words/usePracticeWordSession.ts`：`createTaskFromIndex(index)` 从任意词序开一批
- `app/pages/(words)/practice-words/[id].vue`：`getCurrentUnitRange` / `initDataFromIndex` / `autoNextGroup` / `autoAdvanceStudy`，结算后按决策推进；`waitTwoFrames` 兜底
- `app/components/setting/WordSetting.vue`：循环范围 Select（分组/单元/全册）

版本记录与回滚：

```powershell
git reset --hard before-auto-loop-20261210         # 回滚到只按组循环
git reset --hard auto-loop-20261210                # 再前进回三档循环
```

### 2026-12-10 自动学习自愈（停在某个词、需手动按空格）

现象：自动学习偶尔停在当前词不动，按一下空格又能继续；用户报的是高中英语第 2 组最后一个词 `look forward to`（含空格词组）。复现时会发现这类停顿不是每次必现，属于时序竞态，不是词库数据问题。

排查结论：单词其实已经**输入完成且判定正确**，只是「推进」这一环没人触发——推进链全部挂在 `autoStudyTimers` 上（例句 `onEnd` → 320ms 后 `confirm()`，以及 12s 超时兜底），而 `watch([word.word, phaseKey, practiceType])` 会在单词/阶段切换时 `clearAutoTimers()`；一旦链在这期间被清掉、或 TTS 的 `onEnd` 根本没回来（朗读被新的朗读接管、拿不到音频元素），就没有任何东西再推动它，输入框又处于「已锁定 + 已正确」状态，只能人工按空格（正是 `confirm()`）才继续。逐字输入中途被打断（`active` 抖动、阶段切换）时也一样：`isWordCorrect` 永远是 false，`autoTyped` 不发射，同样死等。

改动（三层兜底，全部只在「确实卡住」时生效）：

1. `WordTypingCore.vue`：加 2s 心跳，连续一个周期 `input` 没有任何变化且尚未输入完成，就清掉残留输入重新逐字输入——救「输入中途断掉」。
2. `TypeWord.vue`：`autoTyped` 后额外挂一个**不参与 `clearAutoTimers`** 的独立兜底（有例句 14s / 无例句 6s），到点若还是当前词且已输入正确，就自己补一次空格（默写补两次：先显示答案再进下一词）；`visibilitychange` 回到前台时若当前词已输入完却没推进，600ms 后立刻补一次。
3. `app/core/hooks/sound.ts`：`ttsPlayAudio` 在「无文本 / 拿不到音频元素 / 播放权被新朗读接管」时也回调 `onEnd`，不再让调用方的推进链无限等待。
4. 默写的第二次空格加了「答案已显示」判断，避免第二次 `confirm()` 落到下一个词上、往新词里塞一个多余空格（词组会因此永远输入不满）。

实现文件：

- `app/components/word/WordTypingCore.vue`：`AUTO_HEARTBEAT_MS` 心跳 + `autoHeartbeatTick` / `startAutoHeartbeat`
- `app/components/word/TypeWord.vue`：`armAutoNudge` / `nudgeAdvance` / `onAutoStudyVisibilityChange`
- `app/core/hooks/sound.ts`：`useTTsPlayAudio` 的 `finish` / `next` / `audio.onended` 补回调

实测：高中英语第 2 组（20 词，末词 `look forward to`）连跑跟写 + 默写两阶段，逐词推进无停顿，结算后正常回第 2 组。

版本记录与回滚：

```powershell
git reset --hard before-auto-heal-20261210         # 回滚到只有固定定时器推进的版本
git reset --hard auto-heal-20261210                # 再前进回自愈版本
```

## Project Introduction


## Features

### Word Practice

- Practice modes: Follow-along / Dictation / Self-test / Spelling from memory
- Smart mode: Automatically calculates learning words based on memory curves, deepening memory through dictation
- Free mode: No restrictions, plan your own learning
- Provides phonetics, pronunciation (American/British), example sentences, phrases, synonyms, root words, etymology, error statistics, and more

### Article Memorization（本改编版已移除，仅列出上游功能）

- Built-in classic textbooks; you can also add or import articles with one-click translation and bilingual comparison
- Follow-along + dictation dual modes, sentence-by-sentence input with automatic pronunciation for more efficient memorization
- Supports listening while writing from memory to reinforce learning

### Favorites, Wrong Words, Mastered

- Words typed incorrectly while learning are automatically added to your wrong word book for later review
- Actively add words to mastered to automatically skip them in future sessions
- Add words to favorites for consolidation and review

### Highly Customizable

- Rich keyboard sound effects
- Customizable shortcuts
- Highly configurable settings

### Clean and Efficient

- Clean design, modern UI, ad-free
- Refreshing interface, simple operation
- No forced subscription to any platform

### Vocabulary Library

This fork ships **8 offline vocabularies** (17,861 entries total): CET-4 (2607, original config), Senior High (2366), Junior High (2368), CET-6 (1521), Graduate Entrance Exam (967), TOEFL (3253), IELTS (1325), GRE (3454). Each entry carries phonetics, translations, bilingual example sentences, phrases, synonyms, word family, inflections, English-English definitions and etymology.
The upstream project additionally offers GMAT, SAT, TEM-4/8 vocabularies on its official website; community contributions of additional vocabulary are welcome.

## Running the Project

#### Note: This project can run standalone with data saved locally. Manual backup is required when switching devices; this does not affect normal usage.

This project is built with `Nuxt` and requires a Node.js environment.

1. Install NodeJS, refer to the [official documentation](https://nodejs.org/en/download)
2. The project is large. It's recommended to use `git clone --depth 1 https://github.com/zyronon/TypeWords.git` to clone only the latest commit. GitHub's Download ZIP feature will not work properly.
3. In the project root directory, open a terminal and run `pnpm install` to download dependencies.
4. Run `pnpm run dev` to start the project. The default address is [`http://localhost:5567`](http://localhost:5567)
5. Open [`http://localhost:5567`](http://localhost:5567) in your browser to access the project.
6. Run `pnpm run generate` to build the project files.

Platform packaging in this fork: see `desktop/README.md` for the Windows single-file EXE (`release/TypeWords.exe`) and `apk/build-web.mjs` for the trimmed Android static site used by the Capacitor APK.

## Features and Suggestions

The project is currently in early development, with new features being added continuously. If you have any suggestions or feature requests, feel free to open an `Issue`.
If you like the design philosophy of this software, please submit a `PR`. Thank you for your support!

## Contributing Guide

[Contributing Guidelines](/docs/CONTRIBUTING.md)

If you're interested in this project, we welcome your contributions and will provide as much help as possible.

Before contributing, please communicate with the developers to avoid code conflicts.

Thank you again for your contributions!

