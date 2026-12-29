import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { generateWeaponStatsI18n } from './generate-weapon-stats-i18n'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

it('fails instead of generating incomplete i18n for unknown weapon skills', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-weapon-stats-i18n-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_test: { rarity: 3, weaponSkillList: ['future_weapon_skill'] },
  }))
  writeFileSync(join(tableDir, 'SkillPatchTable.json'), '{}')

  expect(() => generateWeaponStatsI18n(root, join(root, 'output'))).toThrow(
    'Unable to resolve upstream weapon skills for wpn_test: future_weapon_skill',
  )
})

it('skips a known slot with missing upstream skill data instead of emitting a fake stat', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-weapon-stats-i18n-unsupported-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_test: {
      rarity: 6,
      weaponSkillList: ['wpn_attr_wisd_high', 'wpn_sp_attr_firedam_high', 'sk_wpn_sword_0028'],
    },
  }))
  writeFileSync(join(tableDir, 'SkillPatchTable.json'), '{}')

  const result = generateWeaponStatsI18n(root, join(root, 'output'))
  expect(result.count).toBe(0)
  expect(result.written).toHaveLength(4)
})

it('never resolves skills for a permanently excluded weapon', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-weapon-stats-i18n-excluded-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_sword_0021_ink: { rarity: 6, weaponSkillList: ['future_skill'] },
  }))
  writeFileSync(join(tableDir, 'SkillPatchTable.json'), '{}')

  const result = generateWeaponStatsI18n(root, join(root, 'output'))
  expect(result.count).toBe(0)
  expect(result.written).toHaveLength(4)
})

it('skips sub-three-star weapons without resolving their skills', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-weapon-stats-i18n-skip-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_low: { rarity: 2, weaponSkillList: ['future_weapon_skill'] },
    wpn_ok: { rarity: 3, weaponSkillList: ['wpn_attr_main_low'] },
  }))
  writeFileSync(join(tableDir, 'SkillPatchTable.json'), JSON.stringify({
    wpn_attr_main_low: {
      SkillPatchDataBundle: [{ skillId: 'wpn_attr_main_low', skillName: { id: 1, text: '' }, blackboard: [{ key: 'mainattr', value: 10 }], tagId: 'attr_main' }],
    },
  }))
  writeFileSync(join(tableDir, 'GemTable.json'), JSON.stringify({
    gat_passive_attr_main: { gemTermId: 'gat_passive_attr_main', tagId: 'attr_main', tagName: { id: 11, text: '' } },
  }))
  writeFileSync(join(tableDir, 'I18nTextTable_CN.json'), JSON.stringify({ 11: '主能力提升' }))
  writeFileSync(join(tableDir, 'I18nTextTable_EN.json'), JSON.stringify({ 11: 'Main Attribute' }))
  writeFileSync(join(tableDir, 'I18nTextTable_JP.json'), JSON.stringify({ 11: 'メイン能力' }))
  writeFileSync(join(tableDir, 'I18nTextTable_TC.json'), JSON.stringify({ 11: '主能力提升' }))

  const result = generateWeaponStatsI18n(root, join(root, 'output'))
  expect(result.count).toBe(1)
  expect(result.written).toHaveLength(4)
})

it('includes gem stats used only by a foresight weapon row', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-weapon-stats-i18n-foresight-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), '{}')
  writeFileSync(join(tableDir, 'SkillPatchTable.json'), '{}')
  writeFileSync(join(tableDir, 'GemTable.json'), JSON.stringify({
    gat_passive_attr_preview: {
      gemTermId: 'gat_passive_attr_preview',
      tagId: 'attr_preview',
      tagName: { id: 31 },
    },
  }))
  writeFileSync(join(tableDir, 'ForesightWeaponTable.json'), JSON.stringify({
    wpn_preview: { gemTagIds: ['attr_preview'] },
  }))
  writeFileSync(join(tableDir, 'I18nTextTable_CN.json'), JSON.stringify({ 31: '预览属性' }))

  const result = generateWeaponStatsI18n(root, join(root, 'output'))
  expect(result.count).toBe(1)
  expect(JSON.parse(readFileSync(join(root, 'output', 'weaponStats', 'zh-CN.json'), 'utf8'))).toEqual({
    gat_passive_attr_preview: '预览属性',
  })
})
