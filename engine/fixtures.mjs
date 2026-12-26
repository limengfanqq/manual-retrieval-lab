import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function load(name) {
  return JSON.parse(readFileSync(new URL(name + '.json', import.meta.url), 'utf8'))
}

function unique(values, field) {
  assert.equal(new Set(values).size, values.length, field + '重复')
}

export function readArticles() {
  const manuals = load('manuals')
  unique(manuals.map(m => m.model + '/' + m.version), '手册型号与版本组合')
  for (const model of new Set(manuals.map(m => m.model))) {
    const versions = manuals.filter(m => m.model === model)
    assert.equal(versions.filter(m => m.current === true).length, 1, model + ' 必须有一个现行版本')
  }
  const result = manuals.flatMap(({ clauses, ...manual }) => {
    assert.ok(clauses.length > 0 && typeof manual.current === 'boolean')
    unique(clauses.map(c => c.section), '同一手册的章节编号')
    return clauses.map(c => {
      const source = '《海岛灯具厂售后手册 · ' + manual.model + ' ' + manual.version + '》§' + c.section
      assert.ok([manual.model, manual.version, manual.product, c.id, c.title, c.text, c.section]
        .every(s => typeof s === 'string' && s.trim().length > 0), '条款字段缺失')
      return { ...manual, ...c, source }
    })
  })
  unique(result.map(a => a.id), '条款编号')
  return result
}

export function readQuestions(split, articles, prior = []) {
  assert.ok(split === 'dev' || split === 'holdout')
  const ids = new Set(articles.map(a => a.id))
  const questions = load(split).map(q => {
    assert.ok(q.id && q.question && q.reason, '题目字段缺失')
    assert.ok(Array.isArray(q.expected) && q.expected.every(id => ids.has(id)), q.id + ' 来源不存在')
    return { ...q, split }
  })
  const together = [...prior, ...questions]
  unique(together.map(q => q.id), '题目编号')
  unique(together.map(q => q.question), '题目文本')
  return questions
}
