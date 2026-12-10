<script setup lang="ts">
import type { Word } from '@/core/types/types.ts'
import { getDefaultWord } from '@/core/types/func.ts'
import { WordPlayTrigger, WordPracticeType } from '@/core/types/enum.ts'
import { useSettingStore } from '@/core/stores/setting.ts'
import { resetActiveWordPlayCount, usePlayBeep, usePlayCorrect, usePlayKeyboardAudio } from '@/core/hooks/sound.ts'
import { emitter, EventKey } from '@/core/utils/eventBus.ts'
import { onUnmounted, watch, nextTick } from 'vue'
import Space from '@/components/word/Space.vue'
import { _nextTick, last } from '@/core/utils'
import { isBackspaceEvent, useOnKeyboardEventListener } from '@/core/hooks/event.ts'
import { Toast } from '@/base'
import { usePracticeWordTyping } from '@/core/composables/practice-words/usePracticeWordTyping.ts'
import { useRuntimeStore } from '@/core/stores/runtime.ts'

interface IProps {
  word: Word
  practiceType: WordPracticeType
  isWordMasked: boolean
  showWordResult: boolean
  showFullWord: boolean
  wordFontSize: number
  active?: boolean
}

const props = withDefaults(defineProps<IProps>(), {
  word: () => getDefaultWord(),
  showWordResult: false,
  active: true,
  showFullWord: false,
  isWordMasked: false,
  wordFontSize: 48,
})

const emit = defineEmits<{
  'update:showWordResult': [value: boolean]
  complete: []
  wrong: []
  play: [trigger: WordPlayTrigger]
  /** 自动学习：当前单词已自动输入完成，等待外层决定何时按空格继续 */
  autoTyped: []
}>()

const settingStore = useSettingStore()
const runtimeStore = useRuntimeStore()
const playBeep = usePlayBeep()
const playCorrect = usePlayCorrect()
const playKeyboardAudio = usePlayKeyboardAudio()

const typing = usePracticeWordTyping({
  getWord: () => props.word,
  getPracticeType: () => props.practiceType,
  getIsWordMasked: () => props.isWordMasked,
  getShowWordResult: () => props.showWordResult,
  getSettings: () => settingStore,
  setShowWordResult: value => emit('update:showWordResult', value),
  onComplete: () => emit('complete'),
  onWrong: () => emit('wrong'),
  onPlay: trigger => emit('play', trigger),
  onNotice: notice =>
    Toast.info($t(notice.type === 'delete-reinput' ? 'press_delete_reinput' : 'press_space_continue'), {
      duration: 2000,
    }),
  playBeep,
  playCorrect,
  playKeyboardAudio,
  resetWordPlayCount: resetActiveWordPlayCount,
})

const {
  input,
  wrong,
  wholeInputAttempt,
  inputLock,
  inputCharacterStates,
  isWordCorrect,
  typeCharacter,
  backspace,
  confirm,
  reset,
  setWordTestResult,
  clearDeferredTimers,
} = typing

const displayWord = $computed(() => props.word.word.slice(input.value.length + wrong.value.length))
let cursor = $ref({ top: 0, left: 0 })
const typingWordRef = $ref<HTMLDivElement>()

function onTyping(event: KeyboardEvent) {
  if (isBackspaceEvent(event)) {
    backspace()
    return
  }
  typeCharacter({ key: event.key, code: event.code, shiftKey: event.shiftKey })
}

function checkCursorPosition() {
  _nextTick(() => {
    if (!typingWordRef) return
    const typingWordRect = typingWordRef.getBoundingClientRect()
    const inputList = typingWordRef.querySelectorAll('.l')
    if (inputList.length) {
      const inputRect = last(Array.from(inputList)).getBoundingClientRect()
      cursor = {
        top: inputRect.top - typingWordRect.top,
        left: inputRect.right - typingWordRect.left,
      }
      return
    }
    const element = typingWordRef.querySelector('.dictation') ?? typingWordRef.querySelector('.letter')
    const rect = element?.getBoundingClientRect()
    if (!rect) return
    cursor = {
      top: rect.top - typingWordRect.top,
      left: rect.left - typingWordRect.left,
    }
  })
}

function resetTypingCore(trigger: WordPlayTrigger) {
  reset(trigger)
  checkCursorPosition()
}

function onResetWord() {
  resetTypingCore(WordPlayTrigger.ResetSameWord)
}

useOnKeyboardEventListener(
  () => {},
  () => {}
)

watch(
  () => props.word,
  () => resetTypingCore(WordPlayTrigger.NewWord),
  { immediate: true }
)

watch([input, () => props.showFullWord, () => props.practiceType], checkCursorPosition)

function deactivate() {
  clearDeferredTimers()
  emitter.off(EventKey.resetWord, onResetWord)
  emitter.off(EventKey.onTyping, onTyping)
}

watch(
  () => props.active,
  active => {
    deactivate()
    if (active) {
      emitter.on(EventKey.resetWord, onResetWord)
      emitter.on(EventKey.onTyping, onTyping)
      checkCursorPosition()
    }
  },
  { immediate: true }
)

onUnmounted(deactivate)

// ============ 自动学习：驱动逐字键入 ============
// 自动学习由练习页按钮控制（runtimeStore.autoStudyRunning）。
// 单词朗读由 reset 时的 onPlay 负责；本处只负责逐字输入，完成后交给 TypeWord 决定读例句与按空格推进。
let autoTimer: ReturnType<typeof setTimeout> | null = null
let autoToken = 0

function stopAutoTyping() {
  autoToken++
  if (autoTimer) clearTimeout(autoTimer)
  autoTimer = null
}

function getAutoStudySpeed() {
  const speed = Number(settingStore.autoStudySpeed) || 1
  return Math.min(Math.max(speed, 0.4), 4)
}

function autoDelay(ms: number, token: number) {
  return new Promise<boolean>(resolve => {
    autoTimer = setTimeout(
      () => {
        autoTimer = null
        resolve(token === autoToken)
      },
      Math.max(30, Math.round(ms / getAutoStudySpeed()))
    )
  })
}

function autoKeyCode(char: string) {
  if (char === ' ') return 'Space'
  if (/[a-z]/i.test(char)) return 'Key' + char.toUpperCase()
  if (/[0-9]/.test(char)) return 'Digit' + char
  return ''
}

async function runAutoTyping() {
  const token = ++autoToken
  if (autoTimer) clearTimeout(autoTimer)
  autoTimer = null
  const running = () => token === autoToken && runtimeStore.autoStudyRunning && props.active
  if (!running()) return
  // 自测阶段由 WordIdentifyPanel 自动作答，这里不键入（否则会被判为“直接拼写”）
  if (props.practiceType === WordPracticeType.Identify) return

  const targetText = props.word.word
  // 留出单词发音的时间
  if (!(await autoDelay(1200, token)) || !running() || props.word.word !== targetText) return

  // 从已输入位置继续，避免重试时重复输入前面的字母
  const restText = targetText.slice(input.value.length)
  for (const char of restText) {
    if (!running() || props.word.word !== targetText) return
    if (isWordCorrect.value || inputLock.value) break
    typeCharacter({
      key: char,
      code: autoKeyCode(char),
      shiftKey: char !== char.toLowerCase(),
    })
    if (isWordCorrect.value) break
    if (!(await autoDelay(210, token)) || !running() || props.word.word !== targetText) return
  }

  if (!(await autoDelay(220, token)) || !running() || props.word.word !== targetText) return
  if (isWordCorrect.value) emit('autoTyped')
}

// ============ 自动学习：输入停滞自愈 ============
// 逐字输入可能因为阶段切换、页面可见性变化、音频回调丢失而中途停住（含空格的词组更容易撞上，
// 一旦停在半路，isWordCorrect 一直是 false，就没有任何东西会再推动它，只能人工按空格）。
// 心跳只在“输入连续一个周期没有变化、且还没输入完”时重来一遍，正常输入不会被打断。
const AUTO_HEARTBEAT_MS = 2000
let autoHeartbeatTimer: ReturnType<typeof setInterval> | null = null
let lastAutoInput = ''
let lastAutoInputAt = 0

function resetAutoHeartbeatSnapshot() {
  lastAutoInput = input.value
  lastAutoInputAt = Date.now()
}

function autoHeartbeatTick() {
  if (!runtimeStore.autoStudyRunning || !props.active) return
  // 自测阶段由 WordIdentifyPanel 作答，这里不干预
  if (props.practiceType === WordPracticeType.Identify) return
  // 已经输入完成：由外层决定何时按空格推进，不在这里重复输入
  if (isWordCorrect.value || inputLock.value) return
  const current = input.value
  const now = Date.now()
  if (current !== lastAutoInput) {
    lastAutoInput = current
    lastAutoInputAt = now
    return
  }
  if (now - lastAutoInputAt < AUTO_HEARTBEAT_MS) return
  // 判定停滞：清掉残留输入，重新逐字输入
  stopAutoTyping()
  input.value = ''
  wrong.value = ''
  wholeInputAttempt.value = null
  resetAutoHeartbeatSnapshot()
  void runAutoTyping()
}

function stopAutoHeartbeat() {
  if (autoHeartbeatTimer) clearInterval(autoHeartbeatTimer)
  autoHeartbeatTimer = null
}

function startAutoHeartbeat() {
  stopAutoHeartbeat()
  resetAutoHeartbeatSnapshot()
  autoHeartbeatTimer = setInterval(autoHeartbeatTick, AUTO_HEARTBEAT_MS)
}

watch(
  [() => props.word.word, () => props.practiceType, () => props.active, () => runtimeStore.autoStudyRunning],
  () => {
    stopAutoTyping()
    if (!runtimeStore.autoStudyRunning) {
      stopAutoHeartbeat()
      return
    }
    startAutoHeartbeat()
    nextTick(() => void runAutoTyping())
  },
  { immediate: true, flush: 'post' }
)

onUnmounted(() => {
  stopAutoTyping()
  stopAutoHeartbeat()
})

defineExpose({
  isWordRight: () => isWordCorrect.value,
  setWordTestResult,
  confirm,
  isShowingResult: () => props.showWordResult,
})
</script>

<template>
  <div
    class="typing-core"
    ref="typingWordRef"
    :class="wrong || (wholeInputAttempt && inputLock && !isWordCorrect) ? 'is-wrong' : ''"
  >
    <!-- 默写模式 -->
    <div v-if="practiceType === WordPracticeType.Dictation">
      <div
        class="letter text-align-center w-full inline-block"
        v-opacity:noAnim="!isWordMasked || showWordResult || showFullWord"
      >
        {{ word.word }}
      </div>
      <div
        class="mt-2 min-w-120 pb-1 dictation"
        :style="{ minHeight: wordFontSize + 'px' }"
        :class="showWordResult ? (isWordCorrect ? 'right' : 'wrong') : ''"
      >
        <template v-for="i in input">
          <span class="l" v-if="i !== ' '">{{ i }}</span>
          <Space class="l" v-else :is-wrong="showWordResult ? !isWordCorrect : false" :is-wait="!showWordResult" />
        </template>
      </div>
    </div>

    <!-- 非默写模式 -->
    <template v-else>
      <template v-if="wholeInputAttempt">
        <template v-for="(item, index) in inputCharacterStates" :key="index">
          <span v-if="item.character === ' '" class="l">
            <Space :is-wrong="!item.isCorrect" :is-wait="false" />
          </span>
          <span v-else class="l" :class="item.isCorrect ? 'input' : 'wrong'">{{ item.character }}</span>
        </template>
      </template>
      <span class="input" v-else-if="input">{{ input }}</span>
      <span class="wrong" v-if="wrong">{{ wrong }}</span>
      <span class="letter" v-if="isWordMasked && !showFullWord">
        {{
          displayWord
            .split('')
            .map(v => (v === ' ' ? '&nbsp;' : '_'))
            .join('')
        }}
      </span>
      <span class="letter" v-else>{{ displayWord }}</span>
    </template>

    <div
      v-if="active"
      class="cursor"
      :style="{
        top: cursor.top + 'px',
        left: cursor.left + 'px',
        height: wordFontSize + 'px',
      }"
    ></div>
  </div>
</template>

<style scoped lang="scss">
.dictation {
  border-bottom: 2px solid gray;
}

.typing-core {
  position: relative;

  &.is-wrong {
    animation: shake 0.82s cubic-bezier(0.36, 0.07, 0.19, 0.97) both;
  }

  .input,
  .right {
    color: rgb(22, 163, 74);
  }

  .wrong {
    color: rgba(red, 0.6);
  }
}
</style>
