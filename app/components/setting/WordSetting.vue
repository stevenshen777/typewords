<script setup lang="ts">
import { InputNumber, Slider, Switch, Radio, RadioGroup, Select, Option } from '@/base'
import SettingItem from './SettingItem.vue'
import { useSettingStore } from '@/core/stores/setting.ts'
import { IdentifyMethod } from '@/core/types'

const settingStore = useSettingStore()
</script>

<template>
  <div>
    <SettingItem :title="$t('show_prev_next_word')" :desc="$t('show_prev_next_word_desc')">
      <Switch v-model="settingStore.showNearWord" />
    </SettingItem>

    <SettingItem :title="$t('clear_input_on_error')">
      <Switch v-model="settingStore.inputWrongClear" />
    </SettingItem>

    <SettingItem :title="$t('word_repeat_setting')" class="gap-0!">
      <RadioGroup v-model="settingStore.repeatCount">
        <Radio :value="1" size="default">1</Radio>
        <Radio :value="2" size="default">2</Radio>
        <Radio :value="3" size="default">3</Radio>
        <Radio :value="5" size="default">5</Radio>
        <Radio :value="100" size="default">{{ $t('custom') }}</Radio>
      </RadioGroup>
      <div class="ml-2 center gap-space" v-if="settingStore.repeatCount === 100">
        <span>{{ $t('repeat_count') }}</span>
        <InputNumber v-model="settingStore.repeatCustomCount" :min="6" :max="15" type="number" />
      </div>
    </SettingItem>

    <SettingItem :title="$t('review_ratio')" :desc="$t('review_ratio_desc')">
      <InputNumber :min="0" :max="10" v-model="settingStore.wordReviewRatio" />
    </SettingItem>

    <SettingItem title="无到期词时加入随机复习" desc="开启后，智能学习没有到期复习词时，会从已学单词中随机补充复习词">
      <Switch v-model="settingStore.autoAddRandomReviewWhenNoDue" />
    </SettingItem>

    <SettingItem title="显示词源和相关词" desc="单词的词源和相关词可能有误，请谨慎使用">
      <Switch v-model="settingStore.showEtymologyAndRelWords" />
    </SettingItem>

    <SettingItem title="显示练习引导">
      <Switch v-model="settingStore.showUsageTips" />
    </SettingItem>

    <SettingItem title="总是显示笔记" desc="关闭后，只会在跟写时显示">
      <Switch v-model="settingStore.alwaysShowNote" />
    </SettingItem>

    <div class="line"></div>
    <SettingItem :mainTitle="`例句设置`" />
    <SettingItem :title="$t('practice_sentence')">
      <Switch v-model="settingStore.practiceSentence" />
    </SettingItem>
    <SettingItem :title="$t('auto_play_first_sentence')" :desc="$t('auto_play_first_sentence_desc')">
      <Switch v-model="settingStore.autoPlayFirstSentence" />
    </SettingItem>

    <!--          自动切换-->
    <div class="line"></div>
    <SettingItem :mainTitle="$t('auto_switch')" />
    <SettingItem :title="$t('auto_next_word')" :desc="$t('auto_next_word_desc')">
      <Switch v-model="settingStore.autoNextWord" />
    </SettingItem>

    <SettingItem
      v-if="settingStore.autoNextWord"
      :title="$t('auto_next_word_time')"
      :desc="$t('auto_next_word_time_desc')"
    >
      <InputNumber v-model="settingStore.waitTimeForChangeWord" :min="0" :max="10000" :step="50" type="number" />
      <span class="ml-4">{{ $t('milliseconds') }}</span>
    </SettingItem>

    <SettingItem
      v-else
      title="空格冷却时间"
      desc="手动模式下，单词完成后为避免同时按下最后一个字母和空格键时跳过，忽略空格键的时间"
    >
      <InputNumber
        v-model="settingStore.spaceCooldownTime"
        :disabled="settingStore.autoNextWord"
        :min="0"
        :max="10000"
        :step="50"
        type="number"
      />
      <span class="ml-4">{{ $t('milliseconds') }}</span>
    </SettingItem>

    <!--          自动学习-->
    <div class="line"></div>
    <SettingItem
      mainTitle="自动学习"
      desc="开启后，练习页右下角出现「自动学习」按钮：自动读单词 → 自动逐字输入 → 自动读首条例句 → 自动进入下一个词，并自动完成自测，按下方「循环范围」无限循环。"
    />
    <SettingItem title="显示自动学习按钮" desc="默认关闭。关闭后练习页不显示自动学习入口">
      <Switch v-model="settingStore.autoStudy" />
    </SettingItem>
    <SettingItem
      v-if="settingStore.autoStudy"
      title="自动学习速度"
      desc="数值越大越快：影响逐字输入间隔与切词等待；例句朗读时长固定，避免被截断"
    >
      <Slider
        :min="0.5"
        :max="3"
        :step="0.1"
        v-model="settingStore.autoStudySpeed"
        showText
        showValue
        unit="x"
      />
    </SettingItem>
    <SettingItem
      v-if="settingStore.autoStudy"
      title="循环范围"
      desc="分组循环：当前这一组练完再从头练同一组；单元循环：本组练完接着学本单元下一组，本单元学完回到单元开头；全册循环：一组接一组学到整本结束，再从头开始。教材词库（初中/高中）有单元信息，其他词库自动按全册循环。随机练习模式下始终重学当前一批。"
    >
      <Select v-model="settingStore.autoStudyLoopMode" class="w-50!">
        <Option value="group" label="分组循环" />
        <Option value="unit" label="单元循环" />
        <Option value="dict" label="全册循环" />
      </Select>
    </SettingItem>

    <!--          字体设置-->
    <div class="line"></div>
    <SettingItem :mainTitle="$t('font_setting')" />
    <SettingItem :title="$t('foreign_font')">
      <Slider :min="10" :max="100" v-model="settingStore.fontSize.wordForeignFontSize" showText showValue unit="px" />
    </SettingItem>
    <SettingItem :title="$t('chinese_font')">
      <Slider :min="10" :max="100" v-model="settingStore.fontSize.wordTranslateFontSize" showText showValue unit="px" />
    </SettingItem>
  </div>
</template>

<style scoped lang="scss"></style>
