import { isUnsupportedWeaponStat, type Weapon } from '@/types/matrix'

export type WeaponStatKey = 'primaryStat' | 'elementalDamage' | 'specialAbility'

export const WILDCARD_SELECT_VALUE = '__wildcard__'

export function weaponStatLabel(
  value: string | null,
  translate: (key: string) => string,
): string {
  if (isUnsupportedWeaponStat(value)) return translate('essence.unsupportedAttribute')
  return value === null ? translate('essence.anyAttribute') : translate(`weaponStats.${value}`)
}

/** 任意槽位是“当前版本未开放词条”时，这把武器不能参与刷取。 */
export function weaponHasUnsupportedStat(
  weapon: Pick<Weapon, 'primaryStat' | 'elementalDamage' | 'specialAbility'>,
): boolean {
  return [weapon.primaryStat, weapon.elementalDamage, weapon.specialAbility]
    .some(isUnsupportedWeaponStat)
}

export function weaponStatSelectValue(value: string | null): string {
  return value ?? WILDCARD_SELECT_VALUE
}

export function weaponStatFromSelect(value: string): string | null {
  return value === WILDCARD_SELECT_VALUE ? null : value
}

export function weaponMatchesS1(weapon: Weapon, selectedS1: readonly string[]): boolean {
  if (isUnsupportedWeaponStat(weapon.primaryStat)) return false
  return weapon.primaryStat === null || selectedS1.includes(weapon.primaryStat)
}
