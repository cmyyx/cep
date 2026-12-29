// Small TypeScript source scanner used by line-oriented data-file edits.
//
// It deliberately does not try to be a full parser: generated data files consist
// of object literals, strings and comments. The scanner only needs to prevent
// brackets and comment markers inside strings/comments from affecting edits.

type ScanMode = 'code' | 'single' | 'double' | 'template' | 'lineComment' | 'blockComment'

/** Find the closing delimiter matching `openIndex` (`[`, `{` or `(`). */
export function findMatchingDelimiter(content: string, openIndex: number): number {
  const open = content[openIndex]
  const close = open === '[' ? ']' : open === '{' ? '}' : open === '(' ? ')' : ''
  if (!close) return -1

  let depth = 0
  let mode: ScanMode = 'code'
  let escaped = false

  for (let index = openIndex; index < content.length; index += 1) {
    const ch = content[index]
    const next = content[index + 1]

    if (mode === 'lineComment') {
      if (ch === '\n') mode = 'code'
      continue
    }
    if (mode === 'blockComment') {
      if (ch === '*' && next === '/') {
        mode = 'code'
        index += 1
      }
      continue
    }
    if (mode === 'single' || mode === 'double' || mode === 'template') {
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (
        (mode === 'single' && ch === "'") ||
        (mode === 'double' && ch === '"') ||
        (mode === 'template' && ch === '`')
      ) {
        mode = 'code'
      }
      continue
    }

    if (ch === "'") {
      mode = 'single'
      continue
    }
    if (ch === '"') {
      mode = 'double'
      continue
    }
    if (ch === '`') {
      mode = 'template'
      continue
    }
    if (ch === '/' && next === '/') {
      mode = 'lineComment'
      index += 1
      continue
    }
    if (ch === '/' && next === '*') {
      mode = 'blockComment'
      index += 1
      continue
    }

    if (ch === open) depth += 1
    if (ch === close) {
      depth -= 1
      if (depth === 0) return index
    }
  }

  return -1
}

/**
 * Index of the last non-whitespace code character in `[start, end)`.
 * String contents and comments are ignored; the closing quote/backtick of a
 * string counts as a code character so an array of strings still has a token.
 */
export function findLastSignificantIndex(content: string, start: number, end: number): number | null {
  let last: number | null = null
  let mode: ScanMode = 'code'
  let escaped = false

  for (let index = start; index < Math.min(end, content.length); index += 1) {
    const ch = content[index]
    const next = content[index + 1]

    if (mode === 'lineComment') {
      if (ch === '\n') mode = 'code'
      continue
    }
    if (mode === 'blockComment') {
      if (ch === '*' && next === '/') {
        mode = 'code'
        index += 1
      }
      continue
    }
    if (mode === 'single' || mode === 'double' || mode === 'template') {
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (
        (mode === 'single' && ch === "'") ||
        (mode === 'double' && ch === '"') ||
        (mode === 'template' && ch === '`')
      ) {
        mode = 'code'
        last = index
      }
      continue
    }

    if (ch === "'") {
      mode = 'single'
      continue
    }
    if (ch === '"') {
      mode = 'double'
      continue
    }
    if (ch === '`') {
      mode = 'template'
      continue
    }
    if (ch === '/' && next === '/') {
      mode = 'lineComment'
      index += 1
      continue
    }
    if (ch === '/' && next === '*') {
      mode = 'blockComment'
      index += 1
      continue
    }
    if (!/\s/.test(ch)) last = index
  }

  return last
}

/**
 * Ensure a comma follows the final element before `beforeIndex`.
 * The insert position is returned as a delta so callers can adjust any
 * positions they already computed.
 */
export function ensureSeparatorBefore(
  content: string,
  openIndex: number,
  beforeIndex: number,
): { content: string; delta: number } {
  const last = findLastSignificantIndex(content, openIndex + 1, beforeIndex)
  if (last === null || last === openIndex || content[last] === ',') {
    return { content, delta: 0 }
  }
  return {
    content: `${content.slice(0, last + 1)},${content.slice(last + 1)}`,
    delta: 1,
  }
}

interface ObjectRange {
  start: number
  end: number
}

/** Top-level object literals inside the array declared by `declaration`. */
function findTopLevelObjectRanges(content: string, declaration: string): ObjectRange[] {
  const declIndex = content.indexOf(declaration)
  if (declIndex === -1) return []
  const openIndex = declIndex + declaration.length - 1
  const closeIndex = findMatchingDelimiter(content, openIndex)
  if (closeIndex === -1) return []

  const ranges: ObjectRange[] = []
  const stack: string[] = []
  let mode: ScanMode = 'code'
  let escaped = false

  for (let index = openIndex + 1; index < closeIndex; index += 1) {
    const ch = content[index]
    const next = content[index + 1]

    if (mode === 'lineComment') {
      if (ch === '\n') mode = 'code'
      continue
    }
    if (mode === 'blockComment') {
      if (ch === '*' && next === '/') {
        mode = 'code'
        index += 1
      }
      continue
    }
    if (mode === 'single' || mode === 'double' || mode === 'template') {
      if (escaped) {
        escaped = false
        continue
      }
      if (ch === '\\') {
        escaped = true
        continue
      }
      if (
        (mode === 'single' && ch === "'") ||
        (mode === 'double' && ch === '"') ||
        (mode === 'template' && ch === '`')
      ) {
        mode = 'code'
      }
      continue
    }

    if (ch === "'") {
      mode = 'single'
      continue
    }
    if (ch === '"') {
      mode = 'double'
      continue
    }
    if (ch === '`') {
      mode = 'template'
      continue
    }
    if (ch === '/' && next === '/') {
      mode = 'lineComment'
      index += 1
      continue
    }
    if (ch === '/' && next === '*') {
      mode = 'blockComment'
      index += 1
      continue
    }

    if (ch === '{' && stack.length === 0) {
      const end = findMatchingDelimiter(content, index)
      if (end !== -1 && end < closeIndex) {
        ranges.push({ start: index, end })
        index = end
      }
      continue
    }
    if (ch === '[' || ch === '{' || ch === '(') {
      stack.push(ch)
      continue
    }
    if (ch === ']' || ch === '}' || ch === ')') {
      const expected = ch === ']' ? '[' : ch === '}' ? '{' : '('
      if (stack[stack.length - 1] === expected) stack.pop()
    }
  }

  return ranges
}

/** Remove complete top-level objects whose top-level `id` is in `ids`. */
export function removeTopLevelObjectsById(
  content: string,
  declaration: string,
  ids: ReadonlySet<string>,
): string {
  const ranges = findTopLevelObjectRanges(content, declaration)
  const removals: ObjectRange[] = []
  for (const range of ranges) {
    const match = /\bid:\s*'([^']*)'/.exec(content.slice(range.start, range.end + 1))
    if (!match || !ids.has(match[1])) continue
    let after = range.end + 1
    while (after < content.length && /\s/.test(content[after])) after += 1
    removals.push({
      start: range.start,
      end: content[after] === ',' ? after + 1 : range.end + 1,
    })
  }

  let next = content
  for (const removal of removals.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, removal.start) + next.slice(removal.end)
  }
  return next
}
