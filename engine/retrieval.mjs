// 这里只接触问题文本和手册。答案、题号和标注说明均不参与排序。
function normalize(text) {
  return text.normalize('NFKC').toUpperCase()
}

function counts(text) {
  const result = new Map()
  for (const char of normalize(text).match(/[\p{Script=Han}A-Z0-9]/gu) ?? []) {
    result.set(char, (result.get(char) ?? 0) + 1)
  }
  return result
}

// 两种方法共享同一个词表、IDF 和文档向量，型号与版本也写入基线文本。
function vectorizer(articles) {
  const texts = articles.map(a =>
    counts([a.product, a.model, a.version, a.title, a.text].join(' '))
  )
  const df = new Map()
  for (const text of texts) {
    for (const char of text.keys()) df.set(char, (df.get(char) ?? 0) + 1)
  }
  function unitVector(frequencies) {
    const weights = new Map()
    let squareSum = 0
    for (const [char, count] of frequencies) {
      // 未在手册出现的字按 df = 0 计入提问向量的长度，不会增加文档得分。
      const idf = 1 + Math.log((texts.length + 1) / ((df.get(char) ?? 0) + 1))
      const weight = (1 + Math.log(count)) * idf
      weights.set(char, weight)
      squareSum += weight * weight
    }
    const norm = Math.sqrt(squareSum)
    for (const [char, weight] of weights) weights.set(char, weight / norm)
    return weights
  }
  const vectors = new Map(articles.map((a, i) => [a.id, unitVector(texts[i])]))
  return question => {
    const query = unitVector(counts(question))
    return article => {
      const document = vectors.get(article.id)
      let cosine = 0
      for (const [char, weight] of query) cosine += weight * (document.get(char) ?? 0)
      return Number(cosine.toFixed(6))
    }
  }
}

// 业务边界是一问一个型号和一个版本。缺版本才回退至现行版。
export function scope(question, articles) {
  const input = normalize(question)
  const models = new Set()
  const versions = new Set()
  for (const match of input.matchAll(/(?<![A-Z0-9])([A-Z]{2})[\s_‐‑‒–—-]*(\d+)/g)) {
    models.add(match[1] + '-' + match[2])
  }
  for (const match of input.matchAll(/(?<![A-Z])V\s*(\d+(?:\.\d+)*)|第\s*(\d+(?:\.\d+)*)\s*版/g)) {
    versions.add('V' + (match[1] ?? match[2]))
  }
  if (models.size === 0) return { candidates: [], reason: '缺少型号，需追问' }
  if (models.size > 1) return { candidates: [], reason: '多个型号，需拆分' }
  if (versions.size > 1) return { candidates: [], reason: '多个版本，需拆分' }
  const sameModel = articles.filter(a => models.has(a.model))
  if (sameModel.length === 0) return { candidates: [], reason: '未收录该型号' }
  const candidates = sameModel.filter(a => versions.size ? versions.has(a.version) : a.current)
  if (candidates.length === 0) return { candidates, reason: '未收录指定版本' }
  return { candidates, reason: versions.size ? '限定型号和指定版本' : '限定型号和现行版本' }
}

export function createRetriever(articles) {
  const scorer = vectorizer(articles)
  return (question, method) => {
    if (method !== 'baseline' && method !== 'constrained') throw new Error('未知检索方法')
    const { candidates, reason } = method === 'baseline'
      ? { candidates: articles, reason: '在全部条款中检索' }
      : scope(question, articles)
    const score = scorer(question)
    const ranked = candidates
      .map(a => ({ id: a.id, score: score(a) }))
      .filter(hit => hit.score > 0)
      .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .slice(0, 3)
    return { ranked, candidateCount: candidates.length, reason }
  }
}

export function applyThreshold({ ranked, candidateCount, reason }, threshold) {
  const hits = ranked.filter(item => item.score >= threshold)
  const decision = candidateCount === 0 || hits.length ? reason
    : ranked.length ? '相似度低于阈值' : '没有共同字符'
  return { hits, candidateCount, decision }
}
