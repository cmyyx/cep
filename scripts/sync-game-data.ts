#!/usr/bin/env node
import {
  isLocalSource,
  materializeRemoteTables,
  probeRemoteUpstream,
  resolveUpstreamSource,
  usesLocalCheckout,
  validatePaths,
} from './lib/upstream'
import type { UpstreamSource } from './lib/upstream'
import { generateWeaponI18n } from './lib/generate-weapons'
import { generateWeaponStatsI18n } from './lib/generate-weapon-stats-i18n'
import { generateEquipI18n } from './lib/generate-equips'
import { generateDungeonI18n } from './lib/generate-dungeons'
import { generateMetadataI18n } from './lib/generate-metadata'
import { generateStatI18n } from './lib/generate-stat-i18n'
import { generateCharacterI18n } from './lib/generate-characters'
import { generateWikiData } from './lib/generate-wiki-data'
import { loadGachaPoolData } from './lib/gacha-pools'
import {
  canInsertForesightWeapon,
  describeForesightData,
  generateForesightData,
  getForesightGateReport,
  readReleasedWeaponIds,
} from './lib/generate-foresight'
import { migrateForesightWeapons } from './lib/migrate-foresight-weapons'
import { resolveForesightWeaponStats } from './lib/foresight-weapon-stats'
import { buildGemTableLookup } from './lib/stat-mapping'
import { updateBannerFile } from './lib/update-banner-file'
import { exportGameI18nTables } from './lib/export-game-i18n'
import { compareWeapons } from './lib/compare-weapons'
import { compareEquips } from './lib/compare-equips'
import { compareDungeons } from './lib/compare-dungeons'
import { updateWeaponsFile, updateEquipsFile, updateDungeonsFile, reconcileWeaponsIconIds } from './lib/update-data-files'
import { validateAllData, validateCharacterAvatarMappings, validateImages, partitionValidationIssues } from './lib/validate-data'
import { convertWikiAssets } from './lib/convert-icons'
import { downloadCharacterAvatars, probeSklandPreviewDrift } from './lib/download-character-avatars'
import type { WikiAssets } from './lib/wiki-assets'
import { readUpstreamVersions, upstreamVersionsMatch, writeUpstreamVersions } from './lib/git-helpers'
import { buildWeaponNameMap } from './lib/weapon-name-map'
import { buildPendingSchedule } from './lib/banner-pending'
import { createCharacterAvatarResolver } from '../src/lib/character-avatar-resolve'
import { existsSync, readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

function formatTsString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

/** Rarity values whose required stat slots are defined by the upstream table. */
export function shouldApplyForesightStats(rarity: number | null): boolean {
  return rarity !== null && [3, 4, 5, 6].includes(rarity)
}

/** Detect and optionally update preview weapons in weapons.ts */
export function updatePreviewWeapons(
  weaponsTsPath: string,
  { nameMap, ambiguousNames }: { nameMap: Map<string, string>; ambiguousNames: Set<string> },
  updateMode: boolean,
): { previewCount: number; updatable: { name: string; previewId: string; formalId: string }[]; skipped: string[]; updated: number } {
  if (!existsSync(weaponsTsPath)) return { previewCount: 0, updatable: [], skipped: [], updated: 0 }
  const content = readFileSync(weaponsTsPath, 'utf-8')
  // Match preview weapons: { id: 'preview:XXX', ... source: 'preview' }
  // Match one-line preview weapons without assuming the object has no nested fields.
  const previewRe = /^\s*\{[^\n]*?id:\s*'(preview:[^']+)'[^\n]*?name:\s*'([^']+)'[^\n]*?source:\s*'preview'[^\n]*?\},?\s*$/gm
  const updatable: { name: string; previewId: string; formalId: string }[] = []
  const skipped: string[] = []
  // Migration guards: never replace into a formal id that already exists in
  // the file (would create duplicate weapon ids) and never migrate two
  // preview entries into the same formal id in one run.
  const existingFormalIds = new Set<string>()
  const formalIdRe = new RegExp(String.raw`\bid:\s*'(wpn_[^']+)'`, 'g')
  for (const m of content.matchAll(formalIdRe)) existingFormalIds.add(m[1])
  const plannedFormalIds = new Set<string>()
  let previewCount = 0
  let m: RegExpExecArray | null
  while ((m = previewRe.exec(content)) !== null) {
    previewCount++
    const previewId = m[1]
    const name = m[2]
    const formalId = nameMap.get(name)
    if (!formalId) {
      if (ambiguousNames.has(name)) skipped.push(`${previewId}: name "${name}" matches multiple upstream weapons — resolve manually`)
      continue
    }
    if (existingFormalIds.has(formalId)) {
      skipped.push(`${previewId}: formal id ${formalId} already exists in weapons.ts — resolve manually`)
      continue
    }
    if (plannedFormalIds.has(formalId)) {
      skipped.push(`${previewId}: formal id ${formalId} already targeted by another preview entry — resolve manually`)
      continue
    }
    plannedFormalIds.add(formalId)
    updatable.push({ name, previewId, formalId })
  }
  if (updateMode && updatable.length > 0) {
    let updatedContent = content
    for (const { previewId, formalId } of updatable) {
      // Replace id: 'preview:XXX' with id: 'wpn_xxx'
      updatedContent = updatedContent.replace(
        new RegExp(`id:\\s*'${previewId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`, 'g'),
        () => `id: ${formatTsString(formalId)}`,
      )
    }
    // Remove source: 'preview' from updated weapons
    for (const { formalId } of updatable) {
      // Match the line containing id: 'wpn_xxx' and remove source: 'preview'
      const escapedFormalId = formalId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const lineRe = new RegExp(`(^[^\\n]*id:\\s*'${escapedFormalId}'[^\\n]*?)source:\\s*'preview',?\\s*`, 'gm')
      updatedContent = updatedContent.replace(lineRe, '$1')
    }
    writeFileSync(weaponsTsPath, updatedContent, 'utf-8')
    return { previewCount, updatable, skipped, updated: updatable.length }
  }
  return { previewCount, updatable, skipped, updated: 0 }
}

export interface ForesightGateInspection {
  /** 能自动新增到 weapons.ts 的缺失条目。 */
  missing: string[]
  /** 需人工确认的 ambiguous / 字段不完整条目。 */
  manual: string[]
  /** 上游前瞻数据自检问题。 */
  issues: string[]
}

/**
 * 版本没变时也要发现“前瞻表已有、武器表缺失”的情况，否则闸门会直接报
 * Up to date；同时把无法自动修复的条目单独列出，避免静默吞掉。
 */
export function inspectForesightGate(akedataPath: string): ForesightGateInspection {
  requireGemTable(akedataPath)
  const { tagToGem } = buildGemTableLookup(akedataPath)
  const report = getForesightGateReport(generateForesightData(akedataPath), tagToGem)
  const label = (weapon: (typeof report.insertable)[number]) =>
    `${weapon.id} (${weapon.names?.['zh-CN'] ?? ''})`
  return {
    missing: report.insertable.map(label),
    manual: [
      ...report.ambiguous.map((weapon) => `${label(weapon)} — 匹配到多个前瞻条目`),
      ...report.rejected.map((weapon) => `${label(weapon)} — 上游字段不足或词条结构异常`),
    ],
    issues: report.issues,
  }
}

function logForesightGateAttention(gate: ForesightGateInspection): void {
  if (gate.manual.length === 0 && gate.issues.length === 0) return
  console.log('\n  Foresight data needs manual attention (not auto-fixable):')
  for (const entry of gate.manual) console.log(`    ${entry}`)
  for (const issue of gate.issues) console.log(`    ${issue}`)
}

function requireGemTable(akedataPath: string): void {
  const gemTablePath = join(akedataPath, 'TableCfg', 'GemTable.json')
  if (!existsSync(gemTablePath)) {
    throw new Error(`GemTable.json not found at ${gemTablePath} — 无法解析武器词条`)
  }
}

function parseArgs() {
  const a = process.argv.slice(2)
  return {
    mode: (a.includes('--update') ? 'update' : 'check') as 'check' | 'update',
    local: a.includes('--local'),
    iconsOnly: a.includes('--icons-only'),
    /**
     * Update runs only: skip the up-to-date short-circuit. CI establishes "changed"
     * in the check job, so re-evaluating the gates here made the sync job answer
     * "Up to date" and open no PR right after the check reported a change.
     */
    force: a.includes('--force'),
    sklandProbe: a.includes('--skland-probe'),
    paths: Object.fromEntries(['akedata','imagedb'].map((k) => {
      const idx = a.indexOf('--' + k); return [k, idx >= 0 ? a[idx+1] ?? '' : '']
    })),
  }
}

async function main() {
  const { mode, local, iconsOnly, force: forceFlag, sklandProbe, paths: cliPaths } = parseArgs()
  // `--force` is an update-mode concept: in check mode the SHA gate *is* the answer.
  const force = forceFlag && mode === 'update'
  console.log(`\n[sync] mode=${mode} local=${local} iconsOnly=${iconsOnly} force=${force} sklandProbe=${sklandProbe}`)
  // Remote runs gate on a cheap probe (manifest + maps, ~60KB) before any
  // TableCfg download (~46MB). In check mode a changed version exits here, so
  // CI never downloads tables it will not use.
  let source: UpstreamSource
  if (usesLocalCheckout(cliPaths, local)) {
    source = await resolveUpstreamSource(cliPaths, { local, mode })
  } else {
    const probe = await probeRemoteUpstream(cliPaths)
    const remote = {
      version: probe.version.id,
      publishedAt: probe.version.publishedAt,
      mapsHash: probe.mapsHash,
    }
    if (!iconsOnly && !force) {
      const versions = readUpstreamVersions()
      if (!upstreamVersionsMatch(versions, remote)) {
        console.log(`\n  Upstream data changed: ${versions.akedataVersion ?? '<none>'} → ${remote.version} — sync needed`)
        if (mode === 'check') {
          console.log('  Version gate decided changed — TableCfg download skipped.')
          process.exit(2)
        }
      }
    }
    await materializeRemoteTables(probe, { mode })
    source = { paths: { akedata: probe.versionRoot, imagedb: probe.imageDbDir }, remote }
  }
  const paths = source.paths
  // 显式 checkout（--akedata / 配置路径）没有 manifest 版本，和 --local 一样
  // 必须跳过版本闸门，否则会误判 Up to date 并在重新生成前退出。
  const localSource = isLocalSource(source, local)
  console.log(`  AKEData: ${paths.akedata}\n  AKEDatabase: ${paths.imagedb}`)
  const warnings = validatePaths(paths)
  if (warnings.length > 0) {
    console.warn('\n  Warnings:')
    warnings.forEach(w => console.warn(`    ${w}`))
    if (!localSource) { console.error('  Exiting.\n'); process.exit(1) }
  }

  const projectRoot = resolve(join(import.meta.dirname ?? __dirname, '..'))

  // Version gate (skip for local mode, icons-only, or a forced update)
  if (!localSource && !iconsOnly && !force) {
    const versions = readUpstreamVersions()
    const versionChanged = source.remote
      ? !upstreamVersionsMatch(versions, { version: source.remote.version, mapsHash: source.remote.mapsHash })
      : false
    if (!versionChanged) {
      // A matching data version is not sufficient: project data can still be
      // stale or manually corrupted. Validate both data and generated images
      // before taking the fast path.
      const dataValidation = partitionValidationIssues(validateAllData(paths.akedata, projectRoot))
      const dataIssues = dataValidation.blocking
      const iconIssues = reconcileWeaponsIconIds(
        join(projectRoot, 'src', 'data', 'weapons.ts'),
        paths.akedata,
        true,
      ).issues
      const missingImages = validateImages(projectRoot)
      const mappingIssues = await validateCharacterAvatarMappings(projectRoot)
      const foresightGate = inspectForesightGate(paths.akedata)
      const missingForesight = foresightGate.missing
      // Skland is not part of the data-version gate, so a new preview character
      // (or a replaced avatar) is only visible through a live catalog probe. The
      // probe is best-effort: a failure means "unknown", never "changed".
      const drift = sklandProbe
        ? await probeSklandPreviewDrift(join(projectRoot, 'public'))
        : null
      if (drift?.probeError) {
        console.warn(`\n  Skland probe skipped (treated as no change): ${drift.probeError}`)
      }
      const driftCount = (drift?.unscraped.length ?? 0) + (drift?.changedAvatars.length ?? 0)
      if (dataValidation.advisory.length > 0) {
        // 上游自己缺数据 (如新武器尚无获取途径) 不判定为"需要重新同步", 但仍然要看得见。
        console.warn(`\n  Advisory (${dataValidation.advisory.length}, 上游自身缺数据, 不计入变更):`)
        for (const issue of dataValidation.advisory) {
          console.warn(`    [${issue.category}] ${issue.id}.${issue.field}: expected "${issue.expected}", got "${issue.actual}"`)
        }
      }
      const hasSyncableChanges =
        dataIssues.length > 0 ||
        iconIssues.length > 0 ||
        mappingIssues.length > 0 ||
        missingImages.length > 0 ||
        missingForesight.length > 0 ||
        driftCount > 0
      if (!hasSyncableChanges) {
        if (foresightGate.manual.length > 0 || foresightGate.issues.length > 0) {
          logForesightGateAttention(foresightGate)
          console.log('\n  No auto-fixable changes; foresight data needs manual review.\n')
        } else {
          console.log('\n  Up to date.\n')
        }
        process.exit(0)
      }
      if (dataIssues.length > 0) {
        console.log(`\n  SHA matches but ${dataIssues.length} data inconsistency found — re-sync needed:`)
        for (const issue of dataIssues) {
          console.log(`    [${issue.category}] ${issue.id}.${issue.field}: expected "${issue.expected}", got "${issue.actual}"`)
        }
      }
      if (iconIssues.length > 0) {
        console.log(`\n  SHA matches but ${iconIssues.length} weapon icon inconsistency found — re-sync needed:`)
        for (const issue of iconIssues) {
          console.log(`    [icon] ${issue.weaponId}: expected "${issue.expected}", got "${issue.actual || '<none>'}"`)
        }
      }
      if (missingImages.length > 0) {
        console.log(`\n  SHA matches but ${missingImages.length} image(s) missing — re-sync needed:`)
        for (const img of missingImages) console.log(`    ${img}`)
      }
      if (mappingIssues.length > 0) {
        console.log(`\n  SHA matches but ${mappingIssues.length} character(s) lack an avatar mapping — re-sync needed:`)
        for (const issue of mappingIssues) {
          console.log(`    [${issue.source}] ${issue.name}`)
        }
      }
      if (missingForesight.length > 0) {
        console.log(`\n  SHA matches but ${missingForesight.length} foresight weapon(s) are missing from weapons.ts — re-sync needed:`)
        for (const entry of missingForesight) console.log(`    ${entry}`)
      }
      logForesightGateAttention(foresightGate)
      if (drift && drift.unscraped.length > 0) {
        console.log(`\n  SHA matches but Skland lists ${drift.unscraped.length} un-scraped preview character(s) — re-sync needed:`)
        for (const entry of drift.unscraped) {
          console.log(`    [new] ${entry.name} → ${entry.assetId}`)
        }
      }
      if (drift && drift.changedAvatars.length > 0) {
        console.log(`\n  SHA matches but ${drift.changedAvatars.length} preview avatar(s) changed on Skland — re-sync needed:`)
        for (const entry of drift.changedAvatars) {
          console.log(`    [changed] ${entry.name} → ${entry.assetId}`)
        }
      }
      if (mode === 'check') process.exit(2)
      // update mode: fall through to full reconciliation
    }
    if (mode === 'check') process.exit(2)
  }

  const generatedRoot = join(projectRoot, 'src', 'generated', 'i18n')
  mkdirSync(generatedRoot, { recursive: true })

  // Weapons (AKEData as source)
  // Foresight weapons: 未上线武器 (不在 WeaponBasicTable 里, 许愿单交叉验证)。
  // 与已上线武器同一套流程 —— 客户端前瞻表已给出正式 id + 多语言名, 所以这里直接把前瞻条目
  // 迁进 src/data/weapons.ts (**保留 source: 'preview'** 的前瞻状态), 后面的 Weapons 步骤
  // (compareWeapons / updateWeaponsFile / generateWeaponI18n) 会把它们当普通武器处理;
  // 实装那天由 updatePreviewWeapons + updateWeaponsFile 接管其余字段。
  console.log('\n-- Foresight weapons --')
  const foresight = generateForesightData(paths.akedata)
  requireGemTable(paths.akedata)
  const { tagToGem } = buildGemTableLookup(paths.akedata)
  for (const line of describeForesightData(foresight, tagToGem)) console.log('  ' + line)
  // 已在前台的前瞻条目 -> 迁到正式 id / 维护 source; 尚未入库且字段完整 -> 新增条目。
  // 任何字段与上游对不上就只报告不迁移 (migrate-foresight-weapons.ts)。
  const foresightTargets = foresight.weapons
    .flatMap((weapon) => {
      if (weapon.match === 'ambiguous') return []
      const createIfMissing = weapon.match === 'none'
      if (createIfMissing && !canInsertForesightWeapon(weapon)) {
        console.warn(`  待新增但上游字段不足: ${weapon.id}`)
        return []
      }
      const resolution = resolveForesightWeaponStats(
        weapon.skillIds,
        weapon.gemTagIds,
        tagToGem,
        { rarity: weapon.rarity },
      )
      // 已有条目即使上游字段有结构问题，也保留解析结果（缺失槽已由解析器写成
      // sentinel），避免旧的 null 继续充当“任意属性”通配符。只有自动新增才必须
      // 要求完整无 issue；rarity 都缺失时没有必需的槽位可判定，不能拿含 null 的
      // 结果去覆盖现有条目。
      const stats = shouldApplyForesightStats(weapon.rarity) ? resolution.stats : undefined
      if (resolution.issues.length > 0) {
        for (const issue of resolution.issues) console.warn(`  ${weapon.id}: ${issue}`)
        if (createIfMissing) return []
      } else if (createIfMissing && resolution.unsupportedTags.length > 0) {
        console.log(`  未适配词条按未知处理: ${weapon.id} (${resolution.unsupportedTags.join(', ')})`)
      }
      return [{
        formalId: weapon.id,
        // 迁移过之后条目 id 就是正式 id; 迁移模块把这种情况当"已迁移"处理 (只补 source)
        previewId: weapon.matchedEntryIds[0] ?? weapon.id,
        name: weapon.names?.['zh-CN'] ?? '',
        rarity: weapon.rarity,
        weaponTypeId: weapon.weaponTypeId,
        gemTagIds: weapon.gemTagIds,
        iconId: weapon.iconId,
        createIfMissing,
        stats,
      }]
    })
  const foresightMigration = migrateForesightWeapons(
    join(projectRoot, 'src', 'data', 'weapons.ts'),
    foresightTargets,
    // 上游 WeaponBasicTable 已收录 = 已实装: 把这些条目上的前瞻状态摘掉
    readReleasedWeaponIds(paths.akedata),
    mode === 'update',
  )
  for (const entry of foresightMigration.migrated) {
    console.log(`  迁移到正式 id: ${entry.previewId} -> ${entry.formalId} (保留 source: 'preview')`)
  }
  if (foresightMigration.inserted.length > 0) {
    console.log(`  新增前瞻条目: ${foresightMigration.inserted.join(', ')}`)
  }
  if (foresightMigration.statUpdated.length > 0) {
    console.log(`  更新前瞻词条: ${foresightMigration.statUpdated.join(', ')}`)
  }
  if (foresightMigration.demoted.length > 0) {
    console.log(`  已实装, 摘掉前瞻状态: ${foresightMigration.demoted.join(', ')}`)
  }
  if (foresightMigration.already.length > 0) console.log(`  已是正式 id: ${foresightMigration.already.join(', ')}`)
  if (foresightMigration.repaired.length > 0) console.log(`  补上前瞻状态 source: 'preview': ${foresightMigration.repaired.join(', ')}`)
  for (const reason of foresightMigration.skipped) console.warn(`  SKIPPED ${reason}`)
  if (
    mode === 'check'
    && (
      foresightMigration.inserted.length > 0
      || foresightMigration.migrated.length > 0
      || foresightMigration.repaired.length > 0
      || foresightMigration.statUpdated.length > 0
      || foresightMigration.demoted.length > 0
    )
  ) {
    console.log('  Foresight weapons need sync:update.')
    process.exit(2)
  }

  console.log('\n-- Weapons --')
  const charWpnRecPath = join(paths.akedata, 'TableCfg', 'CharWpnRecommendTable.json')
  const charWpnRec = existsSync(charWpnRecPath)
    ? JSON.parse(readFileSync(charWpnRecPath, 'utf-8')) as Record<string, unknown>
    : {}
  const wpnResult = compareWeapons(paths.akedata, join(projectRoot, 'src', 'data', 'weapons.ts'), charWpnRec)
  console.log(`  Total: ${wpnResult.entries.length} | New >=3star: ${wpnResult.entries.filter(w=>w.isNew&&w.rarity>=3).length}`)
  for (const w of wpnResult.entries) {
    if (w.isNew && w.rarity >= 3) console.log(`  NEW  ${w.weaponId}: ${w.title} (${w.rarity}star, ${w.typeName})`)
  }

  // iconId consistency check (both check and update modes run this; check mode just reports)
  const weaponsTsPath = join(projectRoot, 'src', 'data', 'weapons.ts')
  const iconIdReconcile = reconcileWeaponsIconIds(weaponsTsPath, paths.akedata, true)
  if (iconIdReconcile.issues.length > 0) {
    console.log(`  iconId issues: ${iconIdReconcile.issues.length} (added=${iconIdReconcile.issues.filter(i=>i.type==='missing').length}, mismatch=${iconIdReconcile.issues.filter(i=>i.type==='mismatch').length})`)
    for (const issue of iconIdReconcile.issues) {
      const tag = issue.type === 'missing' ? 'MISSING' : 'MISMATCH'
      const actual = issue.actual || '<none>'
      console.log(`    [${tag}] ${issue.weaponId}: expected "${issue.expected}", got "${actual}"`)
    }
    if (mode === 'check') {
      console.error('  iconId reconciliation required. Run sync:update to fix.')
      process.exit(2)
    }
  } else if (iconIdReconcile.unchanged > 0) {
    console.log(`  iconId: ${iconIdReconcile.unchanged} verified, ${iconIdReconcile.skipped} skipped (no upstream entry)`)
  }
  // Preview weapon detection and update
  const weaponNameMap = buildWeaponNameMap(paths.akedata)
  const previewResult = updatePreviewWeapons(weaponsTsPath, weaponNameMap, mode === 'update')
  if (previewResult.previewCount > 0) {
    console.log(`\n  Preview weapons: ${previewResult.previewCount} total, ${previewResult.updatable.length} updatable`)
    for (const p of previewResult.updatable) {
      console.log(`    ${p.previewId} -> ${p.formalId} (${p.name})`)
    }
    if (previewResult.updated > 0) {
      console.log(`  Updated: ${previewResult.updated} preview weapons -> 正式 IDs`)
    }
  }
  if (previewResult.skipped.length > 0) {
    console.warn(`\n  Preview weapons SKIPPED (manual resolution required): ${previewResult.skipped.length}`)
    for (const reason of previewResult.skipped) console.warn(`    ${reason}`)
  }
  if (mode === 'update') {
    const weaponSync = updateWeaponsFile(weaponsTsPath, paths.akedata)
    console.log(
      `  Reconciled weapons: ${weaponSync.added} added, ${weaponSync.updated} updated, ${weaponSync.unchanged} unchanged`,
    )
    if (weaponSync.excluded.length > 0) {
      // 剧情/预留变体: 上游条目存在但没有任何获取途径, 站点不收录 (见 updateWeaponsFile)
      console.log(`  跳过（上游无获取途径, 不收录）: ${weaponSync.excluded.join(', ')}`)
    }
    const iconIdFix = reconcileWeaponsIconIds(weaponsTsPath, paths.akedata, false)
    if (iconIdFix.added > 0 || iconIdFix.updated > 0) {
      console.log(`  iconId reconciled: ${iconIdFix.added} added, ${iconIdFix.updated} updated, ${iconIdFix.unchanged} unchanged`)
    }
    const wI18n = generateWeaponI18n(paths.akedata, generatedRoot, foresight.weapons.map((weapon) => ({
      id: weapon.id,
      rarity: weapon.rarity,
      names: weapon.names ?? {},
    })))
    console.log(`  i18n: ${wI18n.written.length} files, ${wI18n.count} wpns, ${wI18n.missing} missing`)
    const ws = generateWeaponStatsI18n(paths.akedata, generatedRoot)
    console.log(`  weaponStats: ${ws.written.length} files, ${ws.count} entries, ${ws.missing} missing`)
  }

  // Equips (AKEData as source)
  console.log('\n-- Equips (>=5star) --')
  const equipResult = compareEquips(paths.akedata, join(projectRoot, 'src', 'data', 'equips.ts'))
  console.log(`  Total: ${equipResult.entries.length} | New: ${equipResult.newCount}`)
  for (const e of equipResult.entries) {
    if (e.isNew) console.log(`  NEW  ${e.equipId}: ${e.name} (${e.rarity}star, ${e.slot})`)
  }
  if (mode === 'update') {
    const newEquipIds = equipResult.entries.filter(e => e.isNew).map(e => e.equipId)
    const equipsTsPath = join(projectRoot, 'src', 'data', 'equips.ts')
    const updated = updateEquipsFile(equipsTsPath, newEquipIds, paths.akedata, true)
    console.log(`  Reconciled: ${updated} equips synced`)
    const eI18n = generateEquipI18n(paths.akedata, generatedRoot)
    console.log(`  i18n: ${eI18n.written.length} files, ${eI18n.count} entries, ${eI18n.missing} missing`)
  }

  // Dungeons (Energy Alluvium) - generates dungeons + regions + stats i18n
  console.log('\n-- Dungeons (Energy Alluvium) --')
  const dungeonResult = compareDungeons(paths.akedata, join(projectRoot, 'src', 'data', 'dungeons.ts'))
  console.log(`  Total: ${dungeonResult.entries.length} | New: ${dungeonResult.newCount}`)
  for (const d of dungeonResult.entries) {
    if (d.isNew) console.log(`  NEW  ${d.dungeonId}`)
  }
  if (mode === 'update') {
    // Update dungeons.ts with new dungeons
    const newDungeonIds = dungeonResult.entries.filter(d => d.isNew).map(d => d.dungeonId)
    if (newDungeonIds.length > 0) {
      const dungeonsTsPath = join(projectRoot, 'src', 'data', 'dungeons.ts')
      const updated = updateDungeonsFile(dungeonsTsPath, newDungeonIds, paths.akedata)
      console.log(`  Updated: ${updated} dungeons added to dungeons.ts`)
    }
    const r = generateDungeonI18n(paths.akedata, generatedRoot)
    console.log(`  Dungeon i18n: ${r.dungeonWritten.length} files, ${r.dungeonCount} dungeons`)
    console.log(`  Region i18n: ${r.regionWritten.length} files, ${r.regionCount} regions`)
  }

  // Metadata: equip types, materials (with abbreviation->full mapping), suit names
  console.log('\n-- Metadata --')
  if (mode === 'update') {
    const m = generateMetadataI18n(paths.akedata, generatedRoot)
    console.log(`  i18n: ${m.files} files, ${m.terms} terms`)
  }

  // Wiki data: characters + consolidated wiki entity arrays
  console.log('\n-- Wiki data --')
  if (mode === 'update') {
    const dataOutputDir = join(projectRoot, 'src', 'generated', 'data')
    const ch = generateCharacterI18n(paths.akedata, paths.imagedb, generatedRoot, dataOutputDir)
    console.log(`  Characters: ${ch.written.length} files, ${ch.count} chars, ${ch.missing} missing`)
    if (ch.dataWritten) console.log(`  Data: ${ch.dataWritten}`)

    const wk = generateWikiData(paths.akedata, paths.imagedb, generatedRoot, dataOutputDir, ch.wikiData)
    for (const cat of wk.categories) {
      console.log(`  ${cat}: ${wk.counts[cat]} entities`)
    }
    if (wk.acquisitionWarnings.length > 0) {
      console.log(`  Acquisition warnings: ${wk.acquisitionWarnings.length}`)
      for (const warning of wk.acquisitionWarnings) console.log(`    ${warning}`)
    }
  }

  // Foresight weapons 已在上方 Weapons 步骤之前处理 (迁移正式 id + i18n), 此处不再重复。

  // Generate stat i18n — gemStats (weapons/dungeons) + equipStats (equipment)
  if (mode === 'update') {
    console.log('\n-- Stat i18n --')
    const r = generateStatI18n(paths.akedata, generatedRoot)
    console.log(`  gemStats: ${r.gemWritten.length} files, ${r.gemCount} gem terms`)
    console.log(`  equipStats: ${r.equipWritten.length} files, ${r.equipCount} equip terms`)
    if (r.equipUnmatched.length > 0) {
      console.log(`  Equip-specific attrs (using attrType key):`)
      for (const u of r.equipUnmatched) console.log(`    ${u}`)
    }
    console.log(`  Missing translations: ${r.missing}`)
  }

  // Full client I18nTextTable export (chunked) for the in-app lookup tool
  if (mode === 'update') {
    console.log('\n-- Game I18nTextTable export --')
    const gameI18nDir = join(projectRoot, 'public', 'game-i18n')
    const exported = exportGameI18nTables(paths.akedata, gameI18nDir)
    for (const locale of Object.keys(exported.manifest.locales)) {
      const meta = exported.manifest.locales[locale as keyof typeof exported.manifest.locales]
      const maxBytes = Math.max(...meta.chunks.map((chunk) => chunk.bytes))
      console.log(`  ${locale}: ${meta.entryCount} entries / ${meta.chunks.length} chunks (max ${maxBytes} bytes)`)
    }
    // 这个目录是 cmyyx/cep-assets 的工作区: 没拉取时导出照样成功, 但改动不会推到资源仓
    if (!existsSync(join(gameI18nDir, '.git'))) {
      console.warn('  public/game-i18n 缺 .git — 不是 cep-assets 克隆, 本次导出不会推送')
      console.warn('    修复: pnpm game-i18n:init')
    }
  }

  // Validate existing data against upstream
  console.log('\n-- Validation --')
  const { blocking: blockingIssues, advisory: advisoryIssues } = partitionValidationIssues(validateAllData(paths.akedata, projectRoot))
  if (advisoryIssues.length > 0) {
    console.warn(`  Advisory (${advisoryIssues.length}) — 上游自身缺数据, 不阻断同步:`)
    for (const issue of advisoryIssues) {
      console.warn(`    [${issue.category}] ${issue.id}.${issue.field}: expected "${issue.expected}", got "${issue.actual}"`)
    }
  }
  if (blockingIssues.length > 0) {
    console.error(`  Found ${blockingIssues.length} data inconsistency:`)
    for (const issue of blockingIssues) {
      console.error(`  [${issue.category}] ${issue.id}.${issue.field}: expected "${issue.expected}", got "${issue.actual}"`)
    }
    console.error('\n  Data reconciliation incomplete. Refusing to mark this sync as successful.')
    process.exit(mode === 'check' ? 2 : 1)
  } else {
    console.log(`  All data consistent with upstream`)
  }

  const finalIconIssues = reconcileWeaponsIconIds(weaponsTsPath, paths.akedata, true).issues
  if (finalIconIssues.length > 0) {
    console.error(`  Found ${finalIconIssues.length} unresolved weapon icon inconsistency:`)
    for (const issue of finalIconIssues) {
      console.error(`  [weapon-icon] ${issue.weaponId}: expected "${issue.expected}", got "${issue.actual || '<none>'}"`)
    }
    console.error('\n  Weapon icon reconciliation incomplete. Refusing to mark this sync as successful.')
    process.exit(mode === 'check' ? 2 : 1)
  }
  // Generate every image declared by the Wiki asset manifest before validation.
  // Skland character scrape is best-effort: if it fails (browser missing,
  // network error, Skland layout change), keep the existing character images
  // and flag the PR instead of blocking the data sync.
  let characterScrapeSkipped = false
  let characterScrapeReason = ''
  if (mode === 'update') {
    console.log('\n-- Image generation --')
    const assets = JSON.parse(
      readFileSync(join(projectRoot, 'src', 'generated', 'data', 'wiki', 'assets.json'), 'utf8')
    ) as WikiAssets
    const characterResult = await downloadCharacterAvatars(
      join(projectRoot, 'public'),
      undefined,
      { avatarIds: assets.characters, fullBodyIds: assets.characterFullBody }
    )
    if (characterResult.skipped) {
      characterScrapeSkipped = true
      characterScrapeReason = characterResult.skipReason ?? 'unknown reason'
      console.log(`  Characters: SKIPPED — ${characterScrapeReason}`)
    } else {
      console.log(
        `  Characters: ${characterResult.avatars} avatars, ${characterResult.fullBody} full-body`
      )
    }
    if (characterResult.missing.length > 0) {
      console.error(
        `\n  ERROR: ${characterResult.missing.length} character image(s) still missing after the run:`
      )
      for (const key of characterResult.missing) {
        console.error(`    ${key}`)
      }
      console.error('\n  The prebuild image gate (scripts/check-images.mjs) rejects these files, so')
      console.error('  this sync would open a PR that can never pass CI. Fix the Skland scrape first.')
      process.exit(1)
    }
    const iconResult = await convertWikiAssets(join(projectRoot, 'public'), assets)
    console.log(
      `  Icons: ${iconResult.converted.length} converted, ${iconResult.skipped.length} unchanged`
    )
    if (iconResult.missingSource.length > 0) {
      throw new Error(
        `Missing ${iconResult.missingSource.length} upstream Wiki image(s):\n${iconResult.missingSource.join('\n')}`
      )
    }
  }

  // Validate image existence — block on missing images to prevent broken PRs.
  // Character images are exempt when the scrape was skipped: existing files are
  // preserved and the PR is flagged, so stale-but-present beats broken-missing.
  console.log('\n-- Image validation --')
  const missingImages = validateImages(projectRoot, {
    skipCharacterImages: characterScrapeSkipped,
  })
  if (missingImages.length > 0) {
    console.error(`\n  ERROR: ${missingImages.length} missing image(s):`)
    for (const img of missingImages) {
      console.error(`    ${img}`)
    }
    console.error('\n  Images are required for build. Aborting to prevent broken deployment.')
    process.exit(1)
  } else {
    console.log(`  All images present`)
  }

  // Gacha pools: 客户端 UP 名单 + 实际时间档 (entry[0]) 直接写进 src/data/banner.ts。
  // 放在图片生成之后: pending 档期要求角色头像已落盘, 否则 bannerSchedule 会抛错。
  if (mode === 'update') {
    console.log('\n-- Gacha pools -> banner.ts --')
    const pools = loadGachaPoolData(paths.akedata)
    // 客户端角色 id -> 简中名: 必须在 Wiki data 步骤跑完之后读 (那是它被重新生成的时刻),
    // 否则拿到的可能是旧文件, 新角色的 UP 名单就匹配不上。
    let characterNameById: Record<string, string> = {}
    try {
      characterNameById = JSON.parse(readFileSync(join(generatedRoot, 'characters', 'zh-CN.json'), 'utf-8')) as Record<string, string>
    } catch {
      console.warn('  ⚠ 角色名映射缺失, 卡池按 UP 角色匹配会退化')
    }
    const bannerTsPath = join(projectRoot, 'src', 'data', 'banner.ts')
    const bannerUpdate = updateBannerFile(bannerTsPath, pools.pools, characterNameById, true)
    const changed = bannerUpdate.updated.reduce((sum, entry) => sum + entry.changes.length, 0)
    console.log(`  ${pools.pools.length} 个卡池, banner.ts ${bannerUpdate.updated.length} 个条目按上游更新 (${changed} 处)`)
    for (const issue of bannerUpdate.issues) console.warn(`  ⚠ ${issue}`)

    // 上游有、banner.ts 还没有的池: 补一份只有档期的 pending, 日历能看到; 卡面/文案等人补。
    const previewAvatarsPath = join(projectRoot, 'src', 'generated', 'data', 'wiki', 'preview-character-avatars.json')
    const avatarResolver = createCharacterAvatarResolver({
      characterNames: characterNameById,
      previewAvatars: existsSync(previewAvatarsPath)
        ? JSON.parse(readFileSync(previewAvatarsPath, 'utf-8')) as Record<string, string>
        : {},
    })
    const pendingResult = buildPendingSchedule({
      bannerContent: readFileSync(bannerTsPath, 'utf-8'),
      pools: pools.pools,
      nameByCharacterId: characterNameById,
      hasAvatar: (name) => {
        const assetId = avatarResolver.resolve(name)
        return Boolean(assetId && existsSync(join(projectRoot, 'public', 'images', 'characters', `${assetId}.avif`)))
      },
    })
    const pendingPath = join(projectRoot, 'src', 'generated', 'data', 'banner-pending.json')
    const serialized = JSON.stringify(pendingResult.pending, null, 2) + '\n'
    const pendingChanged = !existsSync(pendingPath) || readFileSync(pendingPath, 'utf-8') !== serialized
    if (pendingChanged) writeFileSync(pendingPath, serialized, 'utf-8')
    const pendingWindows = Object.values(pendingResult.pending).reduce((sum, entry) => sum + entry.windows.length, 0)
    console.log(`  pending 档期: ${Object.keys(pendingResult.pending).length} 个角色 / ${pendingWindows} 条窗口${pendingChanged ? ' (已更新)' : ' (无变化)'}`)
    for (const entry of pendingResult.skipped) console.warn(`  ⚠ ${entry}`)
  }

  // A banner name without an avatar mapping makes useBannerStore throw on import,
  // which fails CI in 4 unrelated test files. Unreleased characters only get a
  // mapping from the Skland scrape, so this is the gate that proves it ran.
  const finalMappingIssues = await validateCharacterAvatarMappings(projectRoot)
  if (finalMappingIssues.length > 0) {
    console.error(
      `\n  ERROR: ${finalMappingIssues.length} character(s) referenced by banner data have no avatar mapping:`
    )
    for (const issue of finalMappingIssues) {
      console.error(`    [${issue.source}] ${issue.name}`)
    }
    console.error('\n  Unreleased characters need a Skland preview entry in preview-character-avatars.json.')
    process.exit(mode === 'check' ? 2 : 1)
  }

  // Surface skip status to CI (consumed by the workflow to annotate the PR).
  if (!localSource && characterScrapeSkipped) {
    const githubOutput = process.env['GITHUB_OUTPUT']
    if (githubOutput) {
      appendFileSync(githubOutput, 'character_scrape_skipped=true\n')
      appendFileSync(
        githubOutput,
        `character_scrape_reason=${characterScrapeReason.replace(/\r?\n/g, ' ')}\n`
      )
    }
  }

  // Version snapshot — written to the working tree and committed via PR.
  // Local runs keep whatever snapshot the last remote sync produced.
  if (mode === 'update' && !localSource && source.remote) {
    console.log('\n-- Updating upstream versions --')
    writeUpstreamVersions(source.remote)
  }

  console.log('\n  Done\n')
}

const isCli = process.argv[1]
  ? import.meta.url === pathToFileURL(resolve(process.argv[1])).href
  : false

if (isCli) {
  main().catch(err => { console.error(err); process.exit(1) })
}
