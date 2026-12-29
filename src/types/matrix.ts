import type { WeaponAcquisitionSource } from './weapon-acquisition'

/**
 * 上游尚未开放/站点尚未适配/无法解析的词条。
 *
 * 与 `null` 不同：`null` 表示这个槽位本来就不限制（三星武器/自定义武器），
 * 仍然可以参与刷取；这个值表示武器暂不可刷取，只是保留展示。
 */
export const UNSUPPORTED_WEAPON_STAT = '__unsupported__' as const

export function isUnsupportedWeaponStat(
  value: string | null | undefined,
): value is typeof UNSUPPORTED_WEAPON_STAT {
  return value === UNSUPPORTED_WEAPON_STAT
}

export interface Weapon {
  id: string
  /**
   * 游戏内 ItemTable.iconId，用于获取图标资源。
   * 与 id 不同时表示游戏原始资源交叉指向（如 wpn_funnel_0008/0010）。
   * 缺失时回退到 id。同步脚本会自动检测/补充/纠正该字段。
   */
  iconId?: string
  name: string
  rarity: 3 | 4 | 5 | 6
  type: string
  /**
   * null means this slot places no constraint on a dungeon roll.
   * UNSUPPORTED_WEAPON_STAT means the current game version has not opened this stat yet.
   */
  primaryStat: string | null
  /** See primaryStat; unsupported slot makes the whole weapon unfarmable. */
  elementalDamage: string | null
  /** See primaryStat; unsupported slot makes the whole weapon unfarmable. */
  specialAbility: string | null
  chars: string[]
  /** 'game' = from game client asset unpacking; 'preview' = from official pre-release announcements. */
  /** Official in-game acquisition categories and source records, generated from AKEData. */
  acquisitionSources?: WeaponAcquisitionSource[]
  source?: 'game' | 'preview'
}

export interface Dungeon {
  id: string
  name: string
  s1Pool: string[]
  s2Pool: string[]
  s3Pool: string[]
}

export const PRIMARY_STATS = [
  '力量提升',
  '敏捷提升',
  '智识提升',
  '意志提升',
  '主能力提升',
] as const

export type PrimaryStat = (typeof PRIMARY_STATS)[number]
