import { expect, it } from 'vitest'
import { UNSUPPORTED_WEAPON_STAT } from '../../src/types/matrix'
import {
  hasResolvableForesightSlots,
  resolveForesightWeaponStats,
} from './foresight-weapon-stats'

const TAG_TO_GEM = {
  attr_wisd: 'gat_passive_attr_wisd',
  attr_firedam: 'gat_passive_attr_firedam',
  tactic: 'gst_passive_tactic',
}

it('maps foresight gem tags to the three weapon slots', () => {
  const result = resolveForesightWeaponStats(
    ['wpn_attr_wisd_high', 'wpn_sp_attr_firedam_high', 'sk_wpn_sword_0027'],
    ['attr_wisd', 'attr_firedam', 'tactic'],
    TAG_TO_GEM,
  )
  expect(result.stats).toEqual({
    primaryStat: 'gat_passive_attr_wisd',
    elementalDamage: 'gat_passive_attr_firedam',
    specialAbility: 'gst_passive_tactic',
  })
  expect(result.unsupportedTags).toEqual([])
  expect(result.issues).toEqual([])
})

it('keeps an unknown tag as unsupported instead of treating it as a wildcard', () => {
  const result = resolveForesightWeaponStats(
    ['wpn_attr_wisd_high', 'wpn_sp_attr_firedam_high', 'sk_wpn_sword_0028'],
    ['attr_wisd', 'attr_firedam', 'consume'],
    TAG_TO_GEM,
  )
  expect(result.stats).toEqual({
    primaryStat: 'gat_passive_attr_wisd',
    elementalDamage: 'gat_passive_attr_firedam',
    specialAbility: UNSUPPORTED_WEAPON_STAT,
  })
  expect(result.unsupportedTags).toEqual(['consume'])
  expect(result.issues).toEqual([])
  expect(hasResolvableForesightSlots(
    ['wpn_attr_wisd_high', 'wpn_sp_attr_firedam_high', 'sk_wpn_sword_0028'],
    ['attr_wisd', 'attr_firedam', 'consume'],
  )).toBe(true)
})

it('reports structurally malformed slot data', () => {
  expect(resolveForesightWeaponStats(
    ['wpn_attr_wisd_high', 'wpn_sp_attr_firedam_high'],
    ['attr_wisd', 'attr_firedam', 'tactic'],
    TAG_TO_GEM,
  ).issues).toContain('skIds/gemTagIds 数量不一致 (2/3)')
  expect(hasResolvableForesightSlots(['future_skill'], ['attr_wisd'])).toBe(false)
  expect(hasResolvableForesightSlots(
    ['wpn_attr_wisd_high', 'wpn_attr_agi_high'],
    ['attr_wisd', 'attr_agi'],
  )).toBe(false)
})

it('turns missing slots on 4+ star weapons into unsupported instead of wildcards', () => {
  const result = resolveForesightWeaponStats(
    ['wpn_attr_wisd_high', 'sk_wpn_sword_0028'],
    ['attr_wisd', 'consume'],
    TAG_TO_GEM,
    { rarity: 6 },
  )
  expect(result.stats).toEqual({
    primaryStat: 'gat_passive_attr_wisd',
    elementalDamage: UNSUPPORTED_WEAPON_STAT,
    specialAbility: UNSUPPORTED_WEAPON_STAT,
  })
  expect(result.unsupportedTags).toEqual(expect.arrayContaining(['<missing>@elementalDamage', 'consume']))
})

it('keeps the legitimate three-star elemental null wildcard', () => {
  const result = resolveForesightWeaponStats(
    ['wpn_attr_main_low', 'sk_wpn_sword_0003'],
    ['attr_main', 'force'],
    { attr_main: 'gat_passive_attr_main', force: 'gst_passive_force' },
    { rarity: 3 },
  )
  expect(result.stats).toEqual({
    primaryStat: 'gat_passive_attr_main',
    elementalDamage: null,
    specialAbility: 'gst_passive_force',
  })
})
