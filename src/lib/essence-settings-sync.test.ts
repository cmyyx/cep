// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest'
import { applyCloudEssenceSettingsToLocalStorage } from './essence-settings-sync'

const customWeapon = {
  id: 'custom-new',
  name: '新武器',
  rarity: 5,
  type: '单手剑',
  primaryStat: null,
  elementalDamage: null,
  specialAbility: null,
  chars: [],
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('essence-settings', JSON.stringify({
    state: {
      customWeapons: [],
      accounts: [{
        id: 'acc_a',
        name: 'A',
        weaponOwnership: {},
        essenceStatus: {},
        weaponNotes: {},
        selectedWeaponIds: [],
        weaponCollapseOverrides: {},
      }],
    },
  }))
})

describe('applyCloudEssenceSettingsToLocalStorage', () => {
  it('writes custom weapons before accounts so new custom overrides survive', () => {
    applyCloudEssenceSettingsToLocalStorage({
      customWeapons: [customWeapon],
      accounts: [{
        id: 'acc_a',
        name: 'A',
        weaponOwnership: {},
        essenceStatus: {},
        weaponNotes: {},
        selectedWeaponIds: [],
        weaponCollapseOverrides: { 'custom-new': 'collapse' },
      }],
      hiddenAcquisitionCategoriesList: ['gacha', 'gacha', '', 1],
    })

    const state = JSON.parse(localStorage.getItem('essence-settings') || '{}').state
    expect(state.customWeapons).toEqual([customWeapon])
    expect(state.accounts[0].weaponCollapseOverrides).toEqual({ 'custom-new': 'collapse' })
    expect(state.hiddenAcquisitionCategoriesList).toEqual(['gacha'])
  })

  it('keeps the existing custom list when the payload omits the field', () => {
    localStorage.setItem('essence-settings', JSON.stringify({
      state: {
        customWeapons: [customWeapon],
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
    }))

    applyCloudEssenceSettingsToLocalStorage({
      accounts: [{
        id: 'acc_a',
        name: 'A',
        weaponOwnership: {},
        essenceStatus: {},
        weaponNotes: {},
        selectedWeaponIds: [],
        weaponCollapseOverrides: { 'custom-new': 'expand' },
      }],
    })

    const state = JSON.parse(localStorage.getItem('essence-settings') || '{}').state
    expect(state.customWeapons).toEqual([customWeapon])
    expect(state.accounts[0].weaponCollapseOverrides).toEqual({ 'custom-new': 'expand' })
  })
})
