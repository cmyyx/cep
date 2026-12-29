import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { reconcileWeaponsIconIds, updateWeaponsFile } from './update-data-files'
import { UNSUPPORTED_WEAPON_STAT } from '../../src/types/matrix'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function createWeaponUpstream(root: string): void {
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_claym_test: {
      weaponId: 'wpn_claym_test',
      rarity: 3,
      weaponType: 3,
      weaponSkillList: ['wpn_attr_main_low', 'sk_wpn_claym_test'],
    },
  }))
  writeFileSync(join(tableDir, 'SkillPatchTable.json'), JSON.stringify({
    wpn_attr_main_low: {
      SkillPatchDataBundle: [{
        skillId: 'wpn_attr_main_low',
        skillName: { id: 101, text: '' },
        blackboard: [{ key: 'mainattr', value: 1 }],
        tagId: 'attr_main',
      }],
    },
    sk_wpn_claym_test: {
      SkillPatchDataBundle: [{
        skillId: 'sk_wpn_claym_test',
        skillName: { id: 102, text: '' },
        blackboard: [{ key: 'atk_up', value: 12 }],
        tagId: 'force',
      }],
    },
  }))
  writeFileSync(join(tableDir, 'GemTable.json'), JSON.stringify({
    gat_passive_attr_main: {
      gemTermId: 'gat_passive_attr_main',
      tagId: 'attr_main',
      tagName: { id: 201, text: '' },
    },
    gst_passive_force: {
      gemTermId: 'gst_passive_force',
      tagId: 'force',
      tagName: { id: 202, text: '' },
    },
  }))
  writeFileSync(join(tableDir, 'ItemTable.json'), JSON.stringify({
    wpn_claym_test: { name: { id: 100 }, iconId: 'wpn_claym_test', obtainWayIds: ['item_obtain_activity'] },
  }))
  writeFileSync(join(tableDir, 'I18nTextTable_CN.json'), JSON.stringify({
    100: '三星测试',
    102: '强攻·武装整备',
    201: '主能力提升',
    202: '强攻',
  }))
}

it('adds a three-star weapon with no additional attribute and a retained skill attribute', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-'))
  roots.push(root)
  createWeaponUpstream(root)

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 三星（无附加属性；null 表示该槽位不限制） =====',
    ']',
    '',
  ].join('\n'))

  expect(updateWeaponsFile(weaponsPath, root)).toEqual({
    added: 1,
    updated: 0,
    unchanged: 0,
    excluded: [],
  })

  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).toContain("name: '三星测试', rarity: 3, type: '双手剑'")
  expect(output).toContain("primaryStat: 'gat_passive_attr_main'")
  expect(output).toContain('elementalDamage: null')
  expect(output).toContain("specialAbility: 'gst_passive_force'")
})

it('automatically reconciles incorrect existing weapon slots without losing recommendations', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-reconcile-weapons-'))
  roots.push(root)
  createWeaponUpstream(root)

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 三星（无附加属性；null 表示该槽位不限制） =====',
    "  { id: 'wpn_claym_test', iconId: 'wpn_claym_test', name: '三星测试', rarity: 3, type: '双手剑', primaryStat: 'gat_passive_attr_main', elementalDamage: 'gat_passive_attr_atk', chars: ['测试干员'] },",
    ']',
    '',
  ].join('\n'))

  expect(updateWeaponsFile(weaponsPath, root)).toEqual({
    added: 0,
    updated: 1,
    unchanged: 0,
    excluded: [],
  })

  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).toContain('elementalDamage: null')
  expect(output).toContain("specialAbility: 'gst_passive_force'")
  expect(output).not.toContain(',,')
  expect(output).toContain("chars: ['测试干员']")
})

it('skips upstream weapons without any acquisition path', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-excluded-'))
  roots.push(root)
  createWeaponUpstream(root)
  // 剧情/预留变体: 只有全区通用的武库交易所标记 (被同步视为噪声), 没有真实获取途径
  writeFileSync(join(root, 'TableCfg', 'ItemTable.json'), JSON.stringify({
    wpn_claym_test: { name: { id: 100 }, iconId: 'wpn_claym_test', obtainWayIds: ['item_obtain_payshop_weapon'] },
  }))

  const weaponsPath = join(root, 'weapons.ts')
  const before = [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 三星（无附加属性；null 表示该槽位不限制） =====',
    ']',
    '',
  ].join('\n')
  writeFileSync(weaponsPath, before)

  expect(updateWeaponsFile(weaponsPath, root)).toEqual({
    added: 0,
    updated: 0,
    unchanged: 0,
    excluded: ['wpn_claym_test'],
  })
  expect(readFileSync(weaponsPath, 'utf8')).toBe(before)
})

it('writes an unsupported marker when a known slot has no upstream skill data', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-unsupported-'))
  roots.push(root)
  createWeaponUpstream(root)
  writeFileSync(join(root, 'TableCfg', 'SkillPatchTable.json'), JSON.stringify({
    wpn_attr_main_low: {
      SkillPatchDataBundle: [{
        skillId: 'wpn_attr_main_low',
        skillName: { id: 101, text: '' },
        blackboard: [{ key: 'mainattr', value: 1 }],
        tagId: 'attr_main',
      }],
    },
  }))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 三星（无附加属性；null 表示该槽位不限制） =====',
    ']',
    '',
  ].join('\n'))

  expect(updateWeaponsFile(weaponsPath, root).added).toBe(1)
  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).toContain(`specialAbility: '${UNSUPPORTED_WEAPON_STAT}'`)
  expect(output).not.toContain('specialAbility: null')
})

it('reconciles iconId on lines that contain nested acquisitionSources braces', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-reconcile-icons-'))
  roots.push(root)
  createWeaponUpstream(root)

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    "  { id: 'wpn_claym_test', name: '三星测试', rarity: 3, type: '双手剑', primaryStat: 'gat_passive_attr_main', elementalDamage: null, specialAbility: 'gst_passive_force', acquisitionSources: [{ categoryId: 'activity', sourceId: 'item_obtain_activity' }], chars: [] },",
    ']',
    '',
  ].join('\n'))

  expect(reconcileWeaponsIconIds(weaponsPath, root)).toMatchObject({
    added: 1,
    updated: 0,
    issues: [{ weaponId: 'wpn_claym_test', type: 'missing' }],
  })
  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).toContain("id: 'wpn_claym_test', iconId: 'wpn_claym_test', name:")

  writeFileSync(weaponsPath, output.replace("iconId: 'wpn_claym_test'", "iconId: 'wrong'"))
  expect(reconcileWeaponsIconIds(weaponsPath, root)).toMatchObject({
    added: 0,
    updated: 1,
  })
  expect(readFileSync(weaponsPath, 'utf8')).toContain("iconId: 'wpn_claym_test'")
})

it('silently skips the permanently excluded appearance variant', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-permanent-'))
  roots.push(root)
  createWeaponUpstream(root)
  writeFileSync(join(root, 'TableCfg', 'WeaponBasicTable.json'), JSON.stringify({
    wpn_claym_test: {
      weaponId: 'wpn_claym_test',
      rarity: 3,
      weaponType: 3,
      weaponSkillList: ['wpn_attr_main_low', 'sk_wpn_claym_test'],
    },
    wpn_sword_0021_ink: {
      weaponId: 'wpn_sword_0021_ink',
      rarity: 6,
      weaponType: 1,
      weaponSkillList: ['future_skill'],
    },
  }))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 三星（无附加属性；null 表示该槽位不限制） =====',
    ']',
    '',
  ].join('\n'))

  expect(updateWeaponsFile(weaponsPath, root)).toEqual({
    added: 1,
    updated: 0,
    unchanged: 0,
    excluded: [],
  })
  expect(readFileSync(weaponsPath, 'utf8')).not.toContain('wpn_sword_0021_ink')
})

it('removes a stale permanently excluded entry from weapons.ts', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-purge-'))
  roots.push(root)
  createWeaponUpstream(root)
  writeFileSync(join(root, 'TableCfg', 'WeaponBasicTable.json'), JSON.stringify({
    wpn_sword_0021_ink: {
      weaponId: 'wpn_sword_0021_ink',
      rarity: 6,
      weaponType: 1,
      weaponSkillList: [],
    },
  }))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 六星 =====',
    "  { id: 'wpn_sword_0021_ink', name: '宏愿', rarity: 6, type: '单手剑', primaryStat: null, elementalDamage: null, specialAbility: null, chars: [] },",
    ']',
    '',
  ].join('\n'))

  expect(updateWeaponsFile(weaponsPath, root)).toEqual({
    added: 0,
    updated: 0,
    unchanged: 0,
    excluded: [],
  })
  expect(readFileSync(weaponsPath, 'utf8')).not.toContain('wpn_sword_0021_ink')
})

it('inserts a new weapon into an array emptied by exclusion cleanup', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-empty-'))
  roots.push(root)
  createWeaponUpstream(root)

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    "  { id: 'wpn_sword_0021_ink', name: '宏愿', rarity: 6, type: '单手剑', primaryStat: null, elementalDamage: null, specialAbility: null, chars: [] },",
    ']',
    '',
  ].join('\n'))

  expect(updateWeaponsFile(weaponsPath, root)).toEqual({
    added: 1,
    updated: 0,
    unchanged: 0,
    excluded: [],
  })
  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).not.toContain('[,')
  expect(output).not.toContain('wpn_sword_0021_ink')
  expect(output).toContain("id: 'wpn_claym_test'")
})

it('escapes untrusted upstream icon ids and replacement-pattern names', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-escape-'))
  roots.push(root)
  createWeaponUpstream(root)

  const maliciousIconId = "wpn_evil', arbitrary: process.exit(1), _pad: '$&x"
  const itemTablePath = join(root, 'TableCfg', 'ItemTable.json')
  const itemTable = JSON.parse(readFileSync(itemTablePath, 'utf8')) as Record<string, {
    name: { id: number }
    iconId: string
    obtainWayIds: string[]
  }>
  itemTable.wpn_claym_test.iconId = maliciousIconId
  writeFileSync(itemTablePath, JSON.stringify(itemTable))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  // ===== 三星（无附加属性；null 表示该槽位不限制） =====',
    ']',
    '',
  ].join('\n'))

  updateWeaponsFile(weaponsPath, root)
  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).toContain(`iconId: 'wpn_evil\\', arbitrary: process.exit(1), _pad: \\'$&x'`)
  expect(reconcileWeaponsIconIds(weaponsPath, root)).toMatchObject({
    added: 0,
    updated: 0,
    issues: [],
  })
  expect(readFileSync(weaponsPath, 'utf8')).toBe(output)

  // 同样的值走 iconId 对账路径时也要安全编码。
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    "  { id: 'wpn_claym_test', iconId: 'wrong', name: '三星测试', rarity: 3, type: '双手剑', primaryStat: null, elementalDamage: null, specialAbility: null, chars: [] },",
    ']',
    '',
  ].join('\n'))
  expect(reconcileWeaponsIconIds(weaponsPath, root)).toMatchObject({ updated: 1 })
  expect(readFileSync(weaponsPath, 'utf8'))
    .toContain(`iconId: 'wpn_evil\\', arbitrary: process.exit(1), _pad: \\'$&x'`)
})

it('does not expand $& from an upstream name when replacing an existing line', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-dollar-'))
  roots.push(root)
  createWeaponUpstream(root)
  writeFileSync(join(root, 'TableCfg', 'I18nTextTable_CN.json'), JSON.stringify({
    100: '名称$&武器',
    102: '强攻·武装整备',
    201: '主能力提升',
    202: '强攻',
  }))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    "  { id: 'wpn_claym_test', name: '旧名字', rarity: 3, type: '双手剑', primaryStat: 'gat_passive_attr_main', elementalDamage: null, specialAbility: 'gst_passive_force', chars: ['测试干员'] },",
    ']',
    '',
  ].join('\n'))

  updateWeaponsFile(weaponsPath, root)
  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).toContain("name: '名称$&武器'")
  expect(output).toContain("chars: ['测试干员']")
  expect(output.match(/\bid:\s*'wpn_claym_test'/g)).toHaveLength(1)
})

it('fails loudly when GemTable.json is missing', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-gem-'))
  roots.push(root)
  createWeaponUpstream(root)
  rmSync(join(root, 'TableCfg', 'GemTable.json'))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    ']',
    '',
  ].join('\n'))

  expect(() => updateWeaponsFile(weaponsPath, root)).toThrow(/GemTable\.json not found/)
})

it('removes a multiline permanently excluded entry from weapons.ts', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-update-weapons-purge-multiline-'))
  roots.push(root)
  createWeaponUpstream(root)
  writeFileSync(join(root, 'TableCfg', 'WeaponBasicTable.json'), JSON.stringify({
    wpn_sword_0021_ink: {
      weaponId: 'wpn_sword_0021_ink',
      rarity: 6,
      weaponType: 1,
      weaponSkillList: [],
    },
  }))

  const weaponsPath = join(root, 'weapons.ts')
  writeFileSync(weaponsPath, [
    "import type { Weapon } from '@/types/matrix'",
    'export const weapons: Weapon[] = [',
    '  {',
    "    id: 'wpn_sword_0021_ink',",
    "    name: '宏愿',",
    '    rarity: 6,',
    "    type: '单手剑',",
    '    primaryStat: null,',
    '    elementalDamage: null,',
    '    specialAbility: null,',
    '    chars: [],',
    '  },',
    ']',
    '',
  ].join('\n'))

  updateWeaponsFile(weaponsPath, root)
  const output = readFileSync(weaponsPath, 'utf8')
  expect(output).not.toContain('wpn_sword_0021_ink')
  expect(output).toContain('export const weapons: Weapon[] = [')
  expect(output).toContain(']')
})
