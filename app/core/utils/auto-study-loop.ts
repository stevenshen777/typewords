/** 自动学习的「循环范围」决策：把它抽成纯函数，便于单测，也避免把分支散落在页面里。
 *
 * 三种范围：
 *   group = 当前这一组练完再从头练同一组
 *   unit  = 本组练完接着学本单元下一组，本单元学完回到单元开头
 *   dict  = 一组接一组学到整本结束，再从头开始
 * 词库没有单元信息时 unit 自动退化成 dict。
 */
import type { Word } from '@/core/types/types.ts'

export type AutoLoopMode = 'group' | 'unit' | 'dict'

/** 结算后要执行的动作 */
export type AutoLoopAction =
  | { type: 'repeat' }
  | { type: 'next-group' }
  | { type: 'start-at'; index: number; reason: string }

export interface WordUnitRange {
  start: number
  end: number
}

type WordWithUnit = Word & { unit?: string[] }

function unitsOf(word: WordWithUnit | undefined): string[] {
  const units = word?.unit
  return Array.isArray(units) ? units : []
}

/** 找出包含词序 anchorIndex 的那条单元标签，并返回该单元在词库中的**连续**词序范围。
 * 词条可能同时带多个单元标签（跨单元复现词），所以左右扩展时只在标签仍存在时继续，遇缺口即停，
 * 否则范围会被拉到很远的位置，单元循环就变成了「几乎全册循环」。
 */
export function findUnitRange(words: Word[], anchorIndex: number): WordUnitRange | null {
  const list = (words ?? []) as WordWithUnit[]
  if (!list.length) return null
  const anchor = Math.min(Math.max(anchorIndex, 0), list.length - 1)
  const labels = unitsOf(list[anchor])
  if (!labels.length) return null

  // 优先用锚点自己的第一个标签，其次尝试它带的其它标签（取能覆盖锚点的最长连续段）
  let best: WordUnitRange | null = null
  for (const label of labels) {
    let start = anchor
    while (start > 0 && unitsOf(list[start - 1]).includes(label)) start--
    let end = anchor
    while (end < list.length - 1 && unitsOf(list[end + 1]).includes(label)) end++
    if (!best || end - start > best.end - best.start) best = { start, end }
  }
  return best
}

/** 找出这一批词在词库里的起始词序。
 * `data.words` 里的词条可能不是词库数组的同一个引用（克隆/响应式代理），所以先按引用找、
 * 再按词形兜底；取批内最小词序，作为「这一批属于哪个单元」的锚点。找不到时回退到 fallback。
 */
export function findBatchAnchorIndex(words: Word[], batch: Word[], fallback = 0): number {
  const list = (words ?? []) as WordWithUnit[]
  let anchor = -1
  for (const item of batch ?? []) {
    if (!item) continue
    let idx = list.indexOf(item as WordWithUnit)
    if (idx < 0) idx = list.findIndex(w => w.word === item.word)
    if (idx >= 0 && (anchor < 0 || idx < anchor)) anchor = idx
  }
  if (anchor >= 0) return anchor
  if (!list.length) return 0
  return Math.min(Math.max(fallback, 0), list.length - 1)
}

export interface AutoLoopContext {
  mode: string
  /** 随机练习没有分组/单元概念，始终重学当前这批 */
  isRandomPractice: boolean
  lastLearnIndex: number
  dictLength: number
  dictComplete: boolean
  /** 当前批次所属单元的词序范围，词库无单元信息时为 null */
  unitRange: WordUnitRange | null
}

export function decideAutoLoop(ctx: AutoLoopContext): AutoLoopAction {
  if (ctx.isRandomPractice) return { type: 'repeat' }

  const mode: AutoLoopMode = ctx.mode === 'unit' || ctx.mode === 'dict' ? ctx.mode : 'group'
  const atDictEnd = ctx.dictComplete || ctx.lastLearnIndex >= ctx.dictLength

  if (mode === 'unit' && ctx.unitRange) {
    if (ctx.lastLearnIndex > ctx.unitRange.end) {
      return { type: 'start-at', index: ctx.unitRange.start, reason: 'unit-done' }
    }
    return { type: 'next-group' }
  }

  if (mode === 'unit' || mode === 'dict') {
    if (atDictEnd) return { type: 'start-at', index: 0, reason: 'dict-done' }
    return { type: 'next-group' }
  }

  return { type: 'repeat' }
}
