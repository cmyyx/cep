import { describe, it, expect } from 'vitest'
import { solve } from './essence-solver'
import { UNSUPPORTED_WEAPON_STAT, type Weapon, type Dungeon } from '@/types/matrix'

const allWeapons: Weapon[] = [
  { id: 'w1', name: '武器A', rarity: 6, type: '单手剑', primaryStat: '力量提升', elementalDamage: '攻击提升', specialAbility: '压制', chars: [] },
  { id: 'w2', name: '武器B', rarity: 5, type: '施术单元', primaryStat: '敏捷提升', elementalDamage: '攻击提升', specialAbility: '效益', chars: [] },
  { id: 'w3', name: '武器C', rarity: 6, type: '手铳', primaryStat: '力量提升', elementalDamage: '寒冷伤害提升', specialAbility: '压制', chars: [] },
  { id: 'w4', name: '武器D', rarity: 4, type: '双手剑', primaryStat: '智识提升', elementalDamage: '攻击提升', specialAbility: '压制', chars: [] },
  { id: 'w5', name: '武器E', rarity: 6, type: '长柄武器', primaryStat: '意志提升', elementalDamage: '灼热伤害提升', specialAbility: '迸发', chars: [] },
  { id: 'wildcard-s3', name: '三星', rarity: 3, type: '双手剑', primaryStat: '主能力提升', elementalDamage: '攻击提升', specialAbility: null, chars: [] },
  { id: 'wildcard-all', name: '自定义通配', rarity: 3, type: '双手剑', primaryStat: null, elementalDamage: null, specialAbility: null, chars: [] },
  { id: 'unsupported', name: '未开放词条', rarity: 6, type: '单手剑', primaryStat: '力量提升', elementalDamage: '攻击提升', specialAbility: UNSUPPORTED_WEAPON_STAT, chars: [] },
]

const mockDungeons: Dungeon[] = [
  { id: 'world_energy_point_group01', name: '枢纽区', s1Pool: ['力量提升', '敏捷提升', '智识提升', '意志提升', '主能力提升'], s2Pool: ['攻击提升', '寒冷伤害提升', '灼热伤害提升'], s3Pool: ['压制', '效益', '迸发'] },
]

describe('essence-solver', () => {
  it('generates s2-lock plans', () => {
    const selected = new Set(['w1'])
    const result = solve(selected, allWeapons, mockDungeons)

    const s2Plans = result.dungeonPlans.filter((p) => p.lockType === 's2')
    expect(s2Plans.length).toBeGreaterThan(0)
    // s2-lock on '攻击提升' should match w1, w2, w4
    const s2Attack = s2Plans.find((p) => p.lockValue === '攻击提升')
    expect(s2Attack).toBeDefined()
    expect(s2Attack!.totalCount).toBeGreaterThanOrEqual(3)
  })

  it('generates s3-lock plans', () => {
    const selected = new Set(['w1'])
    const result = solve(selected, allWeapons, mockDungeons)

    const s3Plans = result.dungeonPlans.filter((p) => p.lockType === 's3')
    expect(s3Plans.length).toBeGreaterThan(0)
  })

  it('ranks selected weapons first', () => {
    const selected = new Set(['w4'])
    const result = solve(selected, allWeapons, mockDungeons)

    for (const plan of result.dungeonPlans) {
      if (plan.selectedCount > 0) {
        // First items should be selected
        const firstSelected = plan.matchedWeapons.slice(0, plan.selectedCount)
        expect(firstSelected.every((m) => m.isSelected)).toBe(true)
      }
    }
  })

  it('returns empty for empty selection', () => {
    const result = solve(new Set(), allWeapons, mockDungeons)
    // Should still produce plans (they just have selectedCount=0)
    // But getPlansForSelection in store handles empty by returning []
    expect(result.dungeonPlans.length).toBeGreaterThan(0)
    expect(result.dungeonPlans.every((p) => p.selectedCount === 0)).toBe(true)
  })

  it('uses the concrete S2 slot as the only anchor for a three-star weapon', () => {
    const plans = solve(new Set(['wildcard-s3']), allWeapons, mockDungeons).dungeonPlans
    expect(plans.map((plan) => [plan.lockType, plan.lockValue])).toEqual([['s2', '攻击提升']])
    expect(plans[0].matchedWeapons.some(({ weapon }) => weapon.id === 'wildcard-s3')).toBe(true)
  })

  it('emits one unconstrained plan instead of expanding every wildcard lock', () => {
    const plans = solve(new Set(['wildcard-all']), allWeapons, mockDungeons).dungeonPlans
    expect(plans).toHaveLength(1)
    expect(plans[0]).toMatchObject({ lockType: 'none', lockValue: 'any', selectedCount: 1 })
  })

  it('excludes weapons with an unsupported attribute from every plan', () => {
    const plans = solve(new Set(['unsupported']), allWeapons, mockDungeons).dungeonPlans
    expect(plans.flatMap((plan) => plan.matchedWeapons).some(({ weapon }) => weapon.id === 'unsupported')).toBe(false)
  })
})
