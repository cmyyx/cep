import { UNSUPPORTED_WEAPON_STAT } from '../../src/types/matrix'

export type ForesightWeaponStatSlot = 'primaryStat' | 'elementalDamage' | 'specialAbility'

export type ForesightWeaponStatSlots = Record<ForesightWeaponStatSlot, string | null>

export interface ForesightWeaponStatResolution {
  stats: ForesightWeaponStatSlots
  /** 无法从 GemTable 解析的词条标签（槽位已经写入 UNSUPPORTED_WEAPON_STAT） */
  unsupportedTags: string[]
  /** 结构错误：未知技能槽、重复技能槽、数组长度不一致等 */
  issues: string[]
}

/** 前瞻武器的 skIds 与三个词条槽位一一对应。 */
export function foresightSkillSlot(skillId: string): ForesightWeaponStatSlot | null {
  if (skillId.startsWith('wpn_attr_')) return 'primaryStat'
  if (skillId.startsWith('wpn_sp_attr_')) return 'elementalDamage'
  if (skillId.startsWith('sk_wpn_')) return 'specialAbility'
  return null
}

/** 有稳定的三个槽位、可以安全生成武器条目时返回 true。 */
export function hasResolvableForesightSlots(
  skillIds: readonly string[],
  gemTagIds: readonly string[],
): boolean {
  if (skillIds.length === 0 || skillIds.length !== gemTagIds.length) return false
  const slots = skillIds.map(foresightSkillSlot)
  if (slots.some((slot) => slot === null)) return false
  return new Set(slots).size === slots.length
}

/**
 * 把前瞻表的 `gemTagIds` 解析成站点武器字段。
 *
 * 没出现在 GemTable 的标签（例如当前版本的 `consume`）不是“任意属性”，
 * 而是上游尚未开放的词条：写入 UNSUPPORTED_WEAPON_STAT，后续展示属性但禁止刷取。
 */
export function resolveForesightWeaponStats(
  skillIds: readonly string[],
  gemTagIds: readonly string[],
  tagToGem: Readonly<Record<string, string>>,
  options: { rarity?: number | null } = {},
): ForesightWeaponStatResolution {
  const stats: ForesightWeaponStatSlots = {
    primaryStat: null,
    elementalDamage: null,
    specialAbility: null,
  }
  const unsupportedTags: string[] = []
  const issues: string[] = []

  if (skillIds.length !== gemTagIds.length) {
    issues.push(`skIds/gemTagIds 数量不一致 (${skillIds.length}/${gemTagIds.length})`)
  }

  skillIds.forEach((skillId, index) => {
    const slot = foresightSkillSlot(skillId)
    if (!slot) {
      issues.push(`无法识别的技能槽: ${skillId}`)
      return
    }
    if (stats[slot] !== null) {
      issues.push(`同一技能槽出现多次: ${skillId}`)
      return
    }
    const tag = gemTagIds[index]
    if (tag === undefined) {
      stats[slot] = UNSUPPORTED_WEAPON_STAT
      unsupportedTags.push(`<missing>@${slot}`)
      return
    }
    const gemId = tagToGem[tag]
    if (gemId) {
      const expectedPrefix = slot === 'specialAbility' ? 'gst_passive_' : 'gat_passive_attr_'
      if (!gemId.startsWith(expectedPrefix)) {
        issues.push(`词条类型与槽位不匹配: ${skillId} <- ${gemId}`)
        stats[slot] = UNSUPPORTED_WEAPON_STAT
        unsupportedTags.push(tag)
        return
      }
      stats[slot] = gemId
    } else {
      stats[slot] = UNSUPPORTED_WEAPON_STAT
      unsupportedTags.push(tag)
    }
  })

  const requiredSlots: ForesightWeaponStatSlot[] =
    options.rarity !== null && options.rarity !== undefined && options.rarity >= 4
      ? ['primaryStat', 'elementalDamage', 'specialAbility']
      : options.rarity === 3
        ? ['primaryStat', 'specialAbility']
        : []
  for (const slot of requiredSlots) {
    if (stats[slot] === null) {
      stats[slot] = UNSUPPORTED_WEAPON_STAT
      unsupportedTags.push(`<missing>@${slot}`)
    }
  }

  return { stats, unsupportedTags, issues }
}
