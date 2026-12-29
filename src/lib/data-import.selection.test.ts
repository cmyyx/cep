// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/planner/planner-data-loader', () => ({
  getCachedPlannerGameData: () => undefined,
  loadPlannerData: () => Promise.resolve({}),
}))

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

const { importModule } = await import('./data-import')
const { useMatrixStore } = await import('@/stores/useMatrixStore')

beforeEach(() => {
  localStorage.clear()
  useMatrixStore.setState({ selectedWeaponIds: [] })
})

describe('local backup import selection sanitization', () => {
  it('drops unsupported weapons from both localStorage and the live store', async () => {
    await importModule('matrix-session', {
      selectedWeaponIds: ['wpn_normal', 'wpn_unsupported'],
      dungeonS1Selections: {},
    })

    expect(useMatrixStore.getState().selectedWeaponIds).toEqual(['wpn_normal'])
    const stored = JSON.parse(localStorage.getItem('matrix-session') ?? '{}') as {
      state?: { selectedWeaponIds?: string[] }
    }
    expect(stored.state?.selectedWeaponIds).toEqual(['wpn_normal'])
  })
})
