import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('@/data/weapons', () => ({
  weapons: [
    {
      id: 'wpn_normal',
      name: '正常武器',
      rarity: 6,
      type: '单手剑',
      primaryStat: 'gat_passive_attr_agi',
      elementalDamage: 'gat_passive_attr_atk',
      specialAbility: 'gst_passive_burst',
      chars: [],
    },
    {
      id: 'wpn_unsupported',
      name: '未开放武器',
      rarity: 6,
      type: '单手剑',
      primaryStat: 'gat_passive_attr_agi',
      elementalDamage: 'gat_passive_attr_atk',
      specialAbility: '__unsupported__',
      chars: [],
    },
  ],
}))

import { useMatrixStore } from './useMatrixStore'

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  useMatrixStore.setState({
    selectedWeaponIds: [],
    plansMap: {},
    planOrder: [],
    plansStale: false,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('select-all and toggle both refuse to add unsupported weapons', () => {
  useMatrixStore.getState().selectAllWeapons()
  expect(useMatrixStore.getState().selectedWeaponIds).toEqual(['wpn_normal'])

  useMatrixStore.getState().toggleWeapon('wpn_unsupported')
  expect(useMatrixStore.getState().selectedWeaponIds).not.toContain('wpn_unsupported')

  useMatrixStore.getState().toggleWeapon('wpn_normal')
  expect(useMatrixStore.getState().selectedWeaponIds).toEqual([])
})
