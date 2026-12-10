<script setup lang="tsx">
import {
  BackIcon,
  BaseButton,
  BaseIcon,
  BaseInput,
  BasePage,
  DeleteIcon,
  Form,
  FormItem,
  PopConfirm,
  Textarea,
  Toast,
} from '@/base'
import { queryWord } from '@/core/apis/words.ts'
import EditBook from '@/components/dict/EditBook.vue'
import BaseTable from '@/components/BaseTable.vue'
import PracticeSettingDialog from '@/components/word/PracticeSettingDialog.vue'
import WordItem from '@/components/word/WordItem.vue'
import { flushStatToStore, usePracticeWordPersistence } from '@/core/composables/usePracticePersistence'
import { DICT_LIST, LIB_JS_URL } from '@/core/config/env.ts'
import { getCurrentStudyWord } from '@/core/hooks/dict.ts'
import { useBaseStore } from '@/core/stores/base.ts'
import { useRuntimeStore } from '@/core/stores/runtime.ts'
import { useSettingStore } from '@/core/stores/setting.ts'
import { Sort, WordPracticeMode } from '@/core/types/enum.ts'
import { getDefaultDict, getDefaultWord } from '@/core/types/func.ts'
import type { Dict, Word } from '@/core/types/types.ts'
import {
  _getDictDataByUrl,
  _nextTick,
  convertToWord,
  ensureCustomDictCopy,
  isMobile,
  loadJsLib,
  resourceWrap,
  reverse,
  shuffle,
  useNav,
} from '@/core/utils'
import { getPracticeWordCacheLocal } from '@/core/utils/cache.ts'
import { buildWordUnitBooks, getWordsByUnit } from '@/core/utils/word-unit.ts'
import saveAs from 'file-saver'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

const runtimeStore = useRuntimeStore()
const wordPersistence = usePracticeWordPersistence()
const base = useBaseStore()
const router = useRouter()
const route = useRoute()
const isMob = isMobile()
const { t: $t } = useI18n()
let loading = $ref(false)
let allList = $ref([])

const getDefaultFormWord = () => {
  return {
    id: '',
    word: '',
    phonetic0: '',
    phonetic1: '',
    note: '',
    trans: '',
    sentences: '',
    phrases: '',
    synos: '',
    relWords: '',
    etymology: '',
  }
}
let isOperate = $ref(false)
let wordForm = $ref(getDefaultFormWord())
let wordFormRef = $ref()
const wordRules = reactive({
  word: [
    { required: true, message: '请输入单词', trigger: 'blur' },
    { max: 100, message: '名称不能超过100个字符', trigger: 'blur' },
  ],
})
let studyLoading = $ref(false)
let officialWordSnapshot = $ref<Word | null>(null)
let wordSearchLoading = $ref(false)

function resetWordForm() {
  wordForm = getDefaultFormWord()
  officialWordSnapshot = null
}

function normalizeApiWord(apiData: Record<string, any>): Word {
  const relWords = apiData.relWords ?? apiData.rel_words
  return getDefaultWord({
    ...apiData,
    id: '',
    relWords: relWords ?? { root: '', rels: [] },
    synos: apiData.synos ?? [],
    etymology: apiData.etymology ?? [],
    trans: apiData.trans ?? [],
    sentences: apiData.sentences ?? [],
    phrases: apiData.phrases ?? [],
    custom: false,
  })
}

function wordContentKey(word: Word) {
  return JSON.stringify({
    word: word.word,
    phonetic0: word.phonetic0 ?? '',
    phonetic1: word.phonetic1 ?? '',
    trans: word.trans ?? [],
    sentences: word.sentences ?? [],
    phrases: word.phrases ?? [],
    synos: word.synos ?? [],
    relWords: word.relWords ?? { root: '', rels: [] },
    etymology: word.etymology ?? [],
  })
}

function isSameWordContent(a: Word, b: Word) {
  return wordContentKey(a) === wordContentKey(b)
}

function onWordFormWordChange(value: string) {
  wordForm.word = value
  if (officialWordSnapshot && value !== officialWordSnapshot.word) {
    officialWordSnapshot = null
  }
}

async function searchOfficialWord() {
  const word = wordForm.word?.trim()
  if (!word) {
    Toast.warning('请输入单词')
    return
  }
  wordSearchLoading = true
  try {
    const res = await queryWord({ word })
    if (!res.success || !res.data) {
      officialWordSnapshot = null
      Toast.warning('单词未收录')
      return
    }
    const normalized = normalizeApiWord(res.data)
    const note = wordForm.note
    const formId = wordForm.id
    wordForm = word2Str({ ...normalized, id: formId })
    wordForm.note = note
    officialWordSnapshot = convertToWord({ ...wordForm })
  } finally {
    wordSearchLoading = false
  }
}

function syncDictInMyStudyList(study = false) {
  _nextTick(() => {
    const originalId = runtimeStore.editDict.id

    runtimeStore.editDict.words = allList
    let temp = ensureCustomDictCopy(runtimeStore.editDict)
    let rIndex = base.word.bookList.findIndex(v => v.id === originalId)
    temp.length = temp.words.length
    runtimeStore.editDict = temp
    if (rIndex > -1) {
      base.word.bookList[rIndex] = getDefaultDict(temp)
      if (study) base.word.studyIndex = rIndex
    } else {
      base.word.bookList.push(getDefaultDict(temp))
      if (study) base.word.studyIndex = base.word.bookList.length - 1
    }
    tableRef.value.getData()
  }, 100)
}

async function onSubmitWord() {
  // return console.log('wordFormRef',wordFormRef,wordFormRef.validate)
  await wordFormRef.validate(valid => {
    if (valid) {
      let data: any = convertToWord(wordForm)
      data.custom = !officialWordSnapshot || !isSameWordContent(data, officialWordSnapshot)
      // 笔记集中存储，不保存在 Word 对象内
      const noteVal = wordForm.note?.trim()
      const wordKey = wordForm.word
      if (noteVal) {
        base.noteData[wordKey] = noteVal
      } else {
        delete base.noteData[wordKey]
      }
      //todo 可以检查的更准确些，比如json对比
      if (data.id) {
        let r = allList.find(v => v.id === data.id)
        if (r) {
          Object.assign(r, data)
          Toast.success('修改成功')
        } else {
          Toast.success('修改失败，未找到单词')
          return
        }
      } else {
        data.id = allList.length + 1
        data.checked = false
        let r = allList.find(v => v.word === wordForm.word)
        if (r) {
          Toast.warning('已有相同名称单词！')
          return
        } else allList.push(data)
        Toast.success('添加成功')
        resetWordForm()
      }
      syncDictInMyStudyList()
    } else {
      Toast.warning('请填写完整')
    }
  })
}

async function batchDel(ids: string[]) {
  let localHandle = () => {
    ids.map(id => {
      let rIndex2 = allList.findIndex(v => v.id === id)
      if (rIndex2 > -1) {
        if (id === wordForm.id) {
          resetWordForm()
        }
        allList.splice(rIndex2, 1)
      }
    })
    tableRef.value.getData()
    syncDictInMyStudyList()
  }
  localHandle()
}

//把word对象的字段全转成字符串
function word2Str(word) {
  let res = getDefaultFormWord()
  res.id = word.id
  res.word = word.word
  res.phonetic1 = word.phonetic1
  res.phonetic0 = word.phonetic0
  res.note = base.noteData[word.word] ?? ''
  res.trans = word.trans.map(v => (v.pos + v.cn).replaceAll('"', '')).join('\n')
  res.sentences = word.sentences.map(v => (v.c + '\n' + v.cn).replaceAll('"', '')).join('\n\n')
  res.phrases = word.phrases.map(v => (v.c + '\n' + v.cn).replaceAll('"', '')).join('\n\n')
  res.synos = word.synos.map(v => (v.pos + v.cn + '\n' + v.ws.join('/')).replaceAll('"', '')).join('\n\n')
  res.relWords = word.relWords.root
    ? '词根:' +
      word.relWords.root +
      '\n\n' +
      word.relWords.rels
        .map(v => (v.pos + '\n' + v.words.map(v => v.c + ':' + v.cn).join('\n')).replaceAll('"', ''))
        .join('\n\n')
    : ''
  res.etymology = word.etymology.map(v => (v.t + '\n' + v.d).replaceAll('"', '')).join('\n\n')
  return res
}

function editWord(word) {
  isOperate = true
  wordForm = word2Str(word)
  officialWordSnapshot = word.custom ? null : convertToWord({ ...wordForm, id: word.id })
  if (isMob) activeTab = 'edit'
}

function addWord() {
  // setTimeout(wordListRef?.scrollToBottom, 100)
  isOperate = true
  resetWordForm()
  if (isMob) activeTab = 'edit'
}

function closeWordForm() {
  isOperate = false
  resetWordForm()
  if (isMob) activeTab = 'list'
}

let isEdit = $ref(false)
let isAdd = $ref(false)
let activeTab = $ref<'list' | 'edit'>('list') // 移动端标签页状态
let _copyData: Dict | null = null // createCopy 生成的副本数据，作为 initialData 传给 EditBook

const showBookDetail = computed(() => {
  return !(isAdd || isEdit)
})

function createCopy() {
  // 生成副本数据，不写入 store。经由 initialData 传给 EditBook，确认后才写入
  const copy = ensureCustomDictCopy(runtimeStore.editDict)
  copy.name = runtimeStore.editDict.name + ' (副本)'
  _copyData = copy
  isAdd = true
}

onMounted(async () => {
  if (route.query?.isAdd) {
    isAdd = true
    runtimeStore.editDict = getDefaultDict()
  } else {
    if (!runtimeStore.editDict.id) {
      return router.push('/words')
    } else {
      if (!runtimeStore.editDict.words.length && !runtimeStore.editDict.custom && !runtimeStore.editDict.system) {
        loading = true
        let dictList = await fetch(resourceWrap(DICT_LIST.WORD.ALL)).then(r => r.json())
        let dict = await _getDictDataByUrl(runtimeStore.editDict)
        let r = dictList.find(v => [v.enName, v.id].includes(runtimeStore.editDict.id))
        if (r) {
          runtimeStore.editDict.words = dict.words
          runtimeStore.editDict.id = r.id
          runtimeStore.editDict.enName = r.enName
          runtimeStore.editDict.cover = r.cover
          runtimeStore.editDict.category = r.category
          runtimeStore.editDict.tags = r.tags
          runtimeStore.editDict.url = r.url
          runtimeStore.editDict.description = r.description
          runtimeStore.editDict.name = r.name
        } else {
          runtimeStore.editDict = dict
        }
        runtimeStore.editDict.length = dict.words.length
      }
      loading = false
    }
  }

  allList = runtimeStore.editDict.words
  tableRef.value.getData()
})

function formClose() {
  if (isEdit) {
    isEdit = false
  } else if (isAdd) {
    _copyData = null
    isAdd = false
  } else {
    router.back()
  }
}

function handleSubmit() {
  _copyData = null
  isEdit = false
  isAdd = false
}

let showPracticeSettingDialog = $ref(false)

const store = useBaseStore()
const settingStore = useSettingStore()
const { nav } = useNav()

//todo 可以和首页合并
async function startPractice(query = {}) {
  // debugger
  //这里重置一下，因为下面切换词典后，导致学习进度为0，而切换前的模式有可能需要有进度才可以用
  if (![WordPracticeMode.Free, WordPracticeMode.System].includes(settingStore.wordPracticeMode)) {
    settingStore.wordPracticeMode = WordPracticeMode.System
  }
  // 切换词典前，先将进行中的练习统计落库，避免学习记录丢失
  const cache = await getPracticeWordCacheLocal()
  if (cache) {
    flushStatToStore((cache as any)?.statStoreData)
    await wordPersistence.clear()
  }
  await base.changeDict(runtimeStore.editDict)
  let currentStudy = getCurrentStudyWord()
  nav('practice-words/' + store.sdict.id, query, { taskWords: currentStudy })
}

// APK 版跳过「学习设置」确认弹窗，点击学习直接使用默认设置开始
const isApkBuild = typeof __IS_APK__ !== 'undefined' && __IS_APK__

async function addMyStudyList() {
  if (!runtimeStore.editDict.words.length) {
    return Toast.warning('没有单词可学习！')
  }
  if (isApkBuild) return startPractice()
  showPracticeSettingDialog = true
}

async function startTest() {
  loading = true
  //这里重置一下，因为下面切换词典后，导致学习进度为0，而切换前的模式有可能需要有进度才可以用
  if (![WordPracticeMode.Free, WordPracticeMode.System].includes(settingStore.wordPracticeMode)) {
    settingStore.wordPracticeMode = WordPracticeMode.System
  }
  await base.changeDict(runtimeStore.editDict)
  loading = false
  nav('words-test/' + store.sdict.id, {}, {})
}

let exportXlsxLoading = $ref(false)
let exportJsonLoading = $ref(false)

let tableRef = ref()

function goImportPage() {
  nav('/import', {
    type: 'word',
    targetId: String(runtimeStore.editDict.id),
    step: '2',
  })
}

async function exportXlsxData() {
  if (exportXlsxLoading) return
  exportXlsxLoading = true
  const XLSX = await loadJsLib('XLSX', LIB_JS_URL.XLSX)
  let list = runtimeStore.editDict.words
  let filename = runtimeStore.editDict.name
  let wb = XLSX.utils.book_new()
  let sheetData = list.map(v => {
    let t = word2Str(v)
    return {
      单词: t.word,
      '音标①': t.phonetic0,
      '音标②': t.phonetic1,
      笔记: t.note,
      翻译: t.trans,
      例句: t.sentences,
      短语: t.phrases,
      近义词: t.synos,
      同根词: t.relWords,
      词源: t.etymology,
    }
  })
  wb.Sheets['Sheet1'] = XLSX.utils.json_to_sheet(sheetData)
  wb.SheetNames = ['Sheet1']
  XLSX.writeFile(wb, `${filename}.xlsx`)
  Toast.success(filename + ' 导出成功！')
  exportXlsxLoading = false
}

async function exportJsonData() {
  if (exportJsonLoading) return
  exportJsonLoading = true
  let list = runtimeStore.editDict.words.map(w => {
    delete w.custom
    delete w.id
    return w
  })
  const blob = new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' })
  saveAs(blob, `${runtimeStore.editDict.name}.json`)
  exportJsonLoading = false
}

const dict = $computed(() => runtimeStore.editDict)

// —— 教材分册 / 单元（初中、高中词库带 unit 标签）——
let activeBook = $ref('')
let activeUnit = $ref('')

const unitBooks = $computed(() => buildWordUnitBooks(allList))
const activeBookGroup = $computed(() => unitBooks.find(v => v.book === activeBook) ?? unitBooks[0] ?? null)
const activeBookUnits = $computed(() => activeBookGroup?.units ?? [])
const activeUnitItem = $computed(() => activeBookUnits.find(v => v.label === activeUnit) ?? null)
const activeUnitTitle = $computed(() =>
  activeUnitItem && activeBookGroup ? `${activeBookGroup.bookLabel} ${activeUnitItem.title}` : ''
)

watch(unitBooks, books => {
  if (!books.length) {
    activeBook = ''
    activeUnit = ''
    return
  }
  if (!books.some(v => v.book === activeBook)) {
    activeBook = books[0].book
    activeUnit = ''
  }
})

function selectBook(book: string) {
  if (book === activeBook) return
  activeBook = book
  activeUnit = ''
  tableRef.value?.getData?.(true)
}

function selectUnit(label: string) {
  activeUnit = label === activeUnit ? '' : label
  tableRef.value?.getData?.(true)
}

/** 按当前选中单元开始练习：任务词表就是该单元的全部词条，不影响整册顺序学习进度 */
async function startUnitPractice() {
  if (!activeUnit) return
  const source = runtimeStore.editDict.words?.length ? runtimeStore.editDict.words : allList
  const words = getWordsByUnit(source, activeUnit)
  if (!words.length) return Toast.warning('本单元没有单词')
  if (![WordPracticeMode.Free, WordPracticeMode.System].includes(settingStore.wordPracticeMode)) {
    settingStore.wordPracticeMode = WordPracticeMode.System
  }
  studyLoading = true
  try {
    const cache = await getPracticeWordCacheLocal()
    if (cache) {
      flushStatToStore((cache as any)?.statStoreData)
      await wordPersistence.clear()
    }
    await base.changeDict(runtimeStore.editDict)
    nav('practice-words/' + store.sdict.id, {}, { taskWords: { new: words, review: [] } })
  } finally {
    studyLoading = false
  }
}

//获取本地单词列表
function getLocalList({ pageNo, pageSize, searchKey }) {
  let list = activeUnit ? getWordsByUnit(allList, activeUnit) : allList
  let total = list.length
  if (searchKey.trim()) {
    list = allList.filter(v => v.word.toLowerCase().includes(searchKey.trim().toLowerCase()))
    total = list.length
  }
  list = list.slice((pageNo - 1) * pageSize, (pageNo - 1) * pageSize + pageSize)
  return { list, total }
}

async function requestList({ pageNo, pageSize, searchKey }) {
  if (!dict.custom && !dict.system) {
    // 非自定义词典，直接请求json

    //如果没数据则请求
    if (!allList.length) {
      let r = await _getDictDataByUrl(dict)
      allList = r.words
    }
    return getLocalList({ pageNo, pageSize, searchKey })
  } else {
    // 自定义词典
    allList = dict.words
    return getLocalList({ pageNo, pageSize, searchKey })
  }
}

function onSort(type: Sort, pageNo: number, pageSize: number) {
  let fun = reverse
  if ([Sort.reverse, Sort.reverseAll].includes(type)) {
    fun = reverse
  } else if ([Sort.random, Sort.randomAll].includes(type)) {
    fun = shuffle
  }
  allList = allList
    .slice(0, pageSize * (pageNo - 1))
    .concat(fun(allList.slice(pageSize * (pageNo - 1), pageSize * (pageNo - 1) + pageSize)))
    .concat(allList.slice(pageSize * (pageNo - 1) + pageSize))
  runtimeStore.editDict.words = allList
  Toast.success('操作成功')
  tableRef.value.getData()
  syncDictInMyStudyList()
}

const editable = $computed(() => runtimeStore.editDict.custom || runtimeStore.editDict.system)

defineRender(() => {
  return (
    <BasePage>
      {showBookDetail.value ? (
        <div className="card mb-0 dict-detail-card flex flex-col">
          <div class="dict-header flex justify-between items-center relative">
            <BackIcon class="dict-back z-2" />
            <div class="dict-title absolute page-title text-align-center w-full">{runtimeStore.editDict.name}</div>
            <div class="dict-actions flex">
              {runtimeStore.editDict.custom ? (
                <BaseButton loading={studyLoading || loading} type="info" onClick={() => (isEdit = true)}>
                  {$t('edit')}
                </BaseButton>
              ) : (
                <BaseButton loading={studyLoading || loading} type="info" onClick={createCopy}>
                  {$t('create_copy')}
                </BaseButton>
              )}
              <BaseButton loading={studyLoading || loading} type="info" onClick={startTest}>
                {$t('test')}
              </BaseButton>
              <BaseButton id="study" loading={studyLoading || loading} onClick={addMyStudyList}>
                {$t('learn')}
              </BaseButton>
            </div>
          </div>
          {dict.description && (
            <>
              <div class="text-lg  mt-2">
                {$t('introduction')}：{dict.description}
              </div>
              <div class="line my-3"></div>
            </>
          )}

          {unitBooks.length > 0 && (
            <div class="unit-panel">
              <div class="unit-books">
                <span class="unit-panel-title">教材单元</span>
                {unitBooks.map(group => (
                  <div
                    class={`unit-book ${group.book === activeBook ? 'active' : ''}`}
                    onClick={() => selectBook(group.book)}
                  >
                    {group.bookLabel}
                    <em>{group.count}</em>
                  </div>
                ))}
              </div>
              <div class="unit-units">
                <div class={`unit-chip ${!activeUnit ? 'active' : ''}`} onClick={() => selectUnit('')}>
                  全部
                </div>
                {activeBookUnits.map(unit => (
                  <div
                    class={`unit-chip ${unit.label === activeUnit ? 'active' : ''}`}
                    onClick={() => selectUnit(unit.label)}
                    title={unit.label}
                  >
                    {unit.title}
                    <em>{unit.count}</em>
                  </div>
                ))}
              </div>
              {activeUnitItem && (
                <div class="unit-action">
                  <span class="unit-action-tip">
                    当前：{activeUnitTitle}（{activeUnitItem.count} 词）
                  </span>
                  <BaseButton loading={studyLoading || loading} onClick={startUnitPractice}>
                    学习本单元
                  </BaseButton>
                </div>
              )}
            </div>
          )}

          {/* 移动端标签页导航 */}
          {isMob && isOperate && (
            <div class="tab-navigation mb-3">
              <div class={`tab-item ${activeTab === 'list' ? 'active' : ''}`} onClick={() => (activeTab = 'list')}>
                {$t('word_list')}
              </div>
              <div class={`tab-item ${activeTab === 'edit' ? 'active' : ''}`} onClick={() => (activeTab = 'edit')}>
                {wordForm.id ? $t('edit') : $t('add')}
                {$t('word')}
              </div>
            </div>
          )}

          <div class="flex flex-1 overflow-hidden content-area">
            <div class={`word-list-section ${isMob && isOperate && activeTab !== 'list' ? 'mobile-hidden' : ''}`}>
              <BaseTable
                ref={tableRef}
                class="h-full"
                request={requestList}
                onDel={batchDel}
                onSort={onSort}
                onAdd={addWord}
                onImport={goImportPage}
                onExportXlsx={exportXlsxData}
                onExportJson={exportJsonData}
                exportXlsxLoading={exportXlsxLoading}
                exportJsonLoading={exportJsonLoading}
                readonly={!editable}
                readonlyTip={$t('create_copy_to_edit')}
              >
                {val => (
                  <WordItem
                    showTransPop={false}
                    onClick={() => editable && editWord(val.item)}
                    index={val.index}
                    showCollectIcon={false}
                    showMarkIcon={false}
                    excludeDictId={runtimeStore.editDict.id}
                    item={val.item}
                  >
                    {{
                      prefix: () => val.checkbox(val.item),
                      suffix: () => (
                        <div class="flex flex-col">
                          <BaseIcon
                            class="option-icon"
                            disabled={!editable}
                            title={runtimeStore.editDict.custom ? $t('edit') : $t('create_copy_to_edit')}
                            onClick={() => runtimeStore.editDict.custom && editWord(val.item)}
                          >
                            <IconFluentTextEditStyle20Regular />
                          </BaseIcon>
                          {editable ? (
                            <PopConfirm title="确认删除？" onConfirm={() => batchDel([val.item.id])}>
                              <BaseIcon class="option-icon" title={$t('delete')}>
                                <DeleteIcon />
                              </BaseIcon>
                            </PopConfirm>
                          ) : (
                            <BaseIcon class="option-icon" disabled={true} title={$t('create_copy_to_edit')}>
                              <DeleteIcon />
                            </BaseIcon>
                          )}
                        </div>
                      ),
                    }}
                  </WordItem>
                )}
              </BaseTable>
            </div>
            {isOperate ? (
              <div class={`edit-section flex-1 flex flex-col ${isMob && activeTab !== 'edit' ? 'mobile-hidden' : ''}`}>
                <div class="common-title">
                  {wordForm.id ? $t('edit') : $t('add')}
                  {$t('word')}
                </div>
                <Form
                  class="flex-1 overflow-auto pr-2"
                  ref={e => (wordFormRef = e)}
                  rules={wordRules}
                  model={wordForm}
                  label-width="7rem"
                >
                  <FormItem label="单词" prop="word">
                    <BaseInput
                      modelValue={wordForm.word}
                      onUpdate:modelValue={onWordFormWordChange}
                      searchable
                      searchLoading={wordSearchLoading}
                      clearable
                      onSearch={searchOfficialWord}
                      onEnter={searchOfficialWord}
                    />
                  </FormItem>
                  <FormItem label="英音音标">
                    <BaseInput modelValue={wordForm.phonetic0} onUpdate:modelValue={e => (wordForm.phonetic0 = e)} />
                  </FormItem>
                  <FormItem label="美音音标">
                    <BaseInput modelValue={wordForm.phonetic1} onUpdate:modelValue={e => (wordForm.phonetic1 = e)} />
                  </FormItem>
                  <FormItem label="翻译">
                    <Textarea
                      modelValue={wordForm.trans}
                      onUpdate:modelValue={e => (wordForm.trans = e)}
                      placeholder="一行一个翻译，前面词性，后面内容（如n.取消）；多个翻译请换行"
                      autosize={{ minRows: 6, maxRows: 10 }}
                    />
                  </FormItem>
                  <FormItem label="笔记">
                    <Textarea
                      modelValue={wordForm.note}
                      onUpdate:modelValue={e => (wordForm.note = e)}
                      placeholder="记录这个单词的个人笔记"
                      autosize={{ minRows: 3, maxRows: 8 }}
                    />
                  </FormItem>
                  <FormItem label="例句">
                    <Textarea
                      modelValue={wordForm.sentences}
                      onUpdate:modelValue={e => (wordForm.sentences = e)}
                      placeholder="一行原文，一行译文；多个请换两行"
                      autosize={{ minRows: 6, maxRows: 10 }}
                    />
                  </FormItem>
                  <FormItem label="短语">
                    <Textarea
                      modelValue={wordForm.phrases}
                      onUpdate:modelValue={e => (wordForm.phrases = e)}
                      placeholder="一行原文，一行译文；多个请换两行"
                      autosize={{ minRows: 6, maxRows: 10 }}
                    />
                  </FormItem>
                  <FormItem label="同义词">
                    <Textarea
                      modelValue={wordForm.synos}
                      onUpdate:modelValue={e => (wordForm.synos = e)}
                      placeholder="请参考已有单词格式"
                      autosize={{ minRows: 6, maxRows: 20 }}
                    />
                  </FormItem>
                  <FormItem label="同根词">
                    <Textarea
                      modelValue={wordForm.relWords}
                      onUpdate:modelValue={e => (wordForm.relWords = e)}
                      placeholder="请参考已有单词格式"
                      autosize={{ minRows: 6, maxRows: 20 }}
                    />
                  </FormItem>
                  <FormItem label="词源">
                    <Textarea
                      modelValue={wordForm.etymology}
                      onUpdate:modelValue={e => (wordForm.etymology = e)}
                      placeholder="请参考已有单词格式"
                      autosize={{ minRows: 6, maxRows: 10 }}
                    />
                  </FormItem>
                </Form>
                <div class="center">
                  <BaseButton type="info" onClick={closeWordForm}>
                    {$t('close')}
                  </BaseButton>
                  <BaseButton type="primary" onClick={onSubmitWord}>
                    {$t('save')}
                  </BaseButton>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div class="card mb-0 dict-detail-card">
          <div class="dict-header flex justify-between items-center relative">
            <BackIcon class="dict-back z-2" onClick={formClose} />
            <div class="dict-title absolute page-title text-align-center w-full">
              {isAdd ? $t('create_dict') : $t('edit_dict')}
            </div>
          </div>
          <div class="center">
            <EditBook
              isAdd={isAdd}
              isBook={false}
              initialData={_copyData}
              onClose={formClose}
              onSubmit={handleSubmit}
            />
          </div>
        </div>
      )}

      <PracticeSettingDialog
        showLeftOption
        modelValue={showPracticeSettingDialog}
        onUpdate:modelValue={val => (showPracticeSettingDialog = val)}
        onConfirm={startPractice}
      />
    </BasePage>
  )
})
</script>

<style scoped lang="scss">
.dict-detail-card {
  height: calc(100vh - 3rem);
}

.dict-header {
  gap: 0.5rem;
}

.dict-actions {
  flex-wrap: wrap;
}

.word-list-section {
  width: 44%;
}

.edit-section {
  margin-left: 1rem;
}

.tab-navigation {
  display: none; // 默认隐藏，移动端显示
}

/* 教材分册 / 单元 */
.unit-panel {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.5rem 0;
  border-top: 1px solid var(--color-item-border);
  border-bottom: 1px solid var(--color-item-border);
}

.unit-panel-title {
  font-size: 0.85rem;
  color: var(--color-sub-text);
  white-space: nowrap;
  margin-right: 0.25rem;
}

.unit-books {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.unit-book {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.6rem;
  font-size: 0.85rem;
  border-radius: 999px;
  border: 1px solid var(--color-item-border);
  color: var(--color-text);
  cursor: pointer;
  user-select: none;
  transition: all 0.2s ease;

  em {
    font-style: normal;
    font-size: 0.72rem;
    color: var(--color-sub-text);
  }

  &:hover {
    border-color: var(--color-icon-hightlight);
  }

  &.active {
    border-color: var(--color-icon-hightlight);
    color: var(--color-icon-hightlight);
    font-weight: 600;

    em {
      color: var(--color-icon-hightlight);
    }
  }
}

.unit-units {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.unit-chip {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.55rem;
  font-size: 0.8rem;
  border-radius: 0.4rem;
  background: var(--color-item-bg, rgba(127, 127, 127, 0.08));
  color: var(--color-text);
  cursor: pointer;
  user-select: none;
  transition: all 0.2s ease;

  em {
    font-style: normal;
    font-size: 0.7rem;
    color: var(--color-sub-text);
  }

  &:hover {
    color: var(--color-icon-hightlight);
  }

  &.active {
    background: var(--color-icon-hightlight);
    color: #fff;

    em {
      color: rgba(255, 255, 255, 0.85);
    }
  }
}

.unit-action {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;

  .unit-action-tip {
    font-size: 0.82rem;
    color: var(--color-sub-text);
  }
}

.mobile-hidden {
  display: none;
}

@media (max-width: 768px) {
  .dict-detail-card {
    height: unset;
    min-height: calc(100vh - 2rem);
    margin-bottom: 0 !important;
  }

  .dict-header {
    width: 100%;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 0.75rem;
  }

  .dict-header .dict-back {
    align-self: flex-start;
  }

  .dict-header .dict-title {
    position: static !important;
    width: 100%;
  }

  .dict-header .dict-actions {
    width: 100%;
    justify-content: center;
    gap: 0.75rem;
  }

  .tab-navigation {
    display: flex;
    border-bottom: 2px solid var(--color-item-border);
    margin-bottom: 1rem;
    gap: 0;

    .tab-item {
      flex: 1;
      padding: 0.75rem 1rem;
      text-align: center;
      cursor: pointer;
      font-size: 0.95rem;
      font-weight: 500;
      color: var(--color-sub-text);
      border-bottom: 2px solid transparent;
      margin-bottom: -2px;
      transition: all 0.3s ease;
      user-select: none;

      &:active {
        transform: scale(0.98);
      }

      &.active {
        color: var(--color-icon-hightlight);
        border-bottom-color: var(--color-icon-hightlight);
      }
    }
  }

  .content-area {
    flex-direction: column;

    .word-list-section,
    .edit-section {
      width: 100% !important;
      margin-left: 0 !important;
      max-width: 100%;
    }

    .edit-section {
      margin-top: 0;
    }
  }
}

// 超小屏幕适配
@media (max-width: 480px) {
  .dict-detail-card {
    height: unset;
    min-height: calc(100vh - 1rem);
  }

  .tab-navigation {
    .tab-item {
      padding: 0.6rem 0.5rem;
      font-size: 0.9rem;
    }
  }
}
</style>
