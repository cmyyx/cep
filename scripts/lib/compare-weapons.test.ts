import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { compareWeapons } from './compare-weapons'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

it('does not list permanently excluded appearance variants as new weapons', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-compare-weapons-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_sword_0021: { rarity: 6, weaponType: 1, weaponSkillList: [] },
    wpn_sword_0021_ink: { rarity: 6, weaponType: 1, weaponSkillList: [] },
  }))
  writeFileSync(join(tableDir, 'ItemTable.json'), JSON.stringify({
    wpn_sword_0021: { name: { id: 1 } },
    wpn_sword_0021_ink: { name: { id: 1 } },
  }))
  writeFileSync(join(tableDir, 'I18nTextTable_CN.json'), JSON.stringify({ 1: '宏愿' }))

  const projectWeapons = join(root, 'weapons.ts')
  writeFileSync(projectWeapons, 'export const weapons = []\n')

  const result = compareWeapons(root, projectWeapons, {})
  expect(result.entries.map((entry) => entry.weaponId)).toEqual(['wpn_sword_0021'])
})
