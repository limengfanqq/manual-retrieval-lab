import { applyThreshold, createRetriever } from './retrieval.mjs'

const METHODS = ['baseline', 'constrained']
export const cutoffs = Array.from({ length: 21 }, (_, i) => i / 20)

// Top-K 只对有标准来源的题目计分。无答案题只看是否返回了任何来源。
export function judge(expected, result) {
  const answerable = expected.length > 0
  const abstained = result.hits.length === 0
  const top1 = answerable ? expected.includes(result.hits[0]?.id) : null
  const top3 = answerable ? result.hits.some(hit => expected.includes(hit.id)) : null
  return {
    ...result, top1, top3, abstained,
    falsePositive: !answerable && !abstained,
    correct: answerable ? top1 : abstained
  }
}

export function summarize(results) {
  const total = results.length
  const answerable = results.filter(row => row.top1 !== null).length
  const unanswerable = total - answerable
  const count = key => results.filter(row => row[key] === true).length
  const top1 = count('top1')
  const top3 = count('top3')
  const abstained = count('abstained')
  const falsePositives = count('falsePositive')
  const correct = count('correct')
  const ratio = (a, b) => b ? a / b : null
  return {
    total, answerable, unanswerable, top1, top3, abstained, falsePositives, correct,
    top1Rate: ratio(top1, answerable),
    top3Rate: ratio(top3, answerable),
    falsePositiveRate: ratio(falsePositives, unanswerable),
    accuracy: ratio(correct, total)
  }
}

// 用开发集独立选阈值。同分时依次偏好误召回更少、阈值更低的方案。
function calibrate(retrieve, dev, method) {
  const rows = dev.map(q => ({ expected: q.expected, found: retrieve(q.question, method) }))
  const trials = cutoffs.map(threshold => {
    const scores = rows.map(row => judge(row.expected, applyThreshold(row.found, threshold)))
    const { correct, falsePositives } = summarize(scores)
    return { threshold, correct, falsePositives }
  })
  return trials.sort((a, b) =>
    b.correct - a.correct || a.falsePositives - b.falsePositives || a.threshold - b.threshold
  )[0].threshold
}

function byMethod(fn) {
  return Object.fromEntries(METHODS.map(method => [method, fn(method)]))
}

export function prepare(articles, dev) {
  const retrieve = createRetriever(articles)
  const thresholds = byMethod(method => calibrate(retrieve, dev, method))
  // 此时阈值已经确定。调用方现在才需要读取留出题。
  return holdout => {
    const queries = [...dev, ...holdout].map(q => ({
      ...q,
      ...byMethod(method => {
        const result = applyThreshold(retrieve(q.question, method), thresholds[method])
        return judge(q.expected, result)
      })
    }))
    const metrics = {}
    for (const split of ['dev', 'holdout', 'all']) {
      const rows = queries.filter(q => split === 'all' || split === q.split)
      metrics[split] = byMethod(method => summarize(rows.map(q => q[method])))
    }
    return {
      schemaVersion: 1,
      title: '海岛灯具厂售后手册检索验收',
      description: '虚构数据，离线检索。比较返回的条款来源和空答决策，未使用大模型或真实客户资料。',
      methods: {
        baseline: {
          label: '字符检索',
          description: '将型号、版本、品名、标题和正文按单字做 TF-IDF 余弦排序。',
          threshold: thresholds.baseline
        },
        constrained: {
          label: '型号与版本筛选',
          description: '采用同一字符评分，先限定型号和版本。未写版本时使用现行版，资料缺失时空答。',
          threshold: thresholds.constrained
        }
      },
      articles, queries, metrics
    }
  }
}
