// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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

const { collectSyncData, syncStoresFromCloudPayload, writeCloudToLocalStorage } = await import('./useAutoSync')
const { useEssenceSettingsStore } = await import('@/stores/useEssenceSettingsStore')
const { useMatrixStore } = await import('@/stores/useMatrixStore')

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  useEssenceSettingsStore.getState().resetAllSettings()
  useMatrixStore.setState({ selectedWeaponIds: [] })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cloud sync selection sanitization', () => {
  it('drops unsupported weapons when applying cloud data in memory', () => {
    syncStoresFromCloudPayload({
      essencePlanner: {
        selectedWeaponIds: ['wpn_normal', 'wpn_unsupported'],
        dungeonS1Selections: {},
      },
    })
    expect(useMatrixStore.getState().selectedWeaponIds).toEqual(['wpn_normal'])
  })

  it('drops unsupported weapons when writing cloud data to localStorage', () => {
    writeCloudToLocalStorage({
      essencePlanner: {
        selectedWeaponIds: ['wpn_normal', 'wpn_unsupported'],
        dungeonS1Selections: {},
      },
    })
    const stored = JSON.parse(localStorage.getItem('matrix-session') ?? '{}') as {
      state?: { selectedWeaponIds?: string[] }
    }
    expect(stored.state?.selectedWeaponIds).toEqual(['wpn_normal'])
    expect(useMatrixStore.getState().selectedWeaponIds).toEqual(['wpn_normal'])
  })

  it('drops unsupported weapons from the outgoing local sync payload', () => {
    localStorage.setItem('matrix-session', JSON.stringify({
      state: {
        selectedWeaponIds: ['wpn_normal', 'wpn_unsupported'],
        dungeonS1Selections: {},
      },
    }))
    const payload = collectSyncData()
    const planner = payload.essencePlanner as { selectedWeaponIds?: string[] } | undefined
    expect(planner?.selectedWeaponIds).toEqual(['wpn_normal'])
  })
})
