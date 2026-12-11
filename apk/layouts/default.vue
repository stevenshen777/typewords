<script setup lang="ts">
import { BaseIcon } from '@/base'
import useTheme from '@/core/hooks/theme.ts'
import { useSettingStore } from '@/core/stores/setting.ts'
import { ShortcutKey } from '@/core/types/enum.ts'
import { computed, onMounted, ref, watch } from 'vue'
import { withAppBaseURL } from '@/core/utils/base-url'
import 'vue-virtual-scroller/dist/vue-virtual-scroller.css'
import { useInit } from '@/core/composables/useInit.ts'
import { useI18n } from 'vue-i18n'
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

// APK 版不展示左侧导航，占位宽度置 0，保证练习区/工具栏仍按居中计算
if (import.meta.client) {
  document.documentElement.style.setProperty('--aside-width', '0rem')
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

const { locales, setLocale } = useI18n()

// auto 模式下以系统主题为准，决定品牌标识用黑字版还是白字版
const systemDark = ref(false)
const effectiveTheme = computed(() =>
  settingStore.theme === 'auto' ? (systemDark.value ? 'dark' : 'light') : settingStore.theme
)

// 平板/宽屏顶部品牌标识：浅色主题用黑字版，深色主题用白字版
const brandSrc = computed(() =>
  withAppBaseURL(effectiveTheme.value === 'dark' ? '/imgs/logo/new/logo-white.png' : '/imgs/logo/new/logo-dark.png')
)

// 练习/测试页自带上一词/下一词导航，避免品牌标识与之重叠
const isPracticePage = computed(() => /^\/(practice-words|words-test)/.test(route.path))

// 平板没有 hover，语言菜单改为点击展开
const langOpen = ref(false)

function pickLocale(code: string) {
  langOpen.value = false
  setLocale(code)
}

onMounted(() => {
  init()

  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  systemDark.value = mq.matches
  mq.addEventListener('change', e => (systemDark.value = e.matches))

  // 系统返回手势：非首页时回首页，首页时才允许退出 App（见 MainActivity）
  ;(window as any).__twBack = () => {
    if (route.path === '/words') return 'exit'
    router.push('/words')
    return 'handled'
  }
})

// 进设置页时不该弹软键盘（WebView 会把上一次的输入焦点带过来），主动收起来
watch(
  () => route.path,
  p => {
    if (p !== '/setting') return
    setTimeout(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
      window.scrollTo(0, 0)
    }, 260)
  }
)
</script>

<template>
  <div class="layout anim">
    <!-- 移动端顶部菜单栏 -->
    <div class="mobile-top-nav" :class="{ collapsed: settingStore.mobileNavCollapsed }">
      <div class="nav-items">
        <div class="nav-item active">
          <IconFluentTextUnderlineDouble20Regular />
          <span>{{ $t('words') }}</span>
        </div>
      </div>
      <div class="nav-toggle" @click="settingStore.mobileNavCollapsed = !settingStore.mobileNavCollapsed">
        <IconFluentChevronDown20Filled v-if="!settingStore.mobileNavCollapsed" />
        <IconFluentChevronUp20Filled v-else />
      </div>
    </div>

    <!-- 返回主页按钮：平板/手机上始终可见，保证任何页面都能退回 -->
    <div class="home-btn" v-if="route.path !== '/words'" @click="goHome" title="返回主页">
      <IconFluentHome16Regular />
      <span>主页</span>
    </div>

    <!-- 平板/宽屏顶部栏：左品牌标识、右语言与主题开关；练习页有自己的导航，避免遮挡 -->
    <div v-if="!isPracticePage" class="topbar">
      <div class="brand" @click="goHome">
        <img :src="brandSrc" alt="Type Words" />
      </div>

      <div class="top-actions">
        <div class="relative">
          <BaseIcon @click="langOpen = !langOpen">
            <IconPhTranslate />
          </BaseIcon>
          <div
            v-show="langOpen"
            class="space-y-2 pt-2 absolute z-2 right-0 transition-all duration-150"
          >
            <div class="card mb-2 py-4 px-6 space-y-3">
              <div
                v-for="locale in locales"
                :key="locale.code"
                @click.stop="pickLocale(locale.code)"
                class="w-full cp break-keep black-link"
              >
                {{ locale.name }}
              </div>
            </div>
          </div>
        </div>

        <BaseIcon
          :title="`${$t('toggle_theme')}(${settingStore.shortcutKeyMap[ShortcutKey.ToggleTheme]})`"
          @click="toggleTheme"
        >
          <IconFluentWeatherMoon16Regular v-if="effectiveTheme === 'light'" />
          <IconFluentWeatherSunny16Regular v-else />
        </BaseIcon>

        <BaseIcon :title="$t('setting')" @click="router.push('/setting')">
          <IconFluentSettings20Regular />
        </BaseIcon>
      </div>
    </div>

    <div class="flex-1 z-1 relative main-content overflow-x-hidden">
      <router-view></router-view>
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

// 移动端顶部菜单栏
.mobile-top-nav {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  background: var(--color-second);
  border-bottom: 1px solid var(--color-item-border);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
  z-index: 1000;
  transition: all 0.3s ease;

  .nav-items {
    display: flex;
    justify-content: space-around;
    padding: 0.5rem 0;

    .nav-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 0.5rem;
      cursor: pointer;
      transition: all 0.2s;
      min-height: 44px;
      min-width: 44px;
      justify-content: center;
      position: relative;

      svg {
        font-size: 1.2rem;
        margin-bottom: 0.2rem;
        color: var(--color-main-text);
      }

      span {
        font-size: 0.7rem;
        color: var(--color-main-text);
        text-align: center;
      }

      &.active {
        svg,
        span {
          color: var(--color-select-bg);
        }
      }

      &:active {
        transform: scale(0.95);
      }
    }
  }

  .nav-toggle {
    position: absolute;
    bottom: -1.5rem;
    left: 50%;
    transform: translateX(-50%);
    background: var(--color-second);
    border: 1px solid var(--color-item-border);
    border-top: none;
    border-radius: 0 0 0.5rem 0.5rem;
    padding: 0.3rem 0.8rem;
    cursor: pointer;
    transition: all 0.3s;

    svg {
      font-size: 1rem;
      color: var(--color-main-text);
    }

    &:active {
      transform: translateX(-50%) scale(0.95);
    }
  }

  &.collapsed {
    transform: translateY(calc(-100% + 1.5rem));

    .nav-items {
      opacity: 0;
      pointer-events: none;
    }
  }
}

.main-content {
  // 移动端时为主内容区域添加顶部内边距，避免被顶部菜单遮挡
  @media (max-width: 768px) {
    padding-top: 4rem;
  }
}

// 返回主页按钮：平板/手机上始终可见
.home-btn {
  position: fixed;
  top: 0.8rem;
  left: 0.8rem;
  z-index: 1001;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem;
  border-radius: 0.6rem;
  background: var(--color-second);
  border: 1px solid var(--color-item-border);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.12);
  font-size: 0.85rem;
  color: var(--color-main-text);
  cursor: pointer;
  user-select: none;

  svg {
    font-size: 1.1rem;
  }

  &:active {
    transform: scale(0.95);
  }
}

// 移动端隐藏左侧菜单栏
@media (max-width: 768px) {
  .main-content {
    width: 100%;
    margin-left: 0;
  }
}

// 平板/宽屏顶部栏（默认隐藏，宽屏显示）
.topbar {
  display: none;
}

.brand {
  display: flex;
  align-items: center;
  padding: 0.35rem 0.6rem;
  border-radius: 0.6rem;
  cursor: pointer;
  user-select: none;

  .dbg {
    display: none;
  }

  img {
    height: 1.6rem;
    display: block;
  }

  &:active {
    transform: scale(0.97);
  }
}

.top-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

// 桌面端隐藏移动端顶部菜单栏
@media (min-width: 769px) {
  .mobile-top-nav {
    display: none;
  }

  // 平板/宽屏：一条真正的顶栏，品牌与开关都在栏内，点击区域与视觉一致
  .topbar {
    display: flex;
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    height: 3.4rem;
    padding: 0 0.9rem;
    align-items: center;
    justify-content: space-between;
    background: var(--color-primary);
    border-bottom: 1px solid var(--color-item-border);
    z-index: 1200;
  }

  .main-content {
    padding-top: 3.4rem;
  }

  // 宽屏用顶部品牌标识回首页，不再重复显示「主页」按钮
  .home-btn {
    display: none;
  }
}
</style>

<style lang="scss">
// 软键盘弹出时，让出尽可能多的可视区域，避免单词被键盘/工具栏遮挡
html.soft-keyboard-open {
  .mobile-top-nav {
    transform: translateY(-100%) !important;
  }

  // 键盘弹出时隐藏所有浮动头部元素，避免遮挡练习区标题
  .topbar,
  .brand,
  .home-btn,
  .top-actions {
    display: none !important;
  }

  .main-content {
    padding-top: 0 !important;
  }

  .footer-wrap {
    display: none !important;
  }

  #PracticeArea {
    height: 100% !important;
    padding-bottom: 0 !important;
  }
}

// APK 全屏渲染：底部工具栏避开系统手势条，否则统计行会被裁掉
.footer-wrap {
  bottom: calc(2.2rem + env(safe-area-inset-bottom, 0px)) !important;
}

.footer-hide .footer-wrap {
  bottom: calc(-6rem + env(safe-area-inset-bottom, 0px)) !important;
}

// 宽屏下底部统计卡片已包含相同信息，隐藏重复的移动端进度条
@media (min-width: 769px) {
  .footer .progress-wrap {
    display: none !important;
  }
}
</style>
