import { describe, expect, it } from 'vitest'
import {
  isWeaponCollapsedBySettings,
  nextWeaponCollapseOverride,
  resolveWeaponCollapsed,
  sanitizeWeaponCollapseOverrides,
  type WeaponCollapseSettingsSnapshot,
} from './weapon-collapse'
import type { WeaponCollapseOverrides } from '@/types/essence-settings'
import type { Weapon } from '@/types/matrix'

const weapon: Weapon = {
  id: 'wpn_sword_0022',
  name: '狼之绯',
  rarity: 6,
  type: '单手剑',
  primaryStat: 'gat_passive_attr_agi',
  elementalDamage: 'gat_passive_attr_crirate',
  specialAbility: 'gst_passive_crit',
  acquisitionSources: [{ categoryId: 'gacha', sourceId: 'box' }],
  chars: [],
}

function settings(overrides: Partial<WeaponCollapseSettingsSnapshot> = {}): WeaponCollapseSettingsSnapshot {
  return {
    hideFourStar: false,
    hideThreeStar: false,
    hideUnowned: false,
    hideEssenceOwned: false,
    onlyBothOwned: false,
    hiddenAcquisitionCategories: [],
    weaponOwnership: {},
    essenceStatus: {},
    ...overrides,
  }
}

describe('sanitizeWeaponCollapseOverrides', () => {
  it('keeps only the two literal values and valid weapon ids', () => {
    expect(sanitizeWeaponCollapseOverrides({
      wpn_sword_0022: 'collapse',
      wpn_claym_0017: 'expand',
      unknown_weapon: 'collapse',
      wpn_funnel_0001: 'yes',
    })).toEqual({
      wpn_claym_0017: 'expand',
      wpn_sword_0022: 'collapse',
    })
  })

  it('resolves preview ids to the current game id', () => {
    expect(sanitizeWeaponCollapseOverrides({ 'preview:狼之绯': 'collapse' })).toEqual({
      wpn_sword_0022: 'collapse',
    })
  })

  it('drops deleted custom weapons when the active set is provided', () => {
    const value: WeaponCollapseOverrides = {
      'custom-live': 'collapse',
      'custom-deleted': 'expand',
    }
    expect(sanitizeWeaponCollapseOverrides(value, new Set(['custom-live']))).toEqual({
      'custom-live': 'collapse',
    })
  })

  it('returns an empty map for malformed payloads', () => {
    expect(sanitizeWeaponCollapseOverrides(null)).toEqual({})
    expect(sanitizeWeaponCollapseOverrides([])).toEqual({})
    expect(sanitizeWeaponCollapseOverrides('nope')).toEqual({})
  })
})

describe('isWeaponCollapsedBySettings', () => {
  it('applies rarity, ownership and essence settings', () => {
    expect(isWeaponCollapsedBySettings({ ...weapon, rarity: 4 }, settings({ hideFourStar: true }))).toBe(true)
    expect(isWeaponCollapsedBySettings(weapon, settings({ hideUnowned: true }))).toBe(true)
    expect(isWeaponCollapsedBySettings(weapon, settings({
      hideUnowned: true,
      weaponOwnership: { [weapon.id]: true },
    }))).toBe(false)
    expect(isWeaponCollapsedBySettings(weapon, settings({
      hideEssenceOwned: true,
      onlyBothOwned: true,
      weaponOwnership: { [weapon.id]: true },
    }))).toBe(false)
  })

  it('applies hidden acquisition categories', () => {
    expect(isWeaponCollapsedBySettings(weapon, settings({
      hiddenAcquisitionCategories: ['gacha'],
    }))).toBe(true)
  })
})

describe('resolveWeaponCollapsed', () => {
  it('lets the explicit override win', () => {
    expect(resolveWeaponCollapsed('collapse', false)).toBe(true)
    expect(resolveWeaponCollapsed('expand', true)).toBe(false)
    expect(resolveWeaponCollapsed(undefined, true)).toBe(true)
    expect(resolveWeaponCollapsed(undefined, false)).toBe(false)
  })

  it('clears an override when the switch returns to the settings default', () => {
    expect(nextWeaponCollapseOverride(false, false)).toBeNull()
    expect(nextWeaponCollapseOverride(true, true)).toBeNull()
    expect(nextWeaponCollapseOverride(true, false)).toBe('collapse')
    expect(nextWeaponCollapseOverride(false, true)).toBe('expand')
  })
})
