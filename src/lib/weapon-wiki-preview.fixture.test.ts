import { describe, expect, it, vi } from 'vitest'

vi.mock('@/data/weapons', () => ({
  weapons: [
    {
      id: 'wpn_missing_slot',
      source: 'preview',
      primaryStat: 'gat_passive_attr_wisd',
      elementalDamage: 'gat_passive_attr_firedam',
      specialAbility: 'gst_passive_consume',
    },
    {
      id: 'wpn_unsupported_slot',
      source: 'preview',
      primaryStat: 'gat_passive_attr_wisd',
      elementalDamage: 'gat_passive_attr_firedam',
      specialAbility: '__unsupported__',
    },
  ],
}))

vi.mock('@/generated/data/wiki/planner-previews', () => ({
  wikiWeaponPlannerPreviews: {
    wpn_missing_slot: {
      stats: [
        {
          levelOne: { skillId: 'wpn_attr_wisd_high', level: 1 },
          maxLevel: { skillId: 'wpn_attr_wisd_high', level: 9 },
          levelOneLabel: 'Lv.1',
          maxLevelLabel: 'Lv.9',
        },
        {
          levelOne: { skillId: 'sk_wpn_sword_0028', level: 1 },
          maxLevel: { skillId: 'sk_wpn_sword_0028', level: 9 },
          levelOneLabel: 'Lv.1',
          maxLevelLabel: 'Lv.9',
        },
      ],
    },
    wpn_unsupported_slot: {
      stats: [
        {
          levelOne: { skillId: 'wpn_attr_wisd_high', level: 1 },
          maxLevel: { skillId: 'wpn_attr_wisd_high', level: 9 },
          levelOneLabel: 'Lv.1',
          maxLevelLabel: 'Lv.9',
        },
        {
          levelOne: { skillId: 'wpn_sp_attr_firedam_high', level: 1 },
          maxLevel: { skillId: 'wpn_sp_attr_firedam_high', level: 9 },
          levelOneLabel: 'Lv.1',
          maxLevelLabel: 'Lv.9',
        },
        {
          levelOne: { skillId: 'sk_wpn_sword_0028', level: 1 },
          maxLevel: { skillId: 'sk_wpn_sword_0028', level: 9 },
          levelOneLabel: 'Lv.1',
          maxLevelLabel: 'Lv.9',
        },
      ],
    },
  },
}))

import { getWeaponWikiPreview } from './weapon-wiki-preview'

const resolveText = (_weaponId: string, skillId: string, level: number) => {
  if (skillId.startsWith('wpn_attr_')) return level === 1 ? '+100' : '+110'
  if (skillId.startsWith('wpn_sp_attr_')) return level === 1 ? '+200' : '+220'
  return level === 1 ? '技能A' : '技能B'
}

describe('getWeaponWikiPreview fixture alignment', () => {
  it('keeps the special row aligned when the elemental preview range is missing', () => {
    const result = getWeaponWikiPreview('wpn_missing_slot', 'zh-CN', resolveText)
    expect(result.values[0]).toEqual({ levelOne: '+100', maxLevel: '+110' })
    expect(result.values[1]).toEqual({ levelOne: '—', maxLevel: '—' })
    expect(result.values[2]).toEqual({ levelOne: '技能A', maxLevel: '技能B' })
    expect(result.wikiHref).toBeUndefined()
  })

  it('does not render a supported preview range for an unsupported weapon slot', () => {
    const result = getWeaponWikiPreview('wpn_unsupported_slot', 'zh-CN', resolveText)
    expect(result.values[0]).toEqual({ levelOne: '+100', maxLevel: '+110' })
    expect(result.values[1]).toEqual({ levelOne: '+200', maxLevel: '+220' })
    expect(result.values[2]).toEqual({ levelOne: '—', maxLevel: '—' })
  })
})
