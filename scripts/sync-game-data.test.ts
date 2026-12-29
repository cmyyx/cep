import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

// The gate must be tested against a controlled preview set; the real weapons
// table varies by branch (the data-sync PR already has foresight entries).
vi.mock('@/data/weapons', () => ({ weapons: [] }))

const { inspectForesightGate, shouldApplyForesightStats, updatePreviewWeapons } = await import('./sync-game-data')

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function createForesightTable(includeName = true): string {
  const root = mkdtempSync(join(tmpdir(), 'cep-sync-gate-'))
  roots.push(root)
  const tableDir = join(root, 'TableCfg')
  mkdirSync(tableDir, { recursive: true })
  writeFileSync(join(tableDir, 'WeaponBasicTable.json'), '{}')
  writeFileSync(join(tableDir, 'ForesightWeaponTable.json'), JSON.stringify({
    wpn_sword_0028: {
      name: { id: '123' },
      iconId: 'wpn_sword_0028',
      rarity: '6',
      wpnType: '1',
      gemTagIds: ['attr_wisd', 'attr_firedam', 'consume'],
      skIds: ['wpn_attr_wisd_high', 'wpn_sp_attr_firedam_high', 'sk_wpn_sword_0028'],
    },
  }))
  writeFileSync(join(tableDir, 'ForesightWeaponGemwishlistTable.json'), JSON.stringify({
    wpn_sword_0028: {},
  }))
  writeFileSync(join(tableDir, 'GemTable.json'), JSON.stringify({
    gat_passive_attr_wisd: { gemTermId: 'gat_passive_attr_wisd', tagId: 'attr_wisd' },
    gat_passive_attr_firedam: { gemTermId: 'gat_passive_attr_firedam', tagId: 'attr_firedam' },
    gst_passive_consume: { gemTermId: 'gst_passive_consume', tagId: 'consume' },
  }))
  writeFileSync(join(tableDir, 'I18nTextTable_CN.json'), JSON.stringify(
    includeName ? { 123: '烛光' } : {},
  ))
  return root
}

describe('sync-game-data foresight gate', () => {
  it('reports an insertable missing foresight weapon', () => {
    expect(inspectForesightGate(createForesightTable())).toEqual({
      missing: ['wpn_sword_0028 (烛光)'],
      manual: [],
      issues: [],
    })
  })

  it('reports a rejected foresight row instead of silently treating it as up to date', () => {
    const report = inspectForesightGate(createForesightTable(false))
    expect(report.missing).toEqual([])
    expect(report.manual).toEqual([
      'wpn_sword_0028 () — 上游字段不足或词条结构异常',
    ])
    expect(report.issues.some((issue) => issue.includes('无文本'))).toBe(true)
  })
})

describe('preview id migration', () => {
  it('does not expand replacement patterns in an upstream formal id', () => {
    const root = mkdtempSync(join(tmpdir(), 'cep-sync-preview-id-'))
    roots.push(root)
    const weaponsPath = join(root, 'weapons.ts')
    writeFileSync(weaponsPath, [
      "import type { Weapon } from '@/types/matrix'",
      'export const weapons: Weapon[] = [',
      "  { id: 'preview:测试武器', name: '测试武器', rarity: 6, type: '单手剑', chars: [], source: 'preview' },",
      ']',
      '',
    ].join('\n'))

    const result = updatePreviewWeapons(
      weaponsPath,
      {
        nameMap: new Map([['测试武器', 'wpn_claym_0018$&']]),
        ambiguousNames: new Set<string>(),
      },
      true,
    )
    expect(result.updated).toBe(1)
    const output = readFileSync(weaponsPath, 'utf8')
    expect(output).toContain("id: 'wpn_claym_0018$&'")
    expect(output).not.toContain("id: 'wpn_claym_0018id:")
  })
})

describe('foresight stat migration guard', () => {
  it('only applies upstream stats for supported weapon rarities', () => {
    expect(shouldApplyForesightStats(3)).toBe(true)
    expect(shouldApplyForesightStats(4)).toBe(true)
    expect(shouldApplyForesightStats(5)).toBe(true)
    expect(shouldApplyForesightStats(6)).toBe(true)
    expect(shouldApplyForesightStats(null)).toBe(false)
    expect(shouldApplyForesightStats(0)).toBe(false)
    expect(shouldApplyForesightStats(2)).toBe(false)
    expect(shouldApplyForesightStats(7)).toBe(false)
  })
})
