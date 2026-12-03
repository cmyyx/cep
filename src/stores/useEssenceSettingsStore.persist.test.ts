// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  normalizeEssenceSettingsFlags,
  useEssenceSettingsStore,
} from './useEssenceSettingsStore'

const preferences = {
  customWeapons: [],
  regionFirst: null,
  regionSecond: null,
  hiddenAcquisitionCategoriesList: [],
  hiddenAcquisitionCategoriesPlans: [],
  weaponFilterCollapsed: false,
  hiddenWeaponsCollapsed: true,
  autoSyncEnabled: true,
  notifyOnSync: false,
  notifyOnPull: false,
  ...normalizeEssenceSettingsFlags(undefined),
}

function account(id = 'acc_a') {
  return {
    id,
    name: id,
    weaponOwnership: {},
    essenceStatus: {},
    weaponNotes: {},
    selectedWeaponIds: [],
    weaponCollapseOverrides: {},
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  useEssenceSettingsStore.getState().resetAllSettings()
})

describe('restoreBackup persistence', () => {
  it('writes accounts and global preferences in one persist call', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const restored = useEssenceSettingsStore.getState().restoreBackup(
      [{
        ...account(),
        weaponCollapseOverrides: { wpn_sword_0022: 'collapse' },
      }],
      'acc_a',
      new Set(),
      preferences,
    )

    expect(restored).toBe(true)
    const writes = setItem.mock.calls.filter(([key]) => key === 'essence-settings')
    expect(writes).toHaveLength(1)
    expect(useEssenceSettingsStore.getState().accounts[0].weaponCollapseOverrides)
      .toEqual({ wpn_sword_0022: 'collapse' })
  })

  it('returns false and leaves accounts untouched for an all-invalid list', () => {
    const before = useEssenceSettingsStore.getState().accounts
    const restored = useEssenceSettingsStore.getState().restoreBackup(
      [null, 'garbage'],
      'acc_missing',
      new Set(),
      preferences,
    )

    expect(restored).toBe(false)
    expect(useEssenceSettingsStore.getState().accounts).toBe(before)
  })
})

describe('cross-tab storage sync', () => {
  it('rehydrates fold overrides from another tab storage event', async () => {
    const state = {
      accounts: [{
        ...account(),
        weaponCollapseOverrides: { wpn_sword_0022: 'expand' },
      }],
      activeAccountId: 'acc_a',
      customWeapons: [],
      regionFirst: null,
      regionSecond: null,
    }
    const newValue = JSON.stringify({ state, version: 0 })
    localStorage.setItem('essence-settings', newValue)
    window.dispatchEvent(new StorageEvent('storage', {
      key: 'essence-settings',
      newValue,
    }))

    await vi.waitFor(() => {
      expect(useEssenceSettingsStore.getState().accounts[0].weaponCollapseOverrides)
        .toEqual({ wpn_sword_0022: 'expand' })
    })
  })
})
