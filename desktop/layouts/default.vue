<script setup lang="ts">
import useTheme from '@/core/hooks/theme.ts'
import { useSettingStore } from '@/core/stores/setting.ts'
import { ShortcutKey } from '@/core/types/enum.ts'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css'
import { useInit } from '@/core/composables/useInit.ts'
import WordCollectPopover from '@/components/word/WordCollectPopover.vue'
import { useRoute, useRouter } from 'vue-router'

const { toggleTheme, getTheme, setTheme } = useTheme()
const settingStore = useSettingStore()
const init = useInit()
const route = useRoute()
const router = useRouter()

// 任何页面都能一键回到单词主页
function goHome() {
  ;(document.activeElement as HTMLElement | null)?.blur()
  if (route.path === '/words') return
  router.push('/words')
}

// 桌面版只保留中间一栏：内容独占整宽，左右不再留空白栏（方便手机竖屏/直播画面）
if (import.meta.client) {
  document.documentElement.style.setProperty('--aside-width', '0rem')
  // 标记桌面版：练习页底部统计卡据此把「主页 / 切换主题」并入同一个控制窗
  document.documentElement.dataset.twDesktop = '1'
}

// 用 px 写入栏宽：主区相关计算都含 /2 的除法，px 值不会产生非法 calc
function syncColumnWidth() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const w = window.innerWidth
  document.documentElement.style.setProperty('--toolbar-width', `${Math.max(320, w - 2 * rem)}px`)
  // 词表面板改为贴右边缘，避免整宽后按旧公式被推到屏幕外
  document.documentElement.style.setProperty('--word-panel-margin-left', `${Math.max(0, w - 24.5 * rem)}px`)
}

watch(
  () => settingStore.load,
  n => {
    if (!n) return
    setTheme(settingStore.theme)
  }
)

watch(
  () => settingStore.theme,
  n => {
    setTheme(n)
  }
)

// 练习页底部已有统计卡，普通页面给内容留出操作栏的高度避免遮挡
const isPracticePage = computed(() => /^\/(practice-words|words-test)/.test(route.path))

// 练习页底部统计卡自带控制图标（主页/主题/设置/音效…），此时不再浮出第二条操作栏
const footerVisible = ref(false)

// 剩余页面（首页、设置页）统一用同一条悬浮操作条
const barBottom = ref('0.8rem')
let barTimer: ReturnType<typeof setInterval> | null = null
function syncBarBottom() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const el = document.querySelector('.footer-wrap')
  const rect = el ? el.getBoundingClientRect() : null
  const visible = !!(rect && rect.height > 2 && rect.top > 0 && rect.top < window.innerHeight)
  footerVisible.value = visible
  const next = visible ? `${Math.round(window.innerHeight - rect!.top + 10)}px` : `${Math.round(rem * 0.8)}px`
  if (next !== barBottom.value) barBottom.value = next
}

onMounted(() => {
  init()
  syncColumnWidth()
  syncBarBottom()
  barTimer = setInterval(syncBarBottom, 500)
  window.addEventListener('resize', onResize)
})

function onResize() {
  syncColumnWidth()
  syncBarBottom()
}

onUnmounted(() => {
  if (barTimer) clearInterval(barTimer)
  window.removeEventListener('resize', onResize)
})
</script>

<template>
  <div class="layout anim">
    <div class="flex-1 z-1 relative main-content overflow-x-hidden" :class="{ 'pb-bar': !isPracticePage }">
      <router-view></router-view>
    </div>

    <!-- 非练习页的统一控制窗：主页 / 深浅色 / 设置（练习页由底部统计卡承担同一职责） -->
    <div v-if="!footerVisible" class="bottom-bar" :style="{ bottom: barBottom }">
      <div class="bar-inner" @click.stop>
        <div v-if="route.path !== '/words'" class="bar-btn" :title="$t('home')" @click="goHome">
          <IconFluentHome16Regular />
          <span class="txt">{{ $t('home') }}</span>
        </div>

        <div
          class="bar-btn"
          :title="`${$t('toggle_theme')}(${settingStore.shortcutKeyMap[ShortcutKey.ToggleTheme]})`"
          @click="toggleTheme"
        >
          <IconFluentWeatherMoon16Regular v-if="getTheme() === 'light'" />
          <IconFluentWeatherSunny16Regular v-else />
        </div>

        <div class="bar-btn" :title="$t('setting')" @click="router.push('/setting')">
          <IconFluentSettings20Regular />
        </div>
      </div>
    </div>

    <WordCollectPopover />
  </div>
</template>

<style scoped lang="scss">
.layout {
  width: 100%;
  height: 100%;
  display: flex;
  background: var(--color-primary);
}

.main-content {
  width: 100%;
}

.pb-bar {
  padding-bottom: 3.6rem;
}

// 底部悬浮操作栏
.bottom-bar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0.8rem;
  display: flex;
  justify-content: center;
  z-index: 1002;
  pointer-events: none;
  transition: bottom var(--anim-time);
}

.bar-inner {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 0.15rem;
  padding: 0.25rem 0.4rem;
  border-radius: 0.9rem;
  background: color-mix(in srgb, var(--color-second) 84%, transparent);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--color-item-border);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.14);
}

.bar-btn {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.3rem 0.5rem;
  border-radius: 0.6rem;
  font-size: 0.85rem;
  color: var(--color-main-text);
  cursor: pointer;
  user-select: none;
  transition: background var(--anim-time);

  svg {
    font-size: 1.15rem;
  }

  &:hover,
  &.active {
    background: var(--color-third);
  }

  &:active {
    transform: scale(0.95);
  }
}
</style>

