/** 教材分册/单元工具：把词条的 `unit` 标签解析成「册 + 单元」，并生成按册分组的单元列表。
 *
 * 词条 `unit` 字段的实际格式（由 scripts/build-*-dict.py 生成）：
 *   初中：`七册上 Starter Unit 1`、`八册上 Unit 3 Same or Different?`
 *   高中：`高中必修1-Unit 1`、`高中必修2-Book 2 Unit 1`（首单元带 Book 前缀）
 */
import type { Word } from '@/core/types/types.ts'

export interface WordUnitItem {
  /** 词条 `unit` 数组中的原始标签，用于筛选 */
  label: string
  /** 单元标题，如 `Unit 3`、`Starter Unit 1` */
  title: string
  count: number
}

export interface WordUnitBook {
  /** 册标识，如 `七册上`、`高中必修1` */
  book: string
  /** 展示名，如 `七年级上册`、`必修1` */
  bookLabel: string
  count: number
  units: WordUnitItem[]
}

const BOOK_LABELS: Record<string, string> = {
  七册上: '七年级上册',
  七册下: '七年级下册',
  八册上: '八年级上册',
  八册下: '八年级下册',
  九册上: '九年级上册',
  九册下: '九年级下册',
  高中必修1: '必修1',
  高中必修2: '必修2',
  高中必修3: '必修3',
  高中选修1: '选修1',
  高中选修2: '选修2',
  高中选修3: '选修3',
  高中选修4: '选修4',
}

const BOOK_ORDER = Object.keys(BOOK_LABELS)

const CN_BOOK_RE = /^((?:七|八|九)册[上下])[\s　]+(.+)$/
const HS_BOOK_RE = /^(高中(?:必修|选修)[1-4])\s*[-－—_]\s*(.+)$/

/** 去掉高中首单元的 `Book N` 前缀与尾部冒号，得到干净单元标题 */
function normalizeTitle(title: string) {
  return title
    .replace(/^Book\s*\d+\s*/i, '')
    .replace(/[:：]\s*$/, '')
    .trim()
}

export function parseUnitLabel(label: string): { book: string; title: string } | null {
  const text = String(label ?? '').trim()
  if (!text) return null
  const hs = HS_BOOK_RE.exec(text)
  if (hs) return { book: hs[1], title: normalizeTitle(hs[2]) }
  const cn = CN_BOOK_RE.exec(text)
  if (cn) return { book: cn[1], title: normalizeTitle(cn[2]) }
  return null
}

/** 单元排序键：Starter/Welcome 在前，之后按 Unit 序号 */
function unitSortKey(title: string): [number, number, string] {
  const special = /^(Starter|Welcome)\s*Unit\s*(\d*)/i.exec(title)
  if (special) return [0, Number(special[2] || 0), title]
  const unit = /^Unit\s*(\d+)/i.exec(title)
  if (unit) return [1, Number(unit[1]), title]
  return [2, 0, title]
}

function compareUnit(a: WordUnitItem, b: WordUnitItem) {
  const ka = unitSortKey(a.title)
  const kb = unitSortKey(b.title)
  if (ka[0] !== kb[0]) return ka[0] - kb[0]
  if (ka[1] !== kb[1]) return ka[1] - kb[1]
  return ka[2].localeCompare(kb[2], 'zh')
}

const EMPTY_BOOK_INDEX = 999

/** 按「册 → 单元」聚合并统计词数；无 unit 信息的词典返回空数组 */
export function buildWordUnitBooks(words: Word[]): WordUnitBook[] {
  const bookMap = new Map<string, Map<string, number>>()
  for (const word of words ?? []) {
    const labels = (word as Word & { unit?: string[] }).unit
    if (!labels?.length) continue
    for (const label of labels) {
      const parsed = parseUnitLabel(label)
      if (!parsed) continue
      if (!bookMap.has(parsed.book)) bookMap.set(parsed.book, new Map())
      const unitMap = bookMap.get(parsed.book)!
      unitMap.set(label, (unitMap.get(label) ?? 0) + 1)
    }
  }

  const books: WordUnitBook[] = []
  for (const [book, unitMap] of bookMap) {
    const units: WordUnitItem[] = []
    for (const [label, count] of unitMap) {
      units.push({ label, title: parseUnitLabel(label)?.title ?? label, count })
    }
    units.sort(compareUnit)
    books.push({
      book,
      bookLabel: BOOK_LABELS[book] ?? book,
      count: units.reduce((sum, unit) => sum + unit.count, 0),
      units,
    })
  }

  books.sort((a, b) => {
    const ia = BOOK_ORDER.indexOf(a.book)
    const ib = BOOK_ORDER.indexOf(b.book)
    return (ia < 0 ? EMPTY_BOOK_INDEX : ia) - (ib < 0 ? EMPTY_BOOK_INDEX : ib)
  })
  return books
}

/** 取出属于某个单元标签的全部词条 */
export function getWordsByUnit(words: Word[], label: string): Word[] {
  if (!label) return []
  return (words ?? []).filter(word => (word as Word & { unit?: string[] }).unit?.includes(label))
}
