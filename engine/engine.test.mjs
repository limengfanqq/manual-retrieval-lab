import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readArticles, readQuestions } from './fixtures.mjs'
import { applyThreshold, createRetriever, scope } from './retrieval.mjs'
import { cutoffs, judge, prepare, summarize } from './evaluate.mjs'

const articles = readArticles()
const dev = readQuestions('dev', articles)
const evaluate = prepare(articles, dev)
const holdout = readQuestions('holdout', articles, dev)
const report = evaluate(holdout)
const retrieve = createRetriever(articles)

test('语料、题目和分组完整，留出集不重复开发集的标准条款', () => {
  assert.equal(articles.length, 24)
  assert.equal(new Set(articles.map(a => a.source)).size, articles.length)
  assert.deepEqual([dev.length, holdout.length], [12, 16])
  assert.deepEqual([dev, holdout].map(set => set.filter(q => !q.expected.length).length), [4, 5])
  const seen = new Set(dev.flatMap(q => q.expected))
  assert.ok(holdout.flatMap(q => q.expected).every(id => !seen.has(id)))
  const referencesHL60 = q => scope(q.question, articles).candidates.some(a => a.model === 'HL-60')
  assert.ok(!dev.some(referencesHL60) && holdout.some(referencesHL60))
  for (const q of report.queries) {
    for (const id of q.expected) {
      assert.ok(scope(q.question, articles).candidates.some(a => a.id === id), q.id)
    }
  }
})

test('全角、大小写、空格和数字版次的解析，缺失版次只取现行版', () => {
  for (const text of ['ＨＬ－２０ Ｖ１', 'hl 20 v1', 'HL20 第 1 版', 'HL-20V1']) {
    const found = scope(text, articles).candidates
    assert.equal(found.length, 4)
    assert.ok(found.every(a => a.model === 'HL-20' && a.version === 'V1'))
  }
  const current = scope('HL-30', articles).candidates
  assert.equal(current.length, 4)
  assert.ok(current.every(a => a.model === 'HL-30' && a.current))
})

test('型号缺失、明确未知的型号或版号、多型号或多版均不会偷偷改选现行版', () => {
  for (const text of ['V1', 'HL-99', 'XY-20', 'HL-20 V3', 'HL-20 V1.1', 'HL-20 V1 V2', 'HL-20 HL-30']) {
    assert.equal(scope(text + ' 机身序列号', articles).candidates.length, 0, text)
  }
})

test('两篇小文档的评分可从词频、文档频率和余弦公式独立复算', () => {
  const lookup = createRetriever([{ id: 'A', text: '甲甲乙' }, { id: 'B', text: '乙丙' }])
  const rare = (1 + Math.log(2)) * (1 + Math.log(3 / 2))
  const score = Number((rare / Math.hypot(rare, 1)).toFixed(6))
  assert.deepEqual(lookup('甲', 'baseline').ranked, [{ id: 'A', score }])
})

test('等分按编号排序，最多三项，不返回零分，恰好等于阈值的候选保留', () => {
  const tie = createRetriever(['Z', 'X', 'W', 'Y'].map(id => ({ ...articles[0], id })))
  assert.deepEqual(tie('序列号', 'baseline').ranked.map(hit => hit.id), ['W', 'X', 'Y'])
  assert.deepEqual(tie('！？', 'baseline').ranked, [])
  const raw = { candidateCount: 2, reason: '手算', ranked: [{ id: 'A', score: 0.2 }, { id: 'B', score: 0.19 }] }
  assert.deepEqual(applyThreshold(raw, 0.2).hits.map(hit => hit.id), ['A'])
})

test('按独立的手算例核对 Top1、Top3、漏答、空答和误召回分母', () => {
  const check = (gold, ids) => judge(gold, { hits: ids.map(id => ({ id })) })
  const rows = [
    check(['A'], ['A']), check(['B'], ['A', 'B']), check(['C'], []),
    check([], ['B']), check([], [])
  ]
  assert.equal(rows[4].top1, null)
  assert.equal(rows[3].top3, null)
  assert.deepEqual(summarize(rows), {
    total: 5, answerable: 3, unanswerable: 2, top1: 1, top3: 2,
    abstained: 2, falsePositives: 1, correct: 2,
    top1Rate: 1 / 3, top3Rate: 2 / 3, falsePositiveRate: 1 / 2, accuracy: 2 / 5
  })
  assert.equal(summarize([rows[0]]).falsePositiveRate, null)
  assert.equal(summarize([rows[4]]).top1Rate, null)
})

test('开发集按既定目标选择阈值，改变留出标签不改变阈值、排序和空答', () => {
  const altered = evaluate(holdout.map(q => ({ ...q, expected: [], reason: '标签隔离测试' })))
  assert.deepEqual(altered.methods, report.methods)
  for (const key of Object.keys(report.methods)) {
    const decisions = run => run.queries.map(q => [q[key].hits, q[key].abstained])
    assert.deepEqual(decisions(altered), decisions(report))
    const best = report.metrics.dev[key]
    for (const t of cutoffs) {
      const rows = dev.map(q => judge(q.expected, applyThreshold(retrieve(q.question, key), t)))
      const m = summarize(rows)
      assert.ok(m.correct <= best.correct)
      if (m.correct === best.correct) {
        assert.ok(m.falsePositives >= best.falsePositives)
        if (m.falsePositives === best.falsePositives) assert.ok(t >= report.methods[key].threshold)
      }
    }
  }
})

test('逐题核对返回的来源、排序、阈值、误召回与总数', () => {
  for (const key of Object.keys(report.methods)) {
    for (const q of report.queries) {
      const row = q[key]
      assert.ok(row.hits.length <= 3)
      assert.equal(row.abstained, row.hits.length === 0)
      assert.equal(row.falsePositive, !q.expected.length && !row.abstained)
      assert.equal(row.correct, q.expected.length ? q.expected.includes(row.hits[0]?.id) : row.abstained)
      for (const [i, hit] of row.hits.entries()) {
        assert.ok(articles.some(a => a.id === hit.id))
        assert.ok(hit.score >= report.methods[key].threshold && hit.score <= 1)
        if (i) assert.ok(row.hits[i - 1].score >= hit.score)
      }
    }
    for (const split of ['dev', 'holdout', 'all']) {
      const m = report.metrics[split][key]
      assert.equal(m.correct, m.top1 + m.unanswerable - m.falsePositives)
      assert.equal(m.total, m.answerable + m.unanswerable)
      assert.ok(m.top1 <= m.top3 && m.top3 <= m.answerable)
    }
  }
})

test('重新读取夹具并运行与交付的报告逐字段一致', () => {
  const saved = JSON.parse(readFileSync(new URL('report.json', import.meta.url), 'utf8'))
  assert.deepEqual(saved, report)
  assert.deepEqual(prepare(readArticles(), dev)(holdout), report)
})
