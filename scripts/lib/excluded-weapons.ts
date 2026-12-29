/**
 * 永久不收录的武器。
 *
 * 这类条目不是“暂时没数据”，而是设计上就不应该进入站点：
 * 例如 `wpn_sword_0021_ink` 只是 `wpn_sword_0021` 的外观变体，
 * 没有独立获取途径。所有同步/校验/生成阶段都应静默跳过它们。
 */
export const PERMANENTLY_EXCLUDED_WEAPON_REASONS = {
  wpn_sword_0021_ink: 'wpn_sword_0021 的外观变体，无独立获取途径，站点不收录',
} as const satisfies Record<string, string>

export const permanentlyExcludedWeaponIds: ReadonlySet<string> = new Set(
  Object.keys(PERMANENTLY_EXCLUDED_WEAPON_REASONS),
)

export function isPermanentlyExcludedWeapon(weaponId: string): boolean {
  return permanentlyExcludedWeaponIds.has(weaponId)
}
