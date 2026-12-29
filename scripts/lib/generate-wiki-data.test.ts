import { expect, it } from 'vitest'
import {
  buildPlannerWikiPreviews,
  buildWikiGlossary,
  collectExcludedWikiWeaponIds,
  excludeWikiWeapons,
  mergeAttributeMapLabels,
  selectUnlistedWeaponIds,
} from './generate-wiki-data'
import { wikiEquipmentPlannerPreviews } from '../../src/generated/data/wiki/planner-previews'
import attributes from '../../src/generated/data/wiki/enums.json'
import equipStatsEn from '../../src/generated/i18n/equipStats/en.json'
import equipStatsJa from '../../src/generated/i18n/equipStats/ja.json'
import equipStatsZhCN from '../../src/generated/i18n/equipStats/zh-CN.json'
import equipStatsZhTW from '../../src/generated/i18n/equipStats/zh-TW.json'
import type { ItemWikiData } from './build-item-wiki'

it('merges complete four-locale attribute maps for attributes absent from display config', () => {
  const labels = mergeAttributeMapLabels({
    'zh-CN': { '25': '物理异常伤害系数', '55': '超域伤害加成', '90': '普攻起始距离' },
    en: { '25': 'Physical Anomaly Damage Multiplier', '55': 'Ether Damage Bonus', '90': 'Basic Attack Start Distance' },
    ja: { '25': '物理異常ダメージ係数', '55': '超域ダメージ加算', '90': '通常攻撃開始距離' },
    'zh-TW': { '25': '物理異常傷害係數', '55': '超域傷害加成', '90': '普攻起始距離' },
  })

  expect(labels['25']).toEqual({
    'zh-CN': '物理异常伤害系数',
    en: 'Physical Anomaly Damage Multiplier',
    ja: '物理異常ダメージ係数',
    'zh-TW': '物理異常傷害係數',
  })
  expect(Object.keys(labels)).toEqual(['25', '55', '90'])
})

it('builds localized glossary terms from the upstream hyperlink table', () => {
  const glossary = buildWikiGlossary({
    'ba.consume': {
      name: { id: 'term_name' },
      desc: { id: 'term_desc' },
      richTextId: 'ba.key',
    },
  }, {
    'zh-CN': { term_name: '消耗', term_desc: '移除状态。' },
    en: { term_name: 'Consume', term_desc: 'Removes the status.' },
    ja: { term_name: '消費', term_desc: '状態を解除する。' },
    'zh-TW': { term_name: '消耗', term_desc: '移除狀態。' },
  })

  expect(glossary['ba.consume']).toEqual({
    name: { 'zh-CN': '消耗', en: 'Consume', ja: '消費', 'zh-TW': '消耗' },
    description: {
      'zh-CN': '移除状态。',
      en: 'Removes the status.',
      ja: '状態を解除する。',
      'zh-TW': '移除狀態。',
    },
    styleId: 'ba.key',
  })
})

it('derives compact planner previews from Wiki detail data', () => {
  const localized = (value: string) => ({ 'zh-CN': value, en: value, ja: value, 'zh-TW': value })
  const data = {
    weaponDetails: {
      wpn_test: {
        skills: [
          { id: 'skill-test', description: localized('max'), levels: [{ level: 1, description: localized('level one') }, { level: 9, description: localized('max') }] }
        ],
      },
    },
    equipmentDetails: {
      equip_test: {
        stats: [{ attributeId: '39', values: [1, 2], displayValues: ['力量+1', '力量+2'] }],
        craftingRecipes: [{ chainId: 1, discount: 1, isDefault: true, materials: [] }],
      },
    },
  } as unknown as ItemWikiData

  expect(buildPlannerWikiPreviews(data, new Set(['wpn_test']), new Set(['equip_test']))).toMatchObject({
    weapons: { wpn_test: { stats: [{ levelOne: { skillId: 'skill-test', level: 1 }, maxLevel: { skillId: 'skill-test', level: 9 }, levelOneLabel: 'Lv.1', maxLevelLabel: 'Lv.9' }] } },
    equipment: { equip_test: { stats: [{ attributeId: '39', levelOne: '1', maxLevel: '2', levelOneLabel: '+0', maxLevelLabel: '+1' }] } },
  })
})

it('drops upstream weapons without an acquisition path that the site does not list', () => {
  const data = {
    weaponSummaries: [{ id: 'wpn_keep' }, { id: 'wpn_story' }],
    weaponDetails: { wpn_keep: { skills: [] }, wpn_story: { skills: [] } },
    equipmentSummaries: [{ id: 'equip_keep' }],
    equipmentDetails: { equip_keep: {} },
  } as unknown as ItemWikiData

  // 上游无途径 + 站点未收录 -> 剔掉; 已收录的同名条目保留 (规划器/维基必须一致)
  const weaponIds = selectUnlistedWeaponIds(['wpn_story', 'wpn_listed'], new Set(['wpn_listed']))
  expect([...weaponIds]).toEqual(['wpn_story'])

  const filtered = excludeWikiWeapons(data, weaponIds)
  expect(filtered.weaponSummaries.map((summary) => summary.id)).toEqual(['wpn_keep'])
  expect(Object.keys(filtered.weaponDetails)).toEqual(['wpn_keep'])
  // 装备维基数据不受影响
  expect(filtered.equipmentSummaries).toBe(data.equipmentSummaries)
  expect(filtered.equipmentDetails).toBe(data.equipmentDetails)
  // 没有要排除的条目时原样返回 (同步热路径)
  expect(excludeWikiWeapons(data, new Set())).toBe(data)
})

it('always excludes permanently excluded appearance variants from wiki data', () => {
  const ids = collectExcludedWikiWeaponIds(['wpn_story'], new Set())
  expect([...ids].sort()).toEqual(['wpn_story', 'wpn_sword_0021_ink'])
})

it('provides a localized label for every generated equipment preview stat', () => {
  const ids = new Set(Object.values(wikiEquipmentPlannerPreviews).flatMap((preview) => preview.stats.map((stat) => stat.attributeId)))
  const localeStats = { en: equipStatsEn, ja: equipStatsJa, 'zh-CN': equipStatsZhCN, 'zh-TW': equipStatsZhTW }
  const attributeLabels = (attributes as { attributes: Record<string, unknown> }).attributes
  for (const [locale, stats] of Object.entries(localeStats)) {
    const missing = [...ids].filter((id) => !(id in stats) && !(id in attributeLabels))
    expect(missing, `Missing equipment stat labels for ${locale}`).toEqual([])
  }
})
