// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { buildSummaryRows, computeSyncSignature, hasExistingLocalData, syncStoresFromCloudPayload } from './useAutoSync'
import { useEssenceSettingsStore } from '@/stores/useEssenceSettingsStore'

describe('hasExistingLocalData with fold overrides', () => {
  it('treats a fold-only account as existing user data', () => {
    expect(hasExistingLocalData({
      essenceSettings: {
        accounts: [{
          id: 'acc_a',
          name: '账号 1',
          weaponOwnership: {},
          essenceStatus: {},
          weaponNotes: {},
          selectedWeaponIds: [],
          weaponCollapseOverrides: { wpn_sword_0022: 'collapse' },
        }],
      },
    })).toBe(true)
  })

  it('ignores empty fold maps', () => {
    expect(hasExistingLocalData({
      essenceSettings: {
        accounts: [{
          id: 'acc_a',
          name: '账号 1',
          weaponOwnership: {},
          essenceStatus: {},
          weaponNotes: {},
          selectedWeaponIds: [],
          weaponCollapseOverrides: {},
        }],
      },
    })).toBe(false)
  })
})

afterEach(() => {
  useEssenceSettingsStore.getState().resetAllSettings()
})

describe('syncStoresFromCloudPayload fold ordering', () => {
  it('keeps an override for a custom weapon that is new in the same payload', () => {
    useEssenceSettingsStore.getState().resetAllSettings()
    syncStoresFromCloudPayload({
      essenceSettings: {
        customWeapons: [{
          id: 'custom-new',
          name: '新武器',
          rarity: 5,
          type: '单手剑',
          primaryStat: null,
          elementalDamage: null,
          specialAbility: null,
          chars: [],
        }],
        accounts: [{
          id: 'acc_a',
          name: 'A',
          weaponOwnership: {},
          essenceStatus: {},
          weaponNotes: {},
          selectedWeaponIds: [],
          weaponCollapseOverrides: { 'custom-new': 'collapse' },
        }],
      },
    })

    const account = useEssenceSettingsStore.getState().accounts[0]
    expect(account.weaponCollapseOverrides).toEqual({ 'custom-new': 'collapse' })
  })
})

describe('buildSummaryRows with fold overrides', () => {
  it('counts fold entries across accounts', () => {
    expect(buildSummaryRows({
      essenceSettings: {
        accounts: [
          { weaponCollapseOverrides: { a: 'collapse', b: 'expand' } },
          { weaponCollapseOverrides: { c: 'collapse' } },
        ],
      },
    }).foldOverrides).toBe('3')
  })
})

describe('computeSyncSignature with fold overrides', () => {
  it('changes when an account fold override changes', () => {
    const base = {
      essenceSettings: {
        accounts: [{
          id: 'acc_a',
          name: '账号 1',
          weaponCollapseOverrides: { wpn_sword_0022: 'collapse' },
        }],
      },
    }
    const changed = {
      essenceSettings: {
        accounts: [{
          id: 'acc_a',
          name: '账号 1',
          weaponCollapseOverrides: { wpn_sword_0022: 'expand' },
        }],
      },
    }
    expect(computeSyncSignature(base)).not.toBe(computeSyncSignature(changed))
  })
})
