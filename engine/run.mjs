import { writeFileSync } from 'node:fs'
import { readArticles, readQuestions } from './fixtures.mjs'
import { prepare } from './evaluate.mjs'

const articles = readArticles()
const dev = readQuestions('dev', articles)
const evaluate = prepare(articles, dev)
const holdout = readQuestions('holdout', articles, dev)
const report = evaluate(holdout)

writeFileSync(new URL('report.json', import.meta.url), JSON.stringify(report, null, 2) + '\n')
console.log(report.title + ' · ' + articles.length + ' 条 · ' + report.queries.length + ' 题')
for (const [key, method] of Object.entries(report.methods)) {
  const m = report.metrics.holdout[key]
  const failures = report.queries
    .filter(q => q.split === 'holdout' && !q[key].correct)
    .map(q => q.id).join('、')
  console.log(
    method.label + '｜阈值 ' + method.threshold.toFixed(2) +
    '｜留出 Top1 ' + m.top1 + '/' + m.answerable +
    '｜Top3 ' + m.top3 + '/' + m.answerable +
    '｜误召回 ' + m.falsePositives + '/' + m.unanswerable +
    '｜判断正确 ' + m.correct + '/' + m.total +
    '｜失败题 ' + (failures || '无')
  )
}
console.log('完整结果已保存在 engine/report.json')
