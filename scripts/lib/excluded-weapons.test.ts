import { expect, it } from 'vitest'
import {
  isPermanentlyExcludedWeapon,
  permanentlyExcludedWeaponIds,
} from './excluded-weapons'

it('keeps the known appearance variant permanently out of the site', () => {
  expect(isPermanentlyExcludedWeapon('wpn_sword_0021_ink')).toBe(true)
  expect(isPermanentlyExcludedWeapon('wpn_sword_0021')).toBe(false)
  expect([...permanentlyExcludedWeaponIds]).toEqual(['wpn_sword_0021_ink'])
})
