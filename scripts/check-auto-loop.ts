/** 自动学习循环范围的纯逻辑自检：
 *   node --experimental-strip-types scripts/check-auto-loop.ts
 *  用真实词库（public/dicts/en/word/CHUZHONG.json）跑一遍三种范围的判定，避免只靠手点页面回归。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { decideAutoLoop, findBatchAnchorIndex, findUnitRange } from '../app/core/utils/auto-study-loop.ts'

const here = dirname(fileURLToPath(import.meta.url))
const dictPath = resolve(here, '../public/dicts/en/word/CHUZHONG.json')
const words = JSON.parse(readFileSync(dictPath, 'utf8'))

const PER_DAY = 20
let failed = 0
function check(name: string, actual: unknown, expected: unknown) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a === e) {
    console.log(`ok   ${name} -> ${a}`)
  } else {
    failed++
    console.log(`FAIL ${name}\n     actual   ${a}\n     expected ${e}`)
  }
}

console.log(`词库=${words.length} 词`)

// 单元区间：应得到连续的 47 段
const anchors: number[] = []
for (let i = 0; i < words.length; i++) {
  const prev = i === 0 ? null : findUnitRange(words, i - 1)
  const cur = findUnitRange(words, i)
  if (!prev || !cur || prev.start !== cur.start) anchors.push(i)
}
check('单元连续段数量', anchors.length, 47)
check('第 1 段范围', findUnitRange(words, 0), { start: 0, end: 12 })
check('第 3 组起点所属单元', findUnitRange(words, 40), { start: 28, end: 56 })

const base = { dictLength: words.length, dictComplete: false }
check(
  '分组循环：练完整组仍重学同一组',
  decideAutoLoop({ ...base, mode: 'group', isRandomPractice: false, lastLearnIndex: 60, unitRange: findUnitRange(words, 40) }),
  { type: 'repeat' }
)
check(
  '单元循环：单元内还有下一组 → 继续下一组',
  decideAutoLoop({ ...base, mode: 'unit', isRandomPractice: false, lastLearnIndex: 40, unitRange: findUnitRange(words, 40) }),
  { type: 'next-group' }
)
check(
  '单元循环：本单元学完 → 回到单元开头',
  decideAutoLoop({ ...base, mode: 'unit', isRandomPractice: false, lastLearnIndex: 60, unitRange: { start: 28, end: 56 } }),
  { type: 'start-at', index: 28, reason: 'unit-done' }
)
check(
  '单元循环：越过单元末尾 → 回单元开头',
  decideAutoLoop({ ...base, mode: 'unit', isRandomPractice: false, lastLearnIndex: 90, unitRange: { start: 57, end: 89 } }),
  { type: 'start-at', index: 57, reason: 'unit-done' }
)
check(
  '单元循环：词库无单元信息 → 退化为全册循环',
  decideAutoLoop({ ...base, mode: 'unit', isRandomPractice: false, lastLearnIndex: 40, unitRange: null }),
  { type: 'next-group' }
)
check(
  '全册循环：整本学完 → 回第 1 组',
  decideAutoLoop({ ...base, mode: 'dict', isRandomPractice: false, lastLearnIndex: words.length, dictComplete: true, unitRange: null }),
  { type: 'start-at', index: 0, reason: 'dict-done' }
)
check(
  '全册循环：未学完 → 下一组',
  decideAutoLoop({ ...base, mode: 'dict', isRandomPractice: false, lastLearnIndex: 40, unitRange: null }),
  { type: 'next-group' }
)
check(
  '随机练习：始终重学当前一批',
  decideAutoLoop({ ...base, mode: 'dict', isRandomPractice: true, lastLearnIndex: 40, unitRange: null }),
  { type: 'repeat' }
)

// 分组边界自检：第 3 组（index 40..59）确实横跨两个单元，用来验证「按单元循环」不会整册狂奔
const thirdGroupStart = (3 - 1) * PER_DAY
check('第 3 组首词', thirdGroupStart, 40)

// 批内最小词序：直接引用、克隆副本、残留复习词混在一起时都要落到最小的那个词序
const batch = words.slice(40, 60)
check('锚点：原引用批次', findBatchAnchorIndex(words, batch, 0), 40)
check('锚点：克隆批次（非同引用）', findBatchAnchorIndex(words, batch.map((w: unknown) => ({ ...(w as object) })), 0), 40)
check('锚点：混入前面的复习词', findBatchAnchorIndex(words, [words[3], ...batch], 0), 3)
check('锚点：空批次回退', findBatchAnchorIndex(words, [], 123), 123)
check('锚点：第 5 组', findBatchAnchorIndex(words, words.slice(80, 100), 0), 80)
check('第 5 组所属单元', findUnitRange(words, findBatchAnchorIndex(words, words.slice(80, 100), 0)), { start: 57, end: 89 })
check(
  '单元循环：第 5 组学完 → 回本单元开头（第 3 组）',
  decideAutoLoop({
    ...base,
    mode: 'unit',
    isRandomPractice: false,
    lastLearnIndex: 100,
    dictComplete: false,
    unitRange: findUnitRange(words, 80),
  }),
  { type: 'start-at', index: 57, reason: 'unit-done' }
)

console.log(failed === 0 ? '\n全部通过' : `\n失败 ${failed} 项`)
process.exit(failed === 0 ? 0 : 1)
