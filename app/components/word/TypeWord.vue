<script setup lang="ts">
/**
 * 单词练习外壳组件
 * 此组件负责：
 * - 布局容器编排（组合 WordTypingCore / WordIdentifyPanel / WordMetaPanel）
 * - effective 显示策略计算
 * - 笔记 / 收藏 / 操作按钮
 * - 提示 Toast（按空格 / 按删除）
 * - defineExpose 透传
 *
 * 子组件：
 * - WordTypingCore：纯键入引擎
 * - WordIdentifyPanel：自测 / WordTest UI
 * - WordMetaPanel：音标 / 翻译 / 例句 / 短语 / 词源
 */
import type { Question, Word } from '@/core/types/types.ts'
import { getDefaultWord } from '@/core/types/func.ts'
import { ShortcutKey, WordPlayTrigger, WordPracticeType } from '@/core/types/enum.ts'
import { useBaseStore } from '@/core/stores/base.ts'
import { useSettingStore } from '@/core/stores/setting.ts'
import { useRuntimeStore } from '@/core/stores/runtime.ts'
import { usePlayWordAudio } from '@/core/hooks/sound.ts'
import { useInjectedDisplayPolicy } from '@/core/composables/practice-words/usePracticeDisplayPolicy.ts'
import { EventKey, useEvents } from '@/core/utils/eventBus.ts'
import { computed, onUnmounted, ref, watch } from 'vue'
import WordLookupPopover from '@/components/word/WordLookupPopover.vue'
import { BaseButton, BaseIcon, Textarea, Toast, ToastComponent, Tooltip, VolumeIcon } from '@/base'
import { useI18n } from 'vue-i18n'
import { useWordOptions } from '@/core/hooks/dict.ts'
import { openWordCollectPicker } from '@/core/hooks/useWordCollectPicker.ts'
import WordTypingCore from './WordTypingCore.vue'
import WordIdentifyPanel from './WordIdentifyPanel.vue'
import WordMetaPanel from './WordMetaPanel.vue'
import { useOnKeyboardEventListener } from '@/core/hooks/event.ts'
import { _nextTick, throttle } from '@/core'
import { usePracticeTypeWordController } from '@/core/composables/practice-words/usePracticeTypeWordController.ts'

const { t: $t } = useI18n()

// APK 精简版没有设置入口：关闭「单词读完自动串播首条例句」
const isApkBuild = typeof __IS_APK__ !== 'undefined' && __IS_APK__

interface IProps {
  word: Word
  question?: Question | null
  /** 当前 Cursor 解析出的真实练习类型。 */
  practiceType: WordPracticeType
  /** 当前练习阶段标识，用于重置“显示单词”计错状态。 */
  phaseKey: string
}

const props = withDefaults(defineProps<IProps>(), {
  word: () => getDefaultWord(),
})

const emit = defineEmits<{
  complete: []
  wrong: [source?: 'identifyTyping']
  know: []
  mastered: []
  skip: []
  toggleSimple: []
  quickMark: []
}>()

const settingStore = useSettingStore()
const runtimeStore = useRuntimeStore()
const store = useBaseStore()

// ============ 音频 ============
const playWordAudio = usePlayWordAudio()

const volumeIconRef: any = $ref()
let isTypingWord = $ref(true)

const typingCoreRef = $ref<InstanceType<typeof WordTypingCore>>()
const wordMetaPanelRef = $ref<InstanceType<typeof WordMetaPanel>>()

const typeWordController = usePracticeTypeWordController({
  getWord: () => props.word,
  getPracticeType: () => props.practiceType,
  getPhaseKey: () => props.phaseKey,
  getIsWordMasked: () => effective.value.isWordMasked,
  getAutoPlayFirstSentence: () => settingStore.autoPlayFirstSentence && !isApkBuild,
  onWrong: source => emit('wrong', source),
  playWordAudio: (word, manual, onEnd) =>
    playWordAudio(word, manual, onEnd, () => {
      volumeIconRef?.animate(true)
    }),
  playFirstSentence: () => wordMetaPanelRef?.playSentence(0, { highlight: true }),
})
let { showFullWord, showWordResult } = $(typeWordController)

const localReveal = computed(() => ({
  showFullWord,
  showWordResult,
}))
const effective = useInjectedDisplayPolicy(localReveal)

function playWord(trigger: WordPlayTrigger) {
  if (trigger === WordPlayTrigger.Manual || settingStore.wordSound) typeWordController.playWord(trigger)
}

function onTypingCoreComplete() {
  if (
    [WordPracticeType.FollowWrite, WordPracticeType.Spell].includes(props.practiceType) &&
    settingStore.practiceSentence &&
    props.word.sentences.length
  ) {
    isTypingWord = false
    return wordMetaPanelRef.startPracticeSentence()
  }
  emit('complete')
}

function onTypingCoreWrong() {
  if (props.practiceType === WordPracticeType.Identify) {
    emit('wrong', 'identifyTyping')
    return
  }
  emit('wrong')
}

function onSentencePracticeComplete() {
  isTypingWord = true
  emit('complete')
}

// ============ 单词操作 ============
function checkIsWrong() {
  if (effective.value.isWordMasked) {
    if (!showWordResult && !typingCoreRef?.isWordRight()) {
      emit('wrong')
    }
  }
}

function onVolumeIconClick() {
  checkIsWrong()
  playWord(WordPlayTrigger.Manual)
}

function play() {
  volumeIconRef?.play()
}

function showWord() {
  typeWordController.showWord()
}

function hideWord() {
  typeWordController.hideWord()
}

const wordWrapRef = useTemplateRef('word-wrap')
function onMouseEnter() {
  if (props.practiceType === WordPracticeType.Identify) return
  //解决：默写情况下，单词显示为下划线，而下划线的宽度比字母的宽度更宽，导致hover上去，单词立马显示，导致整个div的宽度变窄，这样又会立马触发mouseleave
  let rect = wordWrapRef.value.getBoundingClientRect()
  wordWrapRef.value.style.minWidth = rect.width + 'px'
  _nextTick(showWord)
}

// ============ 笔记 ============

let editingNote = $ref(false)
let noteInputValue = $ref('')

function editNote() {
  editingNote = !editingNote
  if (editingNote) {
    noteInputValue = store.noteData[props.word.word] ?? ''
  } else {
    noteInputValue = ''
  }
}

function saveNote() {
  if (noteInputValue.trim()) {
    store.noteData[props.word.word] = noteInputValue
  } else {
    delete store.noteData[props.word.word]
  }
  editingNote = false
}

function cancelNote() {
  editingNote = false
  noteInputValue = ''
}

function deleteNote() {
  delete store.noteData[props.word.word]
  editingNote = false
  noteInputValue = ''
}

// ============ 自测/WordTest 事件处理 ============
let showNotice = false

function onIdentifyKnow() {
  if (!showWordResult) {
    showWordResult = true
    onAnswerCorrect()
    if (!showNotice) {
      Toast.info($t('know_word_tip'), { duration: 5000 })
      showNotice = true
    }
  }
}

function onAnswerWrong() {
  typingCoreRef?.setWordTestResult?.(false, props.word.word)
  emit('wrong')
  playWord(WordPlayTrigger.Typo)
}

function onAnswerCorrect() {
  typingCoreRef?.setWordTestResult?.(true, props.word.word)
  emit('know')
  // 自动学习：自测选对后停顿一下自动按空格进入下一题/下一个单词
  if (runtimeStore.autoStudyRunning) {
    const text = props.word.word
    scheduleAuto(() => {
      if (props.word.word !== text) return
      typingCoreRef?.confirm()
    }, 900)
  }
}

function onIdentifyUnknown() {
  if (!showWordResult) {
    showWordResult = true
    emit('wrong')
    playWord(WordPlayTrigger.Typo)
  }
}

function onIdentifyMastered() {
  emit('mastered')
}

// ============ 提示 Toast ============

const notice = $computed(() => {
  let text = ''
  let show = false
  if (props.practiceType === WordPracticeType.Identify) {
    if (showWordResult) {
      text = typingCoreRef?.isWordRight() ? '按空格键继续' : '请拼写单词'
      show = true
    }
  } else if (props.practiceType === WordPracticeType.Listen) {
    if (showWordResult) {
      text = '按空格键继续'
      show = true
    }
  } else if (props.practiceType === WordPracticeType.Dictation) {
    text = showWordResult
      ? typingCoreRef?.isWordRight()
        ? '按空格键继续'
        : $t('press_delete_reinput')
      : '按空格键完成默写'
    show = true
  } else {
    text = '输入完成后按空格键继续'
    show = true
  }
  return { show, text }
})

// ============ 自动学习 ============
// 打字由 WordTypingCore 内部驱动（逐字 typeCharacter），这里负责：
// 词打完 → 朗读首条例句 → 按空格推进 → 下一个词；自测阶段由面板自动作答后按空格继续。
let autoStudyTimers: ReturnType<typeof setTimeout>[] = []
/** 当前单词是否还在等待「按空格推进」，避免重复推进跳到下一个词 */
let autoAdvancePending = false
let autoAdvanceText = ''
let autoSettingsBackup: null | {
  wordSound: boolean
  autoNextWord: boolean
  practiceSentence: boolean
  autoPlayFirstSentence: boolean
  repeatCount: number
} = null

function getAutoStudySpeed() {
  const speed = Number(settingStore.autoStudySpeed) || 1
  return Math.min(Math.max(speed, 0.4), 4)
}

function clearAutoTimers() {
  autoStudyTimers.forEach(timer => clearTimeout(timer))
  autoStudyTimers = []
}

function scheduleAuto(fn: () => void, ms: number, scale = true) {
  const timer = setTimeout(
    () => {
      autoStudyTimers = autoStudyTimers.filter(v => v !== timer)
      if (!runtimeStore.autoStudyRunning) return
      fn()
    },
    Math.max(16, Math.round(scale ? ms / getAutoStudySpeed() : ms))
  )
  autoStudyTimers.push(timer)
}

function applyAutoStudySettings() {
  if (autoSettingsBackup) return
  autoSettingsBackup = {
    wordSound: settingStore.wordSound,
    autoNextWord: settingStore.autoNextWord,
    practiceSentence: settingStore.practiceSentence,
    autoPlayFirstSentence: settingStore.autoPlayFirstSentence,
    repeatCount: settingStore.repeatCount,
  }
  // 自动学习必须读单词；推进节奏由自动学习控制；例句改为打字结束后朗读
  settingStore.wordSound = true
  settingStore.autoNextWord = false
  settingStore.practiceSentence = false
  settingStore.autoPlayFirstSentence = false
  settingStore.repeatCount = 1
}

function restoreAutoStudySettings() {
  if (!autoSettingsBackup) return
  settingStore.wordSound = autoSettingsBackup.wordSound
  settingStore.autoNextWord = autoSettingsBackup.autoNextWord
  settingStore.practiceSentence = autoSettingsBackup.practiceSentence
  settingStore.autoPlayFirstSentence = autoSettingsBackup.autoPlayFirstSentence
  settingStore.repeatCount = autoSettingsBackup.repeatCount
  autoSettingsBackup = null
}

watch(
  () => runtimeStore.autoStudyRunning,
  running => {
    clearAutoTimers()
    if (running) applyAutoStudySettings()
    else restoreAutoStudySettings()
  },
  { immediate: true }
)

// ============ 自动学习：推进兜底 ============
// 单词已经输入完成，但推进链（例句 onEnd、定时器）被单词/阶段切换清掉或回调丢失时，
// 这里补一次“按空格”，等价于用户手动按空格继续，避免自动学习永久停在某个词上。
let autoNudgeTimer: ReturnType<typeof setTimeout> | null = null
let autoNudgeSecondTimer: ReturnType<typeof setTimeout> | null = null
/** 当前词自动输入完成的时刻，用于判断「是不是真停了」，避免回到前台时把还在读的例句掐断 */
let autoTypedAt = 0

function clearAutoNudge() {
  if (autoNudgeTimer) clearTimeout(autoNudgeTimer)
  if (autoNudgeSecondTimer) clearTimeout(autoNudgeSecondTimer)
  autoNudgeTimer = null
  autoNudgeSecondTimer = null
}

/** 补一次“按空格”：返回是否真的补了（单词未输入完或已切换则不动） */
function nudgeAdvance(wordText: string) {
  if (!runtimeStore.autoStudyRunning) return false
  if (props.word.word !== wordText) return false
  if (!typingCoreRef?.isWordRight()) return false
  autoAdvancePending = false
  typingCoreRef.confirm()
  // 默写需要两次空格：先显示答案，再进下一个词
  if (props.practiceType === WordPracticeType.Dictation) {
    autoNudgeSecondTimer = setTimeout(() => {
      autoNudgeSecondTimer = null
      if (!runtimeStore.autoStudyRunning || props.word.word !== wordText) return
      if (!typingCoreRef?.isShowingResult()) return
      typingCoreRef.confirm()
    }, 1200)
  }
  return true
}

function armAutoNudge(wordText: string, delay: number) {
  clearAutoNudge()
  autoNudgeTimer = setTimeout(
    () => {
      autoNudgeTimer = null
      nudgeAdvance(wordText)
    },
    Math.max(1000, Math.round(delay / getAutoStudySpeed()))
  )
}

/** 单词自动输入完成：读首条例句，句子读完（音频 onEnd）再按空格进入下一个词 */
function onAutoTyped() {
  if (!runtimeStore.autoStudyRunning) return
  autoAdvancePending = true
  autoAdvanceText = props.word.word
  autoTypedAt = Date.now()
  const sentenceCount = props.word.sentences?.length ?? 0
  const text = autoAdvanceText
  let advanced = false

  const advance = () => {
    if (advanced) return
    if (!autoAdvancePending || props.word.word !== text) return
    advanced = true
    const practiceType = props.practiceType
    typingCoreRef?.confirm()
    // 默写需要先按空格显示答案，再按一次空格进入下一个词
    if (practiceType === WordPracticeType.Dictation) {
      scheduleAuto(() => {
        if (props.word.word !== text) return
        if (!typingCoreRef?.isShowingResult()) return
        typingCoreRef?.confirm()
      }, 900)
    }
  }

  if (!sentenceCount) {
    // 没有例句：短暂停顿后直接推进
    scheduleAuto(advance, 700)
    armAutoNudge(text, 6000)
    return
  }

  // 朗读首条例句，音频播完立刻推进（长句不会被截断，短句不用等满固定时长）
  scheduleAuto(() => {
    if (props.word.word !== text) return
    wordMetaPanelRef?.playSentence(0, {
      highlight: true,
      onEnd: () => scheduleAuto(advance, 320, false),
    })
  }, 240)

  // 兜底：音源全部失败或系统静音时，也不能卡住，超时后照常推进
  scheduleAuto(advance, 12000, false)
  // 上面的定时器都挂在 autoStudyTimers 上，会被单词/阶段切换一并清掉；
  // 这条独立兜底不参与清理，专门用来救“输入完了却没人推进”的永久停顿。
  armAutoNudge(text, 14000)
}

// 单词或阶段切换后，上一轮尚未执行的推进作废
watch([() => props.word.word, () => props.phaseKey, () => props.practiceType], () => {
  autoAdvancePending = false
  clearAutoTimers()
  clearAutoNudge()
})

/** 从后台切回前台：当前词已经输入完却迟迟没推进时立刻补一次（还在读例句就不打断） */
function onAutoStudyVisibilityChange() {
  if (document.hidden || !runtimeStore.autoStudyRunning) return
  const text = props.word.word
  setTimeout(() => {
    if (document.hidden || !runtimeStore.autoStudyRunning || props.word.word !== text) return
    if (!autoAdvancePending || !typingCoreRef?.isWordRight()) return
    if (Date.now() - autoTypedAt < 4000) return
    nudgeAdvance(text)
  }, 600)
}

document.addEventListener('visibilitychange', onAutoStudyVisibilityChange)

onUnmounted(() => {
  document.removeEventListener('visibilitychange', onAutoStudyVisibilityChange)
  clearAutoTimers()
  clearAutoNudge()
  restoreAutoStudySettings()
})

// ============ 重置：单词切换时 reset identify / note 状态 ============

watch([() => props.word, () => props.phaseKey], onResetWord)

// keyup 时隐藏单词
useOnKeyboardEventListener(
  () => {},
  () => {
    hideWord()
  }
)

function onResetWord() {
  isTypingWord = true
  typeWordController.reset()
  editingNote = false
  noteInputValue = ''
  if (wordWrapRef.value) wordWrapRef.value.style.minWidth = 'unset'
}

// ============ 收藏 / 简词 ============

const { isWordCollect, toggleWordCollect, isWordSimple, toggleWordSimple } = useWordOptions()
const collectAnchorRef = ref<HTMLElement | null>(null)

function openCollectPicker(e: MouseEvent) {
  e?.stopPropagation?.()
  openWordCollectPicker(props.word, e.currentTarget as HTMLElement, {
    excludeDictId: store.sdict.id ? String(store.sdict.id) : undefined,
  })
}

const isCollect = $computed(() => isWordCollect(props.word))
const isSimple = $computed(() => isWordSimple(props.word))
const showNote = $computed(() => {
  if (editingNote) return true
  if (store.noteData[props.word.word]?.trim()) {
    return settingStore.alwaysShowNote ? true : props.practiceType === WordPracticeType.FollowWrite || showWordResult
  }
  return false
})

function collect() {
  toggleWordCollect(props.word)
}

useEvents([
  [EventKey.resetWord, onResetWord],
  //当默写时，执行 show 会标记为错误，并更新卡片
  [ShortcutKey.ShowWord, throttle(showWord, 300)],
  [ShortcutKey.ToggleCollect, collect],
  [ShortcutKey.CollectToDict, () => openCollectPicker({ currentTarget: collectAnchorRef.value } as any)],
  [ShortcutKey.PlayWordPronunciation, play],
])
</script>

<template>
  <div class="typing-word" v-if="word.word.length">
    <div class="flex flex-col items-center">
      <!-- 音标 + 发音按钮（通过 slot 传入 VolumeIcon） -->
      <div class="flex gap-1 mt-10 md:mt-30">
        <div
          class="phonetic"
          :class="effective.isWordMasked && 'word-shadow'"
          v-if="settingStore.soundType === 'uk' && word.phonetic0"
        >
          / {{ word.phonetic0 }} /
        </div>
        <div
          class="phonetic"
          :class="effective.isWordMasked && 'word-shadow'"
          v-if="settingStore.soundType === 'us' && word.phonetic1"
        >
          / {{ word.phonetic1 }} /
        </div>
        <VolumeIcon
          :title="`发音(${settingStore.shortcutKeyMap[ShortcutKey.PlayWordPronunciation]})`"
          ref="volumeIconRef"
          :cb="onVolumeIconClick"
        />
      </div>

      <!-- 单词键入区 -->
      <Tooltip :title="`快捷键(${settingStore.shortcutKeyMap[ShortcutKey.ShowWord]})显示单词信息`">
        <div
          id="word-wrap"
          ref="word-wrap"
          class="word my-1"
          :style="{ fontSize: settingStore.fontSize.wordForeignFontSize + 'px' }"
          @mouseenter="onMouseEnter"
          @mouseleave="hideWord"
        >
          <WordTypingCore
            ref="typingCoreRef"
            :word="word"
            :active="isTypingWord && !editingNote"
            :practiceType="practiceType"
            :isWordMasked="effective.isWordMasked"
            v-model:showWordResult="showWordResult"
            :showFullWord="showFullWord"
            :wordFontSize="settingStore.fontSize.wordForeignFontSize"
            @play="playWord"
            @complete="onTypingCoreComplete"
            @autoTyped="onAutoTyped"
            @wrong="onTypingCoreWrong"
          />
        </div>
      </Tooltip>

      <!-- 操作按钮行 -->
      <div class="mt-1 flex gap-4">
        <BaseIcon
          @click="emit('toggleSimple')"
          :title="
            (!isSimple ? $t('mark_mastered') : $t('unmark_mastered')) +
            `(${settingStore.shortcutKeyMap[ShortcutKey.ToggleSimple]})`
          "
        >
          <IconFluentCheckmarkCircle16Regular v-if="!isSimple" />
          <IconFluentCheckmarkCircle16Filled v-else />
        </BaseIcon>
        <BaseIcon @click="editNote" :title="editingNote ? '完成编辑笔记' : '编辑笔记'">
          <IconFluentClipboardTextEdit20Regular />
        </BaseIcon>
        <BaseIcon
          @click="collect"
          :title="
            (!isCollect ? $t('collect') : $t('uncollect')) +
            `(${settingStore.shortcutKeyMap[ShortcutKey.ToggleCollect]})`
          "
        >
          <IconFluentStar20Regular v-if="!isCollect" />
          <IconFluentStar20Filled v-else />
        </BaseIcon>
        <span ref="collectAnchorRef" class="inline-flex">
          <BaseIcon
            class="word-collect-anchor"
            @click="openCollectPicker"
            :title="`${$t('collect_to_dict')}(${settingStore.shortcutKeyMap[ShortcutKey.CollectToDict]})`"
          >
            <IconFluentStarAdd16Regular />
          </BaseIcon>
        </span>
        <BaseIcon @click="emit('skip')" :title="`${$t('skip_word')}(${settingStore.shortcutKeyMap[ShortcutKey.Next]})`">
          <IconFluentArrowBounce20Regular class="transform-rotate-180" />
        </BaseIcon>
      </div>

      <!-- 笔记编辑区 -->
      <template v-if="showNote">
        <div class="flex flex-col gap-2 w-full mt-4">
          <div class="flex">
            <div class="label">笔记</div>
            <Textarea
              autofocus
              v-if="editingNote"
              v-model="noteInputValue"
              placeholder="记录这个单词的个人笔记"
              :autosize="{ minRows: 4, maxRows: 8 }"
              class="note-textarea"
            />
            <div v-else class="note-content">{{ store.noteData[word.word] }}</div>
          </div>
          <div v-if="editingNote" class="flex justify-end mt-2">
            <BaseButton size="large" type="info" v-if="store.noteData[word.word]" @click="deleteNote">删除</BaseButton>
            <BaseButton size="large" @click="cancelNote">取消</BaseButton>
            <BaseButton size="large" type="primary" @click="saveNote">保存</BaseButton>
          </div>
        </div>
        <div class="line-white my-3"></div>
      </template>

      <!-- 提示 Toast -->
      <div class="center mt-3" v-if="notice.show && settingStore.showUsageTips">
        <ToastComponent
          :duration="0"
          confirm
          :anim="false"
          :shadow="false"
          :message="notice.text"
          :showClose="store.sdict.statistics.length > 2"
          @close="settingStore.showUsageTips = false"
        />
      </div>

      <!-- 自测 UI -->
      <WordIdentifyPanel
        v-if="!showWordResult && !showFullWord && practiceType === WordPracticeType.Identify"
        :key="word.word"
        :word="word"
        :question="question"
        @know="onIdentifyKnow"
        @unknown="onIdentifyUnknown"
        @mastered="onIdentifyMastered"
        @wrong="onAnswerWrong"
        @correct="onAnswerCorrect"
        @complete="emit('complete')"
        @quickMark="emit('quickMark')"
      />

      <!-- WordMetaPanel: 翻译 + 例句 + 短语 + 词源 等展示 -->
      <!--      不要加key，里面有个只显示一次的变量-->
      <WordMetaPanel
        ref="wordMetaPanelRef"
        :word="word"
        @complete="onSentencePracticeComplete"
        :effective="effective"
        @wrong="emit('wrong')"
      />
    </div>
    <WordLookupPopover />
  </div>
</template>

<style scoped lang="scss">
.typing-word {
  width: 100%;
  flex: 1;
  word-break: break-word;
  position: relative;
  color: var(--color-font-2);

  .phonetic {
    color: var(--color-font-1);
    font-family: var(--word-font-family);
    font-size: 1.2rem;
  }

  .word {
    font-size: 3rem;
    line-height: 1;
    font-family: var(--en-article-family);
    letter-spacing: 0.3rem;
  }

  .is-wrong {
    animation: shake 0.82s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
  }

  .input,
  .right {
    color: rgb(22, 163, 74);
  }

  .wrong {
    color: rgba(red, 0.6);
  }

  .label {
    width: 6rem;
    flex-shrink: 0;
  }

  .note-content {
    @apply whitespace-pre-wrap;
  }
}

@media (max-width: 768px) {
  .typing-word {
    .label {
      @apply w-unset mr-2;
    }
  }
}
</style>
