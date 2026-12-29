// 前瞻武器的正式 ID 迁移与新增。
// ================================================================================
// 客户端前瞻表 (`ForesightWeaponTable`) 已经给出**正式 id** + 多语言名 + 图标, 所以前瞻
// 武器和已上线武器走同一套迁移流程: 把 `src/data/weapons.ts` 里的 `preview:<名称>` 换成正式
// id, 唯一区别是**保留 `source: 'preview'`** (前瞻徽标 / 未上线状态靠它渲染)。
//
// 与 `updatePreviewWeapons` (sync-game-data.ts, 按 ItemTable 名字把已上线武器迁走) 的分工:
//   - 已上线: updatePreviewWeapons 迁移 id 并**移除** source: 'preview', 随后 updateWeaponsFile
//     补齐等级/突破/技能等上游字段。
//   - 仍前瞻: 这里迁移 id 并**保留** source, 其余字段等实装后由 updateWeaponsFile 接管。
//   - 已迁过正式 id 但本次上游已收录 (`WeaponBasicTable`): 条目不会再走 `preview:名称`
//     分支, 所以由这里的 `releasedIds` 负责**摘掉** source: 'preview' (否则前瞻徽标永不消失)。
//
// 迁移前会逐字段核查人工条目与上游是否一致 (名称 / 稀有度 / 武器类型 / 三个宝石标签);
// 任何一项对不上就不迁移, 只报告 —— 上游是唯一真源, 对不上说明人工条目写错了或匹配错了。
//
// 上游出现新的前瞻武器、前台完全没有条目时, 由 `createIfMissing` 目标新增一条
// `source: 'preview'` 的正式 ID 条目; 无法解析的词条写 UNSUPPORTED_WEAPON_STAT,
// 不冒充“任意属性”。
// ================================================================================

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import type { ForesightWeaponStatSlots } from './foresight-weapon-stats'
import { WEAPON_TYPE_MAP } from './compare-weapons'
import { ensureSeparatorBefore, findMatchingDelimiter } from './ts-source-edit'
import { UNSUPPORTED_WEAPON_STAT } from '../../src/types/matrix'

/** 迁移目标 (由 `generate-foresight.ts` 的产物提供: 正式 id + 已解析的名字 + 上游字段)。 */
export interface ForesightWeaponTarget {
  formalId: string
  /** `src/data/weapons.ts` 里现在的临时 id (`preview:<名称>`) */
  previewId: string
  /** 上手游简中名 (`ForesightWeaponTable.name.id` → I18nTextTable_CN) */
  name: string
  /** 上游缺字段时为 null → 无法核查, 不迁移 */
  rarity: number | null
  weaponTypeId: string | null
  gemTagIds: string[]
  iconId: string
  /**
   * 只有确认缺失条目、并且上游字段完整时才自动新增。
   * 目标条目已存在时只维护 source: 'preview'，不会重复插入。
   */
  createIfMissing?: boolean
  /** 三槽位属性；未知标签写 UNSUPPORTED_WEAPON_STAT。createIfMissing 时必须提供。 */
  stats?: ForesightWeaponStatSlots
}

export interface ForesightMigrationResult {
  content: string
  /** 本次新增的前瞻条目 */
  inserted: string[]
  /** 本次迁成正式 id 的条目 */
  migrated: Array<{ previewId: string; formalId: string }>
  /** 已迁过 (id 已是正式 id) 的条目 */
  already: string[]
  /** 原本没标前瞻状态、已补上 `source: 'preview'` 的条目 */
  repaired: string[]
  /** 本次按上游更新三个词条字段的条目 */
  statUpdated: string[]
  /** 上游已收录 (已实装)、本次摘掉 `source: 'preview'` 的条目 */
  demoted: string[]
  /** 需要人工处理: 找不到条目 / id 冲突 / 字段对不上 */
  skipped: string[]
}

const RARITY_SECTION_LABEL: Record<number, string> = {
  6: '六',
  5: '五',
  4: '四',
  3: '三',
}

function formatTsString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

function formatStatValue(value: string | null): string {
  return value === null ? 'null' : formatTsString(value)
}

function sanitizeWeaponName(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

/** 把条目三个词条字段替换成上游解析结果，保留其余字段不动。 */
function applyStatFields(line: string, stats: ForesightWeaponStatSlots): string {
  let next = line
  for (const field of ['primaryStat', 'elementalDamage', 'specialAbility'] as const) {
    const pattern = new RegExp(`\\b${field}:\\s*(?:'(?:\\\\.|[^'\\\\])*'|null)`)
    next = next.replace(pattern, () => `${field}: ${formatStatValue(stats[field])}`)
  }
  return next
}

/** 生成一条新的前瞻武器条目；字段不足时返回原因，交给调用方报告。 */
function buildInsertedEntry(target: ForesightWeaponTarget): { line: string } | { problem: string } {
  if (target.rarity === null || RARITY_SECTION_LABEL[target.rarity] === undefined) {
    return { problem: '上游 rarity 不在站点收录的 3-6★ 范围' }
  }
  const name = sanitizeWeaponName(target.name)
  if (!name) return { problem: '上游缺名字' }
  if (target.weaponTypeId === null) return { problem: '上游缺 wpnType' }
  const type = WEAPON_TYPE_MAP[Number(target.weaponTypeId)]
  if (!type) return { problem: `未适配的武器类型 ${target.weaponTypeId}` }
  if (!target.stats) return { problem: '上游词条尚未解析' }
  const requiredStats = target.rarity >= 4
    ? [target.stats.primaryStat, target.stats.elementalDamage, target.stats.specialAbility]
    : [target.stats.primaryStat, target.stats.specialAbility]
  if (requiredStats.some((value) => value === null)) {
    return { problem: target.rarity >= 4 ? '4★ 以上武器缺少属性槽' : '3★ 武器缺少基础/技能属性槽' }
  }
  const iconId = target.iconId || target.formalId
  const line = `  { id: ${formatTsString(target.formalId)}, iconId: ${formatTsString(iconId)}, name: ${formatTsString(name)}, rarity: ${target.rarity}, type: ${formatTsString(type)}, primaryStat: ${formatStatValue(target.stats.primaryStat)}, elementalDamage: ${formatStatValue(target.stats.elementalDamage)}, specialAbility: ${formatStatValue(target.stats.specialAbility)}, acquisitionSources: [], chars: [], source: 'preview' },`
  return { line }
}

const WEAPONS_DECLARATION = 'export const weapons: Weapon[] = ['

function findContainerOpen(content: string, declaration: string): number {
  const declIndex = content.indexOf(declaration)
  return declIndex === -1 ? -1 : declIndex + declaration.length - 1
}

function findContainerEnd(content: string, declaration: string): number {
  const openIndex = findContainerOpen(content, declaration)
  return openIndex === -1 ? -1 : findMatchingDelimiter(content, openIndex)
}

/** 按稀有度区段插入新条目；区段缺失时退化为追加到数组末尾。 */
function insertEntriesByRarity(content: string, entriesByRarity: Map<number, string[]>): string {
  let next = content
  for (const rarity of [6, 5, 4, 3]) {
    const newLines = entriesByRarity.get(rarity)
    if (!newLines || newLines.length === 0) continue
    const marker = `// ===== ${RARITY_SECTION_LABEL[rarity]}星`
    let markerIndex = next.indexOf(marker)
    if (markerIndex >= 0) {
      // 空区段前面上一段的最后一条可能没有尾逗号；先补在最后一个 code token
      // 后面，不能补到行尾注释里。
      const openIndex = findContainerOpen(next, WEAPONS_DECLARATION)
      if (openIndex >= 0) {
        const separator = ensureSeparatorBefore(next, openIndex, markerIndex)
        if (separator.delta > 0) {
          next = separator.content
          markerIndex += separator.delta
        }
      }
      const markerLineEnd = next.indexOf('\n', markerIndex)
      let insertPos = markerLineEnd === -1 ? next.length : markerLineEnd + 1
      // 越过区段标题后紧跟的注释/空行，避免把注释和新条目拆开。
      while (insertPos < next.length) {
        const lineEnd = next.indexOf('\n', insertPos)
        const line = next.slice(insertPos, lineEnd === -1 ? next.length : lineEnd)
        if (/^\s*\/\/\s*=====/.test(line)) break
        if (!/^\s*(\/\/.*)?$/.test(line)) break
        if (lineEnd === -1) {
          insertPos = next.length
          break
        }
        insertPos = lineEnd + 1
      }
      next = `${next.slice(0, insertPos)}${newLines.join('\n')}\n${next.slice(insertPos)}`
      continue
    }
    let closeIndex = findContainerEnd(next, WEAPONS_DECLARATION)
    if (closeIndex === -1) continue
    const openIndex = findContainerOpen(next, WEAPONS_DECLARATION)
    if (openIndex >= 0) {
      const separator = ensureSeparatorBefore(next, openIndex, closeIndex)
      if (separator.delta > 0) {
        next = separator.content
        closeIndex += separator.delta
      }
    }
    const needsLeadingNewline = closeIndex > 0 && next[closeIndex - 1] !== '\n'
    next = `${next.slice(0, closeIndex)}${needsLeadingNewline ? '\n' : ''}${newLines.join('\n')}\n${next.slice(closeIndex)}`
  }
  return next
}

/** 给条目补上前瞻状态 (上游前瞻表里有 = 未上线), 返回补过的行。 */
function ensurePreviewSource(line: string): string {
  if (/source:\s*'preview'/.test(line)) return line
  // 行尾形如 `, chars: [...], },` / `, },` -> 插到收尾的 ` }` 之前
  const index = line.lastIndexOf(' }')
  if (index < 0) return line
  return `${line.slice(0, index)}, source: 'preview'${line.slice(index)}`
}

/**
 * 摘掉条目上的前瞻状态 (上游已收录 = 已实装)。条目字段顺序由同步维护, 所以只需处理
 * 两种形态: 行尾的 `, source: 'preview' }` 与行中的 `source: 'preview', `。
 */
function removePreviewSource(line: string): string {
  return line
    .replace(/,\s*source:\s*'preview'(?=\s*\},?\s*$)/, '')
    .replace(/source:\s*'preview',\s*/, '')
}

/**
 * 行首的 `id: 'xxx'` 字段匹配 (锚定, 不做子串包含)。
 *
 * `line.includes("id: 'wpn_x'")` 会误命中别的字段: 例如 `previewId: 'preview:唤月'`
 * 含子串 `id: 'preview:唤月'`; `[\`{,\`]` 前缀把它限定为对象的 id 字段。
 */
function lineId(line: string): string | null {
  const match = /(?:^|[{,]) *id: *'([^']*)'/.exec(line)
  return match ? match[1] : null
}

/** `gat_passive_attr_wisd` / `gst_passive_keyword` → 客户端 gemTagId (`attr_wisd` / `keyword`) */
function normalizeClientTag(cepTag: string): string {
  return cepTag.replace(/^ga?t_passive_/, '').replace(/^gst_passive_/, '')
}

function fieldOf(line: string, field: string): string | null {
  const match = new RegExp(`${field}:\\s*'([^']*)'`).exec(line)
  return match ? match[1] : null
}

function valueOf(line: string, field: string): string | null | undefined {
  const quoted = new RegExp(`${field}:\\s*'([^']*)'`).exec(line)
  if (quoted) return quoted[1]
  if (new RegExp(`${field}:\\s*null`).test(line)) return null
  return undefined
}

/** 逐字段核查人工条目与上游是否一致; 返回不一致清单 (空数组 = 可以迁移)。 */
function verifyEntry(line: string, target: ForesightWeaponTarget): string[] {
  const problems: string[] = []
  if (target.rarity === null) problems.push('上游缺 rarity — 无法核查')
  if (target.weaponTypeId === null) problems.push('上游缺 wpnType — 无法核查')
  if (target.name.length === 0) problems.push('上游缺名字 — 无法核查')
  if (problems.length > 0) return problems

  const name = fieldOf(line, 'name')
  const expectedName = sanitizeWeaponName(target.name)
  if (name !== expectedName) problems.push(`name: 条目 "${name ?? '<缺>'}" ≠ 上游 "${expectedName}"`)

  const rarity = /rarity:\s*(\d+)/.exec(line)?.[1]
  if (rarity !== String(target.rarity)) problems.push(`rarity: 条目 ${rarity ?? '<缺>'} ≠ 上游 ${target.rarity}`)

  const type = fieldOf(line, 'type')
  const expectedType = target.weaponTypeId === null
    ? undefined
    : WEAPON_TYPE_MAP[Number(target.weaponTypeId)]
  if (expectedType && type !== expectedType) problems.push(`type: 条目 "${type ?? '<缺>'}" ≠ 上游 "${expectedType}"`)

  if (target.stats) {
    for (const field of ['primaryStat', 'elementalDamage', 'specialAbility'] as const) {
      const actual = valueOf(line, field)
      const expected = target.stats[field]
      if (actual === undefined) {
        problems.push(`${field}: 条目缺少该字段`)
        continue
      }
      const actualKnown = actual !== null && actual !== UNSUPPORTED_WEAPON_STAT
      const expectedKnown = expected !== null && expected !== UNSUPPORTED_WEAPON_STAT
      if (actualKnown && expectedKnown && actual !== expected) {
        problems.push(`${field}: 条目 "${actual}" ≠ 上游 "${expected}"`)
      }
    }
  } else {
    const entryTags = ['primaryStat', 'elementalDamage', 'specialAbility']
      .map((field) => fieldOf(line, field))
      .filter((tag): tag is string => tag !== null)
      .map(normalizeClientTag)
      .sort()
    const expectedTags = [...target.gemTagIds].sort()
    if (entryTags.join('|') !== expectedTags.join('|')) {
      problems.push(`gemTagIds: 条目 [${entryTags.join(',')}] ≠ 上游 [${expectedTags.join(',')}]`)
    }
  }
  return problems
}

/**
 * 把 `content` 里的前瞻条目迁到正式 id, 并维护 `source: 'preview'` 前瞻状态。
 * `releasedIds` = 本次上游 `WeaponBasicTable` 收录的 id (已实装): 这些条目上的前瞻状态会被摘掉。
 * 纯函数 (不碰文件系统), 便于 fixture 测试。
 */
export function migrateForesightWeaponsFile(
  content: string,
  targets: ForesightWeaponTarget[],
  releasedIds: readonly string[] = [],
): ForesightMigrationResult {
  const lines = content.split('\n')
  const inserted: string[] = []
  const migrated: Array<{ previewId: string; formalId: string }> = []
  const already: string[] = []
  const repairedIds: string[] = []
  const statUpdatedIds: string[] = []
  const demotedIds: string[] = []
  const skipped: string[] = []
  const pendingInserts = new Map<number, string[]>()
  // 迁移护栏: 不覆盖已存在的正式 id, 也不让两个前瞻条目撞到同一个 id
  const existingFormalIds = new Set(lines.map(lineId).filter((id): id is string => id !== null && id.startsWith('wpn_')))
  const plannedFormalIds = new Set<string>()
  const applyTargetStats = (line: string, target: ForesightWeaponTarget): string => {
    if (!target.stats) return line
    const next = applyStatFields(line, target.stats)
    if (next !== line && !statUpdatedIds.includes(target.formalId)) {
      statUpdatedIds.push(target.formalId)
    }
    return next
  }

  for (const target of targets) {
    if (target.createIfMissing) {
      const formalIndex = lines.findIndex((line) => lineId(line) === target.formalId)
      if (formalIndex >= 0) {
        already.push(`${target.formalId} (${target.name})`)
        const before = lines[formalIndex]
        const next = ensurePreviewSource(applyTargetStats(before, target))
        if (next !== before) {
          lines[formalIndex] = next
          if (!/source:\s*'preview'/.test(before)) repairedIds.push(target.formalId)
        }
        continue
      }
      if (plannedFormalIds.has(target.formalId)) {
        skipped.push(`${target.formalId}: 同一轮里已有另一个新增目标 — 需人工确认`)
        continue
      }
      const built = buildInsertedEntry(target)
      if ('problem' in built) {
        skipped.push(`${target.formalId}: ${built.problem} — 未新增`)
        continue
      }
      const rarity = target.rarity
      if (rarity === null) {
        skipped.push(`${target.formalId}: 上游缺 rarity — 未新增`)
        continue
      }
      pendingInserts.set(rarity, [...(pendingInserts.get(rarity) ?? []), built.line])
      existingFormalIds.add(target.formalId)
      plannedFormalIds.add(target.formalId)
      inserted.push(target.formalId)
      continue
    }
    // 已迁移 (条目 id 就是正式 id): 只确认前瞻状态还在, 不重复迁移也不报冲突
    if (target.previewId === target.formalId) {
      const formalIndex = lines.findIndex((line) => lineId(line) === target.formalId)
      if (formalIndex < 0) {
        skipped.push(`${target.formalId}: weapons.ts 里找不到该条目`)
        continue
      }
      already.push(`${target.formalId} (${target.name})`)
      const before = lines[formalIndex]
      const next = ensurePreviewSource(applyTargetStats(before, target))
      if (next !== before) {
        lines[formalIndex] = next
        if (!/source:\s*'preview'/.test(before)) repairedIds.push(target.formalId)
      }
      continue
    }
    const lineIndex = lines.findIndex((line) => lineId(line) === target.previewId)
    if (lineIndex < 0) {
      if (existingFormalIds.has(target.formalId)) {
        already.push(`${target.formalId} (${target.name})`)
        // 已用正式 id 但漏标前瞻状态 -> 补上 (上游前瞻表是唯一真源)
      const formalIndex = lines.findIndex((line) => lineId(line) === target.formalId)
        if (formalIndex >= 0) {
          const before = lines[formalIndex]
          const next = ensurePreviewSource(applyTargetStats(before, target))
          if (next !== before) {
            lines[formalIndex] = next
            if (!/source:\s*'preview'/.test(before)) repairedIds.push(target.formalId)
          }
        }
      } else {
        skipped.push(`${target.previewId}: weapons.ts 里找不到该条目, 也没有 ${target.formalId}`)
      }
      continue
    }
    if (existingFormalIds.has(target.formalId) || plannedFormalIds.has(target.formalId)) {
      skipped.push(`${target.previewId}: 正式 id ${target.formalId} 已被占用 — 需人工确认`)
      continue
    }
    const problems = verifyEntry(lines[lineIndex], target)
    if (problems.length > 0) {
      skipped.push(`${target.previewId}: 与上游不一致 (${problems.join('; ')}) — 未迁移`)
      continue
    }
    const beforeSource = lines[lineIndex]
    const renamed = applyTargetStats(
      beforeSource.replace(`id: '${target.previewId}'`, () => `id: ${formatTsString(target.formalId)}`),
      target,
    )
    lines[lineIndex] = ensurePreviewSource(renamed)
    if (!/source:\s*'preview'/.test(beforeSource)) repairedIds.push(target.formalId)
    existingFormalIds.add(target.formalId)
    plannedFormalIds.add(target.formalId)
    migrated.push({ previewId: target.previewId, formalId: target.formalId })
  }

  // 上游已收录 (已实装) = 不再是前瞻。targets 只含仍在前瞻表里的条目, 所以这一组跟上面的
  // migrated/repaired 不会重叠 —— 它们按 id 各管一行。
  for (const releasedId of releasedIds) {
    const index = lines.findIndex((line) => lineId(line) === releasedId)
    if (index < 0) continue
    const demoted = removePreviewSource(lines[index])
    if (demoted === lines[index]) continue
    lines[index] = demoted
    demotedIds.push(releasedId)
  }

  let nextContent = lines.join('\n')
  if (pendingInserts.size > 0) {
    nextContent = insertEntriesByRarity(nextContent, pendingInserts)
  }
  const emittedIds = new Set([...nextContent.matchAll(/\bid:\s*'([^']+)'/g)].map((match) => match[1]))
  const failedInserted = inserted.filter((id) => !emittedIds.has(id))
  for (const id of failedInserted) {
    skipped.push(`${id}: 内容插入失败 — 未新增`)
  }
  const finalInserted = inserted.filter((id) => emittedIds.has(id))
  return {
    content: nextContent,
    inserted: finalInserted,
    migrated,
    already,
    repaired: repairedIds,
    statUpdated: statUpdatedIds,
    demoted: demotedIds,
    skipped,
  }
}

/** 读取 `src/data/weapons.ts`, 迁移 (updateMode) 或只报告。 */
export function migrateForesightWeapons(
  weaponsTsPath: string,
  targets: ForesightWeaponTarget[],
  releasedIds: readonly string[],
  updateMode: boolean,
): {
  inserted: string[]
  migrated: ForesightMigrationResult['migrated']
  already: string[]
  repaired: string[]
  statUpdated: string[]
  demoted: string[]
  skipped: string[]
} {
  if (!existsSync(weaponsTsPath)) {
    return {
      inserted: [],
      migrated: [],
      already: [],
      repaired: [],
      statUpdated: [],
      demoted: [],
      skipped: ['weapons.ts 不存在'],
    }
  }
  const content = readFileSync(weaponsTsPath, 'utf-8')
  const result = migrateForesightWeaponsFile(content, targets, releasedIds)
  if (
    updateMode
    && (
      result.inserted.length > 0
      || result.migrated.length > 0
      || result.repaired.length > 0
      || result.statUpdated.length > 0
      || result.demoted.length > 0
    )
  ) {
    writeFileSync(weaponsTsPath, result.content, 'utf-8')
  }
  return {
    inserted: result.inserted,
    migrated: result.migrated,
    already: result.already,
    repaired: result.repaired,
    statUpdated: result.statUpdated,
    demoted: result.demoted,
    skipped: result.skipped,
  }
}
