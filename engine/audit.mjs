// 事后诊断。重用已经固定的阈值，不用留出集重新挑选工作点。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyThreshold, createRetriever } from './retrieval.mjs'
import { judge, prepare, summarize } from './evaluate.mjs'
import { readArticles, readQuestions } from './fixtures.mjs'

const articles = readArticles()
const dev = readQuestions('dev', articles)
const evaluate = prepare(articles, dev)
const holdout = readQuestions('holdout', articles, dev)
const report = evaluate(holdout)
const recorded = JSON.parse(readFileSync(new URL('report.json', import.meta.url), 'utf8'))
assert.deepEqual(report, recorded, '报告与本地复算不一致，请检查输入、代码和生成时间')

const retrieve = createRetriever(articles)
const methods = Object.entries(report.methods)
const thresholds = [...new Set([0, ...methods.map(([, m]) => m.threshold)])].sort((a, b) => a - b)
console.log('本地复算与 report.json 一致。以下为留出集同阈值对照。')
console.log('阈值  方法  首条命中  前三命中  误召回  综合判对')
for (const t of thresholds) {
  for (const [key, method] of methods) {
    const rows = holdout.map(q => judge(q.expected, applyThreshold(retrieve(q.question, key), t)))
    const m = summarize(rows)
    console.log([
      t.toFixed(2), method.label, m.top1 + '/' + m.answerable, m.top3 + '/' + m.answerable,
      m.falsePositives + '/' + m.unanswerable, m.correct + '/' + m.total
    ].join('  '))
  }
}

const id = process.argv[2]
if (id) {
  const q = report.queries.find(q => q.id === id.toUpperCase())
  if (!q) {
    console.error('未找到题号 ' + id)
    process.exitCode = 1
  } else {
    console.log('\n' + q.id + '  ' + q.question)
    console.log('标注  ' + (q.expected.join('、') || '应空答') + '  ' + q.reason)
    for (const [key, method] of methods) {
      const raw = retrieve(q.question, key)
    const summary = [method.label, raw.reason, '阈值 ' + method.threshold.toFixed(2)]
    if (q[key].decision !== raw.reason) summary.push(q[key].decision)
    console.log('\n' + summary.join(' · '))
      for (const hit of raw.ranked) {
        const source = articles.find(a => a.id === hit.id)
        const state = q[key].hits.some(item => item.id === hit.id) ? '返回' : '舍弃'
        console.log([state, hit.id, hit.score.toFixed(6), source.source, source.title].join('  '))
      }
    }
  }
}
