import { expect, it } from 'vitest'
import { UNSUPPORTED_WEAPON_STAT } from '@/types/matrix'
import type { Weapon } from '@/types/matrix'
import {
  weaponHasUnsupportedStat,
  weaponMatchesS1,
  weaponStatLabel,
} from './weapon-stats'

const translate = (key: string) => key

const weapon: Weapon = {
  id: 'wpn_test',
  name: '测试武器',
  rarity: 6,
  type: '单手剑',
  primaryStat: 'gat_passive_attr_agi',
  elementalDamage: 'gat_passive_attr_crirate',
  specialAbility: UNSUPPORTED_WEAPON_STAT,
  chars: [],
}

it('labels unsupported stats as unknown instead of any', () => {
  expect(weaponStatLabel(UNSUPPORTED_WEAPON_STAT, translate)).toBe('essence.unsupportedAttribute')
  expect(weaponStatLabel(null, translate)).toBe('essence.anyAttribute')
  expect(weaponStatLabel('gst_passive_crit', translate)).toBe('weaponStats.gst_passive_crit')
})

it('marks a weapon as unfarmable when any stat is unsupported', () => {
  expect(weaponHasUnsupportedStat(weapon)).toBe(true)
  expect(weaponHasUnsupportedStat({ ...weapon, specialAbility: 'gst_passive_crit' })).toBe(false)
})

it('does not treat an unsupported primary stat as an S1 wildcard', () => {
  expect(weaponMatchesS1({ ...weapon, specialAbility: 'gst_passive_crit' }, ['gat_passive_attr_agi'])).toBe(true)
  expect(weaponMatchesS1({ ...weapon, primaryStat: UNSUPPORTED_WEAPON_STAT }, ['gat_passive_attr_agi'])).toBe(false)
  expect(weaponMatchesS1({ ...weapon, primaryStat: null }, ['gat_passive_attr_agi'])).toBe(true)
})
