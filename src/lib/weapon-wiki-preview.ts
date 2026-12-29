import { plainWikiPreviewText, plainWikiPreviewValue } from '@/components/shared/planner-wiki-preview'
import { weapons } from '@/data/weapons'
import { wikiWeaponPlannerPreviews } from '@/generated/data/wiki/planner-previews'
import { getGameI18nCatalog } from '@/lib/game-i18n-catalogs'
import { wikiTextKey } from '@/lib/wiki-i18n'
import type {
  WikiLocale,
  WikiPlannerValueRange,
  WikiWeaponPlannerPreview,
} from '@/types/wiki'
import { isUnsupportedWeaponStat } from '@/types/matrix'

const EMPTY_PREVIEW_VALUE = { levelOne: '—', maxLevel: '—' } as const
type TextResolver = (weaponId: string, skillId: string, level: number) => string
const SLOT_SKILL_PREFIXES = ['wpn_attr_', 'wpn_sp_attr_', 'sk_wpn_'] as const

/** 用 skillId 前缀对齐槽位，不能依赖 stats 数组的“非空槽位顺序”。 */
export function findWeaponSlotPreviewStat(
  preview: WikiWeaponPlannerPreview | undefined,
  slotIndex: number,
): WikiPlannerValueRange | undefined {
  const prefix = SLOT_SKILL_PREFIXES[slotIndex]
  if (!prefix) return undefined
  return preview?.stats.find((stat) => stat.levelOne.skillId.startsWith(prefix))
}

export function getWeaponWikiPreview(
  weaponId: string | undefined,
  locale: WikiLocale,
  resolveText?: TextResolver,
) {
  const preview = weaponId ? wikiWeaponPlannerPreviews[weaponId] : undefined
  const weapon = weaponId ? weapons.find((entry) => entry.id === weaponId) : undefined
  const slots = weapon ? [weapon.primaryStat, weapon.elementalDamage, weapon.specialAbility] : [null, null, null]
  const catalog = getGameI18nCatalog(locale, 'wikiData')
  const resolve = (skillId: string, level: number) => resolveText?.(weaponId ?? '', skillId, level)
    ?? catalog[wikiTextKey('weapon', weaponId ?? '', 'skill', skillId, 'level', level)]
    ?? '—'

  return {
    levelOneLabel: preview?.stats[0]?.levelOneLabel,
    maxLevelLabel: preview?.stats[0]?.maxLevelLabel,
    values: slots.map((slot, slotIndex) => {
      if (slot === null || isUnsupportedWeaponStat(slot)) return EMPTY_PREVIEW_VALUE
      const range = findWeaponSlotPreviewStat(preview, slotIndex)
      if (!range) return EMPTY_PREVIEW_VALUE
      const levelOne = resolve(range.levelOne.skillId, range.levelOne.level)
      const maxLevel = resolve(range.maxLevel.skillId, range.maxLevel.level)
      const format = slotIndex < 2 ? plainWikiPreviewValue : plainWikiPreviewText
      return { levelOne: format(levelOne), maxLevel: format(maxLevel) }
    }),
    // 前瞻条目尚未生成 Wiki 记录；卡片层也有同样保护，这里再兜一层，
    // 避免其它调用方拿到会 404 的链接。
    wikiHref: weaponId?.startsWith('wpn_') && weapon?.source !== 'preview'
      ? `/${locale}/wiki/weapons/${weaponId}`
      : undefined,
  }
}
