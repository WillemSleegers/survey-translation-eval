// A word diff of two texts in the same language, for the corpus view: which words of each
// have no counterpart in the other. Words and punctuation marks are the tokens; whitespace
// isn't one. Tokens are compared as scripts/score.R's normalize() compares texts: typographic
// quotes, apostrophes, dashes and ellipses as their plain forms, and the field's first letter
// in either case, so a field score.R counts as a match shows no differences.

type Token = { start: number; end: number; key: string }

// An ellipsis, a word (with apostrophes inside it, as in don't), or any other single
// non-space character
const TOKEN = /\.\.\.|[\p{L}\p{N}\p{M}]+(?:['\u2018\u2019\u2032`][\p{L}\p{N}\p{M}]+)*|\S/gu

const normalizeToken = (token: string) =>
  token
    .replace(/[\u2018\u2019\u201A\u2032`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/[\u2012\u2013\u2014\u2212]/g, '-')
    .replace(/\.\.\./g, '\u2026')

const tokenize = (text: string): Token[] =>
  [...text.matchAll(TOKEN)].map((m, i) => {
    const key = normalizeToken(m[0])
    return {
      start: m.index,
      end: m.index + m[0].length,
      key: i === 0 ? key.charAt(0).toLowerCase() + key.slice(1) : key,
    }
  })

// Character ranges [start, end) of a text
export type Range = [number, number]

// The ranges of the tokens marked, with consecutive marked tokens joined into one range
// (taking the space between them along)
const toRanges = (tokens: Token[], marked: boolean[]): Range[] => {
  const ranges: Range[] = []
  tokens.forEach((token, i) => {
    if (!marked[i]) return
    if (i > 0 && marked[i - 1]) ranges[ranges.length - 1][1] = token.end
    else ranges.push([token.start, token.end])
  })
  return ranges
}

// The parts of a and of b that the other doesn't have: the tokens outside a longest common
// subsequence of the two
export const wordDiff = (a: string, b: string): [Range[], Range[]] => {
  const ta = tokenize(a)
  const tb = tokenize(b)
  const n = ta.length
  const m = tb.length
  // lcs[i][j]: the length of the longest common subsequence of ta[i..] and tb[j..]
  const lcs = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i][j] =
        ta[i].key === tb[j].key ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
  const markA = new Array<boolean>(n).fill(true)
  const markB = new Array<boolean>(m).fill(true)
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (ta[i].key === tb[j].key) {
      markA[i++] = false
      markB[j++] = false
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++
    else j++
  }
  return [toRanges(ta, markA), toRanges(tb, markB)]
}
