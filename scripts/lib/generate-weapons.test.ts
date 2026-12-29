import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { generateWeaponI18n } from './generate-weapons'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

it('omits permanently excluded appearance variants from the site weapon catalog', () => {
  const root = mkdtempSync(join(tmpdir(), 'cep-generate-weapons-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })

  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), JSON.stringify({
    wpn_test: { rarity: 5 },
    wpn_sword_0021_ink: { rarity: 6 },
  }))
  writeFileSync(join(tableDir, 'ItemTable.json'), JSON.stringify({
    wpn_test: { name: { id: 1 } },
    wpn_sword_0021_ink: { name: { id: 2 } },
  }))
  for (const locale of ['CN', 'EN', 'JP', 'TC']) {
    writeFileSync(join(tableDir, `I18nTextTable_${locale}.json`), JSON.stringify({
      1: '测试武器',
      2: '宏愿',
    }))
  }

  const outputDir = join(root, 'output')
  const result = generateWeaponI18n(root, outputDir)
  expect(result.count).toBe(1)

  const zh = JSON.parse(readFileSync(join(outputDir, 'weapons', 'zh-CN.json'), 'utf8')) as Record<string, string>
  expect(zh).toEqual({ wpn_test: '测试武器' })
})
