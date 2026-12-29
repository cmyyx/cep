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

import { sanitizeWeaponIdArray } from '@/lib/persist-sanitizer'
import { sanitizeCloudAccounts } from '@/lib/essence-accounts'
import { useEssenceSettingsStore } from '@/stores/useEssenceSettingsStore'
import { swapAccountSelection, useMatrixStore } from './useMatrixStore'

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
  useEssenceSettingsStore.getState().resetAllSettings()
  useMatrixStore.setState({ selectedWeaponIds: [] })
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

it('drops unsupported weapons from persisted and per-account selection', () => {
  expect(sanitizeWeaponIdArray(['wpn_normal', 'wpn_unsupported', 'unknown'])).toEqual(['wpn_normal'])

  const original = useEssenceSettingsStore.getState().accounts[0]
  const activeId = original.id
  const secondId = 'acc_second'
  useEssenceSettingsStore.setState({
    accounts: [
      { ...original, selectedWeaponIds: ['wpn_normal'] },
      { ...original, id: secondId, name: '第二账号', selectedWeaponIds: ['wpn_unsupported'] },
    ],
    activeAccountId: activeId,
  })
  useMatrixStore.setState({ selectedWeaponIds: ['wpn_normal'] })

  swapAccountSelection(activeId, secondId, false)
  expect(useMatrixStore.getState().selectedWeaponIds).toEqual([])
})

it('drops unsupported weapons when writing an account selection', () => {
  const accountId = useEssenceSettingsStore.getState().accounts[0].id
  useEssenceSettingsStore.getState().setAccountSelection(accountId, ['wpn_normal', 'wpn_unsupported'])
  expect(useEssenceSettingsStore.getState().accounts[0].selectedWeaponIds).toEqual(['wpn_normal'])
})

it('drops unsupported weapons from cloud account selections', () => {
  const accounts = sanitizeCloudAccounts([{
    id: 'acc_cloud',
    name: '云端账号',
    selectedWeaponIds: ['wpn_normal', 'wpn_unsupported'],
  }])
  expect(accounts[0].selectedWeaponIds).toEqual(['wpn_normal'])
})
