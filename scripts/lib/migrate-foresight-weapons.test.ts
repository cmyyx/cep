import { describe, expect, it } from 'vitest'
import { migrateForesightWeaponsFile, type ForesightWeaponTarget } from './migrate-foresight-weapons'
import { UNSUPPORTED_WEAPON_STAT } from '../../src/types/matrix'

/** 精简自真实 `src/data/weapons.ts` 的前瞻块 (1.6 前瞻: 玉中身 / 悠久传承 / 唤月 / 聚合工业)。 */
const WEAPONS_TS = `import type { Weapon } from '@/types/matrix'

export const weapons: Weapon[] = [
  { id: 'preview:玉中身', name: '玉中身', rarity: 6, type: '双手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_icedam', specialAbility: 'gst_passive_keyword', chars: ['祀'], source: 'preview' },
  { id: 'preview:悠久传承', name: '悠久传承', rarity: 6, type: '双手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_icedam', specialAbility: 'gst_passive_keyword', chars: [], source: 'preview' },
  { id: 'preview:唤月', name: '唤月', rarity: 6, type: '单手剑', primaryStat: 'gat_passive_attr_will', elementalDamage: 'gat_passive_attr_atk', specialAbility: 'gst_passive_magabn', chars: ['明河'], source: 'preview' },
  { id: 'wpn_sword_0023', name: '点心时刻', rarity: 5, type: '单手剑', primaryStat: 'gat_passive_attr_str', elementalDamage: 'gat_passive_attr_heal', specialAbility: 'gst_passive_heal', chars: ['噗切娜'] },
]
`

const TARGETS: ForesightWeaponTarget[] = [
  { formalId: 'wpn_claym_0018', previewId: 'preview:玉中身', name: '玉中身', rarity: 6, weaponTypeId: '3', gemTagIds: ['attr_wisd', 'attr_icedam', 'keyword'], iconId: 'wpn_claym_0018' },
  { formalId: 'wpn_claym_0019', previewId: 'preview:悠久传承', name: '悠久传承', rarity: 6, weaponTypeId: '3', gemTagIds: ['attr_icedam', 'attr_wisd', 'keyword'], iconId: 'wpn_claym_0019' },
  { formalId: 'wpn_sword_0025', previewId: 'preview:唤月', name: '唤月', rarity: 6, weaponTypeId: '1', gemTagIds: ['attr_will', 'attr_atk', 'magabn'], iconId: 'wpn_sword_0025' },
]

describe('migrateForesightWeaponsFile', () => {
  it('replaces the preview id with the formal id and keeps source: preview', () => {
    const { content, migrated, skipped } = migrateForesightWeaponsFile(WEAPONS_TS, TARGETS)
    expect(migrated).toEqual([
      { previewId: 'preview:玉中身', formalId: 'wpn_claym_0018' },
      { previewId: 'preview:悠久传承', formalId: 'wpn_claym_0019' },
      { previewId: 'preview:唤月', formalId: 'wpn_sword_0025' },
    ])
    expect(skipped).toEqual([])
    // 正式 id + 前瞻状态 (徽标) 同时存在
    expect(content).toContain("id: 'wpn_claym_0018'")
    expect(content).toContain("id: 'wpn_sword_0025'")
    expect(content).toMatch(/id: 'wpn_claym_0018'[^\n]*source: 'preview'/)
    expect(content).not.toContain('preview:玉中身')
    // 已上线武器原样保留
    expect(content).toContain("id: 'wpn_sword_0023'")
  })

  it('is idempotent: a second run reports already-migrated entries', () => {
    const first = migrateForesightWeaponsFile(WEAPONS_TS, TARGETS)
    const second = migrateForesightWeaponsFile(first.content, TARGETS)
    expect(second.migrated).toEqual([])
    expect(second.already).toHaveLength(3)
    expect(second.content).toBe(first.content)
  })

  it('refuses to migrate when the hand-written entry disagrees with upstream', () => {
    // 名称对不上 (匹配错了) → 不迁移
    const wrongName = TARGETS.map((target) => (target.formalId === 'wpn_claym_0018' ? { ...target, name: '别的名字' } : target))
    const nameResult = migrateForesightWeaponsFile(WEAPONS_TS, wrongName)
    expect(nameResult.migrated.map((entry) => entry.formalId)).not.toContain('wpn_claym_0018')
    expect(nameResult.skipped.some((reason) => reason.includes('name'))).toBe(true)

    // 宝石标签对不上 → 不迁移
    const wrongTags = TARGETS.map((target) => (target.formalId === 'wpn_sword_0025' ? { ...target, gemTagIds: ['attr_str', 'attr_atk', 'magabn'] } : target))
    const tagResult = migrateForesightWeaponsFile(WEAPONS_TS, wrongTags)
    expect(tagResult.migrated.map((entry) => entry.formalId)).not.toContain('wpn_sword_0025')
    expect(tagResult.skipped.some((reason) => reason.includes('gemTagIds'))).toBe(true)
  })

  it('never migrates into an id that already exists, and never collides two previews', () => {
    const existing = migrateForesightWeaponsFile(WEAPONS_TS, [TARGETS[0], { ...TARGETS[1], formalId: 'wpn_claym_0018' }])
    expect(existing.migrated).toEqual([{ previewId: 'preview:玉中身', formalId: 'wpn_claym_0018' }])
    expect(existing.skipped.some((reason) => reason.includes('已被占用'))).toBe(true)
    expect(existing.content.match(/id: 'wpn_claym_0018'/g)).toHaveLength(1)
  })

  it('reports targets that are neither a preview entry nor a formal entry', () => {
    const missing = migrateForesightWeaponsFile(WEAPONS_TS, [{ ...TARGETS[0], formalId: 'wpn_claym_0099', previewId: 'preview:不存在' }])
    expect(missing.migrated).toEqual([])
    expect(missing.skipped.some((reason) => reason.includes('找不到'))).toBe(true)
  })

  it('adds the foresight state when a preview entry lacks source', () => {
    const withoutSource = WEAPONS_TS.replace(", source: 'preview' }", ' }')
    const { content, repaired } = migrateForesightWeaponsFile(withoutSource, [TARGETS[0]])
    expect(repaired).toEqual(['wpn_claym_0018'])
    expect(content).toMatch(/id: 'wpn_claym_0018'[^\n]*source: 'preview'[^\n]*\},$/m)
  })

  it('adds the foresight state on an entry that already uses the formal id', () => {
    const formal = WEAPONS_TS.replace("id: 'preview:玉中身', name: '玉中身'", "id: 'wpn_claym_0018', name: '玉中身'").replace(", chars: ['祀'], source: 'preview' }", ", chars: ['祀'] }")
    const { content, migrated, already, repaired } = migrateForesightWeaponsFile(formal, [TARGETS[0]])
    expect(migrated).toEqual([])
    expect(already).toHaveLength(1)
    expect(repaired).toEqual(['wpn_claym_0018'])
    expect(content).toMatch(/id: 'wpn_claym_0018'[^\n]*source: 'preview'[^\n]*\},$/m)
  })

  it('matches the id field only, never a substring in another field', () => {
    // 别的条目把 `previewId: 'preview:玉中身'` 写在前面: 子串匹配会改错行
    const decoy = `export const weapons: Weapon[] = [
  { id: 'wpn_other', previewId: 'preview:玉中身', name: '别的武器', rarity: 6, type: '双手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_icedam', specialAbility: 'gst_passive_keyword', source: 'preview' },
  { id: 'wpn_claym_0019', name: '悠久传承', rarity: 6, type: '双手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_icedam', specialAbility: 'gst_passive_keyword', source: 'preview' },
]
`
    const result = migrateForesightWeaponsFile(decoy, [TARGETS[0]])
    expect(result.migrated).toEqual([])
    expect(result.skipped.some((reason) => reason.includes('找不到'))).toBe(true)
    // 诱饵行一个字符都没动
    expect(result.content).toContain("id: 'wpn_other', previewId: 'preview:玉中身'")
    expect(result.content).toContain("id: 'wpn_claym_0019', name: '悠久传承'")
  })
})

describe('new foresight weapons', () => {
  const FILE_WITH_SECTIONS = `import type { Weapon } from '@/types/matrix'

export const weapons: Weapon[] = [
  // ===== 六星 =====
  // --- 前瞻（未上线）：保留 source: 'preview' 表示未上线 ---
  { id: 'wpn_claym_0018', name: '玉中身', rarity: 6, type: '双手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_icedam', specialAbility: 'gst_passive_keyword', chars: [], source: 'preview' },

  // ===== 五星 =====
]
`

  const NEW_TARGET: ForesightWeaponTarget = {
    formalId: 'wpn_sword_0028',
    previewId: 'wpn_sword_0028',
    name: '烛光',
    rarity: 6,
    weaponTypeId: '1',
    gemTagIds: ['attr_wisd', 'attr_firedam', 'consume'],
    iconId: 'wpn_sword_0028',
    createIfMissing: true,
    stats: {
      primaryStat: 'gat_passive_attr_wisd',
      elementalDamage: 'gat_passive_attr_firedam',
      specialAbility: UNSUPPORTED_WEAPON_STAT,
    },
  }

  it('inserts a missing weapon with preview state and an unsupported attribute', () => {
    const result = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [NEW_TARGET])
    expect(result.inserted).toEqual(['wpn_sword_0028'])
    expect(result.skipped).toEqual([])
    expect(result.content).toContain("id: 'wpn_sword_0028'")
    expect(result.content).toContain(`specialAbility: '${UNSUPPORTED_WEAPON_STAT}'`)
    expect(result.content).toContain("acquisitionSources: [], chars: [], source: 'preview'")
    // 新条目在六星区段、原有条目之前，并保留区段注释
    expect(result.content.indexOf("id: 'wpn_sword_0028'")).toBeLessThan(result.content.indexOf("id: 'wpn_claym_0018'"))
    expect(result.content).toContain('// --- 前瞻（未上线）：保留 source')
  })

  it('is idempotent when the inserted id already exists', () => {
    const first = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [NEW_TARGET])
    const second = migrateForesightWeaponsFile(first.content, [NEW_TARGET])
    expect(second.inserted).toEqual([])
    expect(second.already).toEqual(['wpn_sword_0028 (烛光)'])
    expect(second.content).toBe(first.content)
    expect(second.content.match(/id: 'wpn_sword_0028'/g)).toHaveLength(1)
  })

  it('skips creation when required fields are missing', () => {
    const missingStats = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [{
      ...NEW_TARGET,
      stats: undefined,
    }])
    expect(missingStats.inserted).toEqual([])
    expect(missingStats.skipped.some((reason) => reason.includes('词条尚未解析'))).toBe(true)

    const missingName = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [{
      ...NEW_TARGET,
      formalId: 'wpn_sword_0029',
      previewId: 'wpn_sword_0029',
      name: '',
    }])
    expect(missingName.inserted).toEqual([])
    expect(missingName.skipped.some((reason) => reason.includes('缺名字'))).toBe(true)
  })

  it('skips creation for a rarity outside the supported sections or an unknown weapon type', () => {
    const badRarity = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [{
      ...NEW_TARGET,
      formalId: 'wpn_sword_0099',
      previewId: 'wpn_sword_0099',
      rarity: 7,
    }])
    expect(badRarity.inserted).toEqual([])
    expect(badRarity.skipped.some((reason) => reason.includes('3-6★'))).toBe(true)

    const badType = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [{
      ...NEW_TARGET,
      formalId: 'wpn_sword_0098',
      previewId: 'wpn_sword_0098',
      weaponTypeId: '99',
    }])
    expect(badType.inserted).toEqual([])
    expect(badType.skipped.some((reason) => reason.includes('未适配的武器类型'))).toBe(true)
  })

  it('sanitizes newlines in a generated weapon name', () => {
    const result = migrateForesightWeaponsFile(FILE_WITH_SECTIONS, [{
      ...NEW_TARGET,
      name: '烛光\n二型',
    }])
    expect(result.inserted).toEqual(['wpn_sword_0028'])
    expect(result.content).toContain("name: '烛光 二型'")
    expect(result.content.split('\n').find((line) => line.includes("id: 'wpn_sword_0028'"))).toBeDefined()
  })

  it('can append to an empty weapons array when no rarity marker exists', () => {
    const emptyArray = [
      "import type { Weapon } from '@/types/matrix'",
      'export const weapons: Weapon[] = []',
      '',
    ].join('\n')
    const result = migrateForesightWeaponsFile(emptyArray, [NEW_TARGET])
    expect(result.inserted).toEqual(['wpn_sword_0028'])
    expect(result.content).toContain("export const weapons: Weapon[] = [\n  { id: 'wpn_sword_0028'")
    expect(result.content).toContain('\n]\n')
  })

  it('ignores brackets inside an existing weapon name when appending without sections', () => {
    const file = [
      "import type { Weapon } from '@/types/matrix'",
      'export const weapons: Weapon[] = [',
      "  { id: 'wpn_existing', name: 'right]bracket', rarity: 6, type: '单手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_atk', specialAbility: 'gst_passive_magic', chars: [] },",
      ']',
      '',
    ].join('\n')
    const result = migrateForesightWeaponsFile(file, [NEW_TARGET])
    expect(result.inserted).toEqual(['wpn_sword_0028'])
    expect(result.content).toContain("name: 'right]bracket'")
    expect(result.content).toContain("id: 'wpn_sword_0028'")
    expect(result.content.trimEnd().endsWith(']')).toBe(true)
  })

  it('adds the separator before a trailing comment when appending without sections', () => {
    const file = [
      "import type { Weapon } from '@/types/matrix'",
      'export const weapons: Weapon[] = [',
      "  { id: 'wpn_existing', name: '旧武器', rarity: 6, type: '单手剑', primaryStat: 'batch', elementalDamage: 'batch', specialAbility: 'batch', chars: [] } // no comma",
      ']',
      '',
    ].join('\n')
    const result = migrateForesightWeaponsFile(file, [NEW_TARGET])
    expect(result.inserted).toEqual(['wpn_sword_0028'])
    expect(result.content).toContain("chars: [] }, // no comma")
    expect(result.content).toContain("id: 'wpn_sword_0028'")
    expect(result.content).not.toContain(',// no comma')
  })

  it('repairs a missing separator before an empty rarity section', () => {
    const file = [
      "import type { Weapon } from '@/types/matrix'",
      'export const weapons: Weapon[] = [',
      '  // ===== 六星 =====',
      "  { id: 'wpn_claym_0018', name: '玉中身', rarity: 6, type: '双手剑', primaryStat: 'batch', elementalDamage: 'batch', specialAbility: 'batch', chars: [] }",
      '  // ===== 五星 =====',
      ']',
      '',
    ].join('\n')
    const target = { ...NEW_TARGET, rarity: 5, formalId: 'wpn_test_0001', previewId: 'wpn_test_0001' }
    const result = migrateForesightWeaponsFile(file, [target])
    expect(result.inserted).toEqual(['wpn_test_0001'])
    expect(result.content).toContain("chars: [] },\n  // ===== 五星 =====")
    expect(result.content).toContain("id: 'wpn_test_0001'")
    expect(result.content).not.toContain(',,')
  })

  it('upgrades an existing preview entry when upstream now resolves a stat', () => {
    const before = FILE_WITH_SECTIONS.replace(
      "specialAbility: 'gst_passive_keyword'",
      `specialAbility: '${UNSUPPORTED_WEAPON_STAT}'`,
    )
    const target: ForesightWeaponTarget = {
      formalId: 'wpn_claym_0018',
      previewId: 'wpn_claym_0018',
      name: '玉中身',
      rarity: 6,
      weaponTypeId: '3',
      gemTagIds: ['attr_wisd', 'attr_icedam', 'keyword'],
      iconId: 'wpn_claym_0018',
      stats: {
        primaryStat: 'gat_passive_attr_wisd',
        elementalDamage: 'gat_passive_attr_icedam',
        specialAbility: 'gst_passive_keyword',
      },
    }
    const result = migrateForesightWeaponsFile(before, [target])
    expect(result.statUpdated).toEqual(['wpn_claym_0018'])
    expect(result.content).toContain("specialAbility: 'gst_passive_keyword'")
    expect(result.content).not.toContain(`specialAbility: '${UNSUPPORTED_WEAPON_STAT}'`)
  })

  it('applies resolved stats while migrating a temporary preview id', () => {
    const before = WEAPONS_TS.replace(
      "specialAbility: 'gst_passive_keyword'",
      `specialAbility: '${UNSUPPORTED_WEAPON_STAT}'`,
    )
    const target: ForesightWeaponTarget = {
      formalId: 'wpn_claym_0018',
      previewId: 'preview:玉中身',
      name: '玉中身',
      rarity: 6,
      weaponTypeId: '3',
      gemTagIds: ['attr_wisd', 'attr_icedam', 'keyword'],
      iconId: 'wpn_claym_0018',
      stats: {
        primaryStat: 'gat_passive_attr_wisd',
        elementalDamage: 'gat_passive_attr_icedam',
        specialAbility: 'gst_passive_keyword',
      },
    }
    const result = migrateForesightWeaponsFile(before, [target])
    expect(result.migrated).toEqual([{ previewId: 'preview:玉中身', formalId: 'wpn_claym_0018' }])
    expect(result.statUpdated).toEqual(['wpn_claym_0018'])
    expect(result.content).toContain("specialAbility: 'gst_passive_keyword'")
  })

  it('does not expand replacement patterns when renaming a preview id', () => {
    const target = { ...TARGETS[0], formalId: 'wpn_claym_0018$&' }
    const result = migrateForesightWeaponsFile(WEAPONS_TS, [target])
    expect(result.content).toContain("id: 'wpn_claym_0018$&'")
    expect(result.content).not.toContain("id: 'wpn_claym_0018id:")
  })

  it('does not expand replacement patterns when applying stats', () => {
    const formal = WEAPONS_TS.replace(
      "id: 'preview:玉中身', name: '玉中身'",
      "id: 'wpn_claym_0018', name: '玉中身'",
    )
    const target: ForesightWeaponTarget = {
      formalId: 'wpn_claym_0018',
      previewId: 'wpn_claym_0018',
      name: '玉中身',
      rarity: 6,
      weaponTypeId: '3',
      gemTagIds: ['attr_wisd', 'attr_icedam', 'keyword'],
      iconId: 'wpn_claym_0018',
      stats: {
        primaryStat: 'gat_passive_attr_wisd$&',
        elementalDamage: 'gat_passive_attr_icedam',
        specialAbility: 'gst_passive_keyword',
      },
    }
    const result = migrateForesightWeaponsFile(formal, [target])
    expect(result.content).toContain("primaryStat: 'gat_passive_attr_wisd$&'")
  })

  it('still refuses a temporary preview entry when a known stat disagrees with upstream', () => {
    const target: ForesightWeaponTarget = {
      formalId: 'wpn_claym_0018',
      previewId: 'preview:玉中身',
      name: '玉中身',
      rarity: 6,
      weaponTypeId: '3',
      gemTagIds: ['attr_str', 'attr_icedam', 'keyword'],
      iconId: 'wpn_claym_0018',
      stats: {
        primaryStat: 'gat_passive_attr_str',
        elementalDamage: 'gat_passive_attr_icedam',
        specialAbility: 'gst_passive_keyword',
      },
    }
    const result = migrateForesightWeaponsFile(WEAPONS_TS, [target])
    expect(result.migrated).toEqual([])
    expect(result.skipped.some((reason) => reason.includes('primaryStat'))).toBe(true)
  })
})

describe('released weapon demotion', () => {
  /** 迁完正式 id 的文件状态: 3 把前瞻武器都带 source: 'preview' (真实 1.6 前瞻现场)。 */
  const migratedTs = () => migrateForesightWeaponsFile(WEAPONS_TS, TARGETS).content
  /** 只有唤月仍在前瞻表里 (未实装)。 */
  const stillForesight: ForesightWeaponTarget[] = [{ ...TARGETS[2], previewId: 'wpn_sword_0025' }]

  it('drops source: preview for entries upstream has released', () => {
    const result = migrateForesightWeaponsFile(migratedTs(), stillForesight, ['wpn_claym_0018', 'wpn_claym_0019', 'wpn_sword_0023'])
    expect(result.demoted).toEqual(['wpn_claym_0018', 'wpn_claym_0019'])
    expect(result.content).not.toMatch(/id: 'wpn_claym_0018'[^\n]*source: 'preview'/)
    expect(result.content).not.toMatch(/id: 'wpn_claym_0019'[^\n]*source: 'preview'/)
    // 其余字段一字不动
    expect(result.content).toContain(
      "id: 'wpn_claym_0018', name: '玉中身', rarity: 6, type: '双手剑', primaryStat: 'gat_passive_attr_wisd', elementalDamage: 'gat_passive_attr_icedam', specialAbility: 'gst_passive_keyword', chars: ['祀'] },",
    )
    // 上游还没收录的条目保留前瞻状态
    expect(result.content).toMatch(/id: 'wpn_sword_0025'[^\n]*chars: \['明河'\], source: 'preview' \},/)
  })

  it('is idempotent and ignores released ids that are not in the file', () => {
    const first = migrateForesightWeaponsFile(migratedTs(), stillForesight, ['wpn_claym_0018', 'wpn_claym_0099'])
    const second = migrateForesightWeaponsFile(first.content, stillForesight, ['wpn_claym_0018', 'wpn_claym_0099'])
    expect(second.demoted).toEqual([])
    expect(second.content).toBe(first.content)
  })

  it('leaves a file without preview-marked released entries untouched', () => {
    const result = migrateForesightWeaponsFile(WEAPONS_TS, [], ['wpn_sword_0023'])
    expect(result.demoted).toEqual([])
    expect(result.content).toBe(WEAPONS_TS)
  })
})
