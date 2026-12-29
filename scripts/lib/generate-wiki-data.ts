import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type {
  LocalizedText,
  WikiEntitySummary,
  WikiEnumLabels,
  WikiEquipmentPlannerPreview,
  WikiRichTextTerm,
  WikiWeaponPlannerPreview,
} from '../../src/types/wiki'
import type { CharacterWikiData } from './build-character-wiki'
import { buildItemWikiData, type ItemWikiData, type ItemWikiSource } from './build-item-wiki'
import { buildAttrShowConfigs } from './equip-stat-format'
import { parseJsonSafe } from './json-utils'
import { loadAllTextTables, SUPPORTED_LOCALES } from './stat-mapping'
import { localizeWikiText, type TextRef, type WikiTextTables } from './wiki-builder-utils'
import { collectWikiAssets, type WikiAssets } from './wiki-assets'
import { readForesightWeaponIconIds } from './generate-foresight'
import { buildPlannerGameData, writePlannerGameData, type PlannerI18nData } from './generate-planner-data'
import { rawEnumLabels, rawEquipmentDetail, rawEquipmentSummary, rawGlossary, rawWeaponDetail, rawWeaponSummary } from './raw-wiki-data'
import { buildWeaponAcquisitionData, type WeaponAcquisitionData } from './weapon-acquisition'
import { permanentlyExcludedWeaponIds } from './excluded-weapons'
import { wikiTextKey } from '../../src/lib/wiki-i18n'
import { assertSafeFileId, joinWithin } from './safe-path'

interface AttributeShowEntry {
  list?: Array<{ name?: TextRef }>
}
interface HyperlinkTextEntry {
  name?: TextRef
  desc?: TextRef
  richTextId?: string
}

export function buildWikiGlossary(
  entries: Record<string, HyperlinkTextEntry>,
  textTables: WikiTextTables
): Record<string, WikiRichTextTerm> {
  return Object.fromEntries(Object.entries(entries).map(([id, entry]) => [id, {
    name: localizeWikiText(entry.name, textTables),
    description: localizeWikiText(entry.desc, textTables),
    styleId: entry.richTextId ?? '',
  }]))
}

interface GameTextEntry {
  id?: string | number
}

const GAME_UI_TEXT_KEYS = {
  operatorLevel: 'LUA_ACTIVITY_CULTIVATION_REFUND_SERIES_1',
  equipmentAdaptation: 'ui_char_info_talent_equip_suit',
  talent: 'ui_char_info_talent_char_talent',
  attributeIncrease: 'ui_char_info_talent_attr_enhanced',
  logisticsSkill: 'ui_char_info_talent_fac_skill',
  promotion: 'ui_char_info_talent_eliterize',
  normalAttack: 'LUA_CHAR_INFO_NORMAL_ATTACK_NAME',
  battleSkill: 'LUA_CHAR_INFO_NORMAL_SKILL_NAME',
  ultimate: 'LUA_CHAR_INFO_ULTIMATE_SKILL_NAME',
  comboSkill: 'LUA_CHAR_INFO_COMBO_SKILL_NAME',
  /** Character skill panel title (干员技能). */
  operatorSkill: 'ui_char_info_talent_skill_name',
  /** Combat skill list heading (战斗技能). */
  battleSkills: 'ui_char_info_talent_skill_list',
  potential: 'ui_char_info_potential_pot',
  potentialLevel: 'LUA_POTENTIAL_LEVEL',
  mainAttribute: 'ui_char_info_full_attribute_main_attr',
  subAttribute: 'ui_char_info_full_attribute_sub_attr',
  friendship: 'ui_char_info_controller_friendship',
  abilityMatrix: 'ui_char_info_talent_title',
} as const

export type WikiI18nCatalogs = Record<keyof LocalizedText, Record<string, string>>

export function buildWikiI18nCatalogs(
  characters: CharacterWikiData,
  items: ItemWikiData,
  acquisition: WeaponAcquisitionData,
  enums: WikiEnumLabels,
  glossary: Record<string, WikiRichTextTerm>,
  plannerI18n: PlannerI18nData,
  gameTextTable: Record<string, GameTextEntry>,
  textTables: WikiTextTables
): WikiI18nCatalogs {
  const catalogs = Object.fromEntries(
    SUPPORTED_LOCALES.map((locale) => [locale, {}])
  ) as WikiI18nCatalogs
  const add = (key: string, value: LocalizedText) => {
    for (const locale of SUPPORTED_LOCALES) {
      catalogs[locale][key] = value[locale] || value['zh-CN'] || key
    }
  }
  const addRef = (key: string, ref: TextRef | undefined) => add(key, localizeWikiText(ref, textTables))


  for (const [categoryId, label] of Object.entries(acquisition.categories)) {
    add(wikiTextKey('acquisitionCategory', categoryId), label)
  }
  for (const entry of Object.values(acquisition.details)) {
    const prefix = ['acquisitionSource', entry.source.categoryId, entry.source.sourceId] as const
    add(wikiTextKey(...prefix, 'name'), entry.name)
    if (entry.description) add(wikiTextKey(...prefix, 'description'), entry.description)
  }
  for (const [group, values] of Object.entries(enums)) {
    for (const [id, value] of Object.entries(values)) add(wikiTextKey('enum', group, id), value)
  }
  for (const [semanticKey, sourceKey] of Object.entries(GAME_UI_TEXT_KEYS)) {
    addRef(wikiTextKey('ui', semanticKey), gameTextTable[sourceKey])
  }
  for (const detail of Object.values(characters.details)) {
    for (const skill of detail.skills) {
      const prefix = ['character', detail.id, 'skill', skill.id] as const
      add(wikiTextKey(...prefix, 'name'), skill.name)
      add(wikiTextKey(...prefix, 'description'), skill.description)
      for (const metric of skill.metrics) add(wikiTextKey(...prefix, 'metric', metric.id), metric.label)
      for (const variant of skill.variants ?? []) {
        const variantPrefix = ['character', detail.id, 'variant', variant.id] as const
        add(wikiTextKey(...variantPrefix, 'name'), variant.name)
        add(wikiTextKey(...variantPrefix, 'condition'), variant.condition)
        add(wikiTextKey(...variantPrefix, 'description'), variant.description)
        for (const metric of variant.metrics) add(wikiTextKey(...variantPrefix, 'metric', metric.id), metric.label)
      }
    }
    for (const talent of detail.talents) {
      add(wikiTextKey('character', detail.id, 'talent', talent.id, 'name'), talent.name)
      add(wikiTextKey('character', detail.id, 'talent', talent.id, 'description'), talent.description)
    }
    for (const node of detail.attributeNodes) {
      add(wikiTextKey('character', detail.id, 'attribute', node.id, 'name'), node.title)
      add(wikiTextKey('character', detail.id, 'attribute', node.id, 'description'), node.description)
    }
    for (const node of detail.equipmentNodes) {
      add(wikiTextKey('character', detail.id, 'equipment', node.id, 'name'), node.name)
      add(wikiTextKey('character', detail.id, 'equipment', node.id, 'description'), node.description)
    }
    for (const potential of detail.potentials) {
      add(wikiTextKey('character', detail.id, 'potential', potential.id, 'name'), potential.name)
      add(wikiTextKey('character', detail.id, 'potential', potential.id, 'description'), potential.description)
    }
    for (const voice of detail.cvNames) add(wikiTextKey('character', detail.id, 'voice', voice.language), voice.localized)
    for (const skill of detail.logisticsSkills) {
      add(wikiTextKey('character', detail.id, 'logistics', skill.id, 'name'), skill.name)
      add(wikiTextKey('character', detail.id, 'logistics', skill.id, 'description'), skill.description)
      add(wikiTextKey('character', detail.id, 'logistics', skill.id, 'unlockHint'), skill.unlockHint)
    }
  }
  for (const detail of Object.values(items.weaponDetails)) {
    for (const skill of detail.skills) {
      add(wikiTextKey('weapon', detail.id, 'skill', skill.id, 'name'), skill.name)
      add(wikiTextKey('weapon', detail.id, 'skill', skill.id, 'description'), skill.description)
      for (const level of skill.levels) add(wikiTextKey('weapon', detail.id, 'skill', skill.id, 'level', level.level), level.description)
    }
  }
  for (const equipment of items.equipmentSummaries) {
    if (equipment.suitId && equipment.suitName) add(wikiTextKey('suit', equipment.suitId), equipment.suitName)
  }
  for (const detail of Object.values(items.equipmentDetails)) {
    for (const stat of detail.stats) {
      for (const [index, value] of (stat.displayValues ?? []).entries()) {
        const displayValue = equipmentStatValue(value)
        const localizedValue = Object.fromEntries(SUPPORTED_LOCALES.map((locale) => [locale, displayValue])) as LocalizedText
        add(wikiTextKey('equipment', detail.id, 'stat', stat.attributeId, 'value', index), localizedValue)
      }
    }
    for (const effect of detail.suitEffects) {
      add(wikiTextKey('equipment', detail.id, 'effect', effect.id, 'name'), effect.name)
      add(wikiTextKey('equipment', detail.id, 'effect', effect.id, 'description'), effect.description)
    }
  }
  for (const [id, term] of Object.entries(glossary)) {
    add(wikiTextKey('glossary', id, 'name'), term.name)
    add(wikiTextKey('glossary', id, 'description'), term.description)
  }
  for (const [itemId, name] of Object.entries(plannerI18n.materialNames)) add(wikiTextKey('item', itemId), name)
  for (const dungeon of plannerI18n.dungeonNames) {
    add(wikiTextKey('dungeon', dungeon.id), dungeon.name)
    add(wikiTextKey('dungeon', dungeon.seriesId), dungeon.seriesName)
  }
  for (const [characterId, nodes] of Object.entries(plannerI18n.characterNodeNames)) {
    for (const [nodeId, name] of Object.entries(nodes)) {
      add(wikiTextKey('character', characterId, 'plannerNode', nodeId, 'name'), name)
    }
  }
  return catalogs
}

function writeWikiI18nFiles(outputDir: string, catalogs: WikiI18nCatalogs): string[] {
  const dir = join(outputDir, 'wikiData')
  mkdirSync(dir, { recursive: true })
  return SUPPORTED_LOCALES.map((locale) => {
    const path = join(dir, `${locale}.json`)
    writeFileSync(path, `${JSON.stringify(catalogs[locale], null, 2)}\n`, 'utf8')
    return path
  })
}
type AttributeMapLabels = Record<keyof LocalizedText, Record<string, string>>

export function mergeAttributeMapLabels(maps: AttributeMapLabels): Record<string, LocalizedText> {
  const ids = new Set(Object.values(maps).flatMap((map) => Object.keys(map)))
  return Object.fromEntries([...ids].sort((left, right) => Number(left) - Number(right)).map((id) => [id, {
    'zh-CN': maps['zh-CN'][id] ?? id,
    en: maps.en[id] ?? maps['zh-CN'][id] ?? id,
    ja: maps.ja[id] ?? maps['zh-CN'][id] ?? id,
    'zh-TW': maps['zh-TW'][id] ?? maps['zh-CN'][id] ?? id,
  }]))
}

function equipmentStatValue(value: string | number): string {
  const text = String(value)
  return text.includes('+') ? text.slice(text.indexOf('+') + 1) : text
}

export function buildPlannerWikiPreviews(
  itemData: ItemWikiData,
  weaponIds: ReadonlySet<string>,
  equipmentIds: ReadonlySet<string>
): {
  weapons: Record<string, WikiWeaponPlannerPreview>
  equipment: Record<string, WikiEquipmentPlannerPreview>
} {
  const weaponPreviews = Object.fromEntries(
    Object.entries(itemData.weaponDetails)
      .filter(([id]) => weaponIds.has(id))
      .map(([id, detail]) => [id, {
        stats: detail.skills.slice(0, 3).map((skill) => ({
          levelOne: { skillId: skill.id, level: skill.levels[0]?.level ?? 1 },
          maxLevel: { skillId: skill.id, level: skill.levels.at(-1)?.level ?? 1 },
          levelOneLabel: `Lv.${skill.levels[0]?.level ?? 1}`,
          maxLevelLabel: `Lv.${skill.levels.at(-1)?.level ?? 1}`,
        })),
      }])
  )
  const equipmentPreviews = Object.fromEntries(
    Object.entries(itemData.equipmentDetails)
      .filter(([id]) => equipmentIds.has(id))
      .map(([id, detail]) => [id, {
        stats: detail.stats.map((stat) => {
          const values = stat.displayValues ?? stat.values
          return {
            attributeId: stat.attributeId,
            levelOne: equipmentStatValue(values[0] ?? '—'),
            maxLevel: equipmentStatValue(values.at(-1) ?? '—'),
            levelOneLabel: '+0',
            maxLevelLabel: `+${Math.max(0, values.length - 1)}`,
          }
        }),
        craftingRecipes: detail.craftingRecipes.map((recipe) => ({
          ...recipe,
          materials: recipe.materials.map(({ itemId, count, iconId, rarity }) => ({ itemId, count, iconId, rarity })),
        })),
      }])
  )
  return { weapons: weaponPreviews, equipment: equipmentPreviews }
}

/** Read planner source ids from disk instead of the module cache —
 * sync-game-data.ts rewrites src/data/weapons.ts and src/data/equips.ts
 * earlier in the same process, and a stale import would silently drop
 * newly added entries from planner-previews.ts.
 */
function readWeaponIdsFromDisk(projectRoot: string): Set<string> {
  const content = readFileSync(join(projectRoot, 'src', 'data', 'weapons.ts'), 'utf8')
  return new Set([...content.matchAll(/\bid:\s*'([^']+)'/g)].map((match) => match[1]))
}

function readEquipIdsFromDisk(projectRoot: string): Set<string> {
  const content = readFileSync(join(projectRoot, 'src', 'data', 'equips.ts'), 'utf8')
  // RAW_EQUIPS entries carry a static equipId literal; replicate the runtime
  // uniqueId dedup (-1, -2, ...) in case a primary id repeats.
  const seen = new Map<string, number>()
  const ids = new Set<string>()
  for (const match of content.matchAll(/equipId:\s*'([^']+)'/g)) {
    const primary = match[1]
    const count = seen.get(primary) ?? 0
    seen.set(primary, count + 1)
    ids.add(count === 0 ? primary : `${primary}-${count}`)
  }
  return ids
}

function writePlannerPreviewFile(dataDir: string, itemData: ItemWikiData): string {
  const path = join(dataDir, 'wiki', 'planner-previews.ts')
  const projectRoot = resolve(dataDir, '..', '..', '..')
  const previews = buildPlannerWikiPreviews(
    itemData,
    readWeaponIdsFromDisk(projectRoot),
    readEquipIdsFromDisk(projectRoot)
  )
  writeFileSync(path, [
    '// Auto-generated by generate-wiki-data.ts during sync-game-data.',
    '// DO NOT EDIT MANUALLY.',
    "import type { WikiEquipmentPlannerPreview, WikiWeaponPlannerPreview } from '@/types/wiki'",
    '',
    `export const wikiWeaponPlannerPreviews: Record<string, WikiWeaponPlannerPreview> = ${JSON.stringify(previews.weapons, null, 2)}`,
    '',
    `export const wikiEquipmentPlannerPreviews: Record<string, WikiEquipmentPlannerPreview> = ${JSON.stringify(previews.equipment, null, 2)}`,
    '',
  ].join('\n'), 'utf8')
  return path
}

function loadAttributeMapLabels(imagedbPath: string): Record<string, LocalizedText> {
  const directories: Record<keyof LocalizedText, string> = {
    'zh-CN': 'CH',
    en: 'EN',
    ja: 'JP',
    'zh-TW': 'TC',
  }
  const maps = Object.fromEntries(Object.entries(directories).map(([locale, directory]) => {
    const path = join(imagedbPath, 'public', directory, 'maps.json')
    const data = JSON.parse(readFileSync(path, 'utf8')) as { ATTR_MAP: Record<string, string> }
    return [locale, data.ATTR_MAP]
  })) as AttributeMapLabels
  return mergeAttributeMapLabels(maps)
}


function loadTable(akedataPath: string, table: string): unknown {
  return parseJsonSafe(join(akedataPath, 'TableCfg', `${table}.json`))
}



function writeSummaryFile(
  dataDir: string,
  category: 'weapons' | 'equipment',
  entries: WikiEntitySummary[]
): string {
  const dir = join(dataDir, 'wiki')
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${category}.ts`)
  const typeName = category === 'weapons' ? 'WikiWeaponSummary' : 'WikiEquipmentSummary'
  const rawEntries = category === 'weapons'
    ? entries.filter((entry): entry is Extract<WikiEntitySummary, { category: 'weapons' }> => entry.category === 'weapons').map(rawWeaponSummary)
    : entries.filter((entry): entry is Extract<WikiEntitySummary, { category: 'equipment' }> => entry.category === 'equipment').map(rawEquipmentSummary)
  writeFileSync(
    path,
    [
      '// Auto-generated by generate-wiki-data.ts during sync-game-data.',
      '// DO NOT EDIT MANUALLY.',
      `import type { ${typeName} } from '@/types/wiki'`,
      '',
      `export const ${category === 'weapons' ? 'wikiWeapons' : 'wikiEquipment'} = ${JSON.stringify(rawEntries, null, 2)} satisfies ${typeName}[]`,
      '',
    ].join('\n'),
    'utf8',
  )
  return path
}

function writeDetailFiles(
  dataDir: string,
  category: 'weapons' | 'equipment',
  details: Record<string, unknown>
): string[] {
  const dir = join(dataDir, 'wiki', category)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  return Object.entries(details).map(([id, detail]) => {
    const path = joinWithin(dir, `${assertSafeFileId(id, 'entity id')}.json`)
    const raw = category === 'weapons' ? rawWeaponDetail(detail as ItemWikiData['weaponDetails'][string]) : rawEquipmentDetail(detail as ItemWikiData['equipmentDetails'][string])
    writeFileSync(path, `${JSON.stringify(raw, null, 2)}\n`, 'utf8')
    return path
  })
}


function buildEnums(
  akedataPath: string,
  imagedbPath: string,
  dataOutputDir: string,
  textTables: WikiTextTables,
  gameTextTable: Record<string, GameTextEntry>,
  characterEnums: WikiEnumLabels,
 ): { path: string; enums: WikiEnumLabels } {
  const fromGameText = (key: string) => localizeWikiText(gameTextTable[key], textTables)
  const enums: WikiEnumLabels = {
    ...characterEnums,
    attributes: loadAttributeMapLabels(imagedbPath),
    weaponTypes: {
      '1': fromGameText('LUA_WEAPON_TYPE_1'),
      '2': fromGameText('LUA_WEAPON_TYPE_2'),
      '3': fromGameText('LUA_WEAPON_TYPE_3'),
      '5': fromGameText('LUA_WEAPON_TYPE_5'),
      '6': fromGameText('LUA_WEAPON_TYPE_6'),
    },
    equipmentParts: {
      '0': fromGameText('LUA_WIKI_FILTER_NAME_EQUIP_PART_BODY'),
      '1': fromGameText('LUA_WIKI_FILTER_NAME_EQUIP_PART_HAND'),
      '2': fromGameText('LUA_WIKI_FILTER_NAME_EQUIP_PART_EDC'),
    },
    skillTypes: {
      '0': fromGameText('LUA_CHAR_INFO_NORMAL_ATTACK_NAME'),
      '1': fromGameText('LUA_CHAR_INFO_NORMAL_SKILL_NAME'),
      '2': fromGameText('LUA_CHAR_INFO_ULTIMATE_SKILL_NAME'),
      '3': fromGameText('LUA_CHAR_INFO_COMBO_SKILL_NAME'),
    },
  }
  const attributeTable = loadTable(
    akedataPath,
    'AttributeShowConfigTable'
  ) as Record<string, AttributeShowEntry>
  for (const [id, entry] of Object.entries(attributeTable)) {
    const ref = entry.list?.[0]?.name
    if (ref) enums.attributes[id] = localizeWikiText(ref, textTables)
  }

  const path = join(dataOutputDir, 'wiki', 'enums.json')
  writeFileSync(path, `${JSON.stringify(rawEnumLabels(enums as unknown as Record<string, Record<string, unknown>>), null, 2)}\n`, 'utf8')
  return { path, enums }
}

function writeEquipmentNameFiles(
  outputDir: string,
  summaries: ItemWikiData['equipmentSummaries']
): string[] {
  const dir = join(outputDir, 'equips')
  mkdirSync(dir, { recursive: true })
  return SUPPORTED_LOCALES.map((locale) => {
    const path = join(dir, `${locale}.json`)
    let existing: Record<string, string> = {}
    try {
      existing = JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>
    } catch {}
    for (const equipment of summaries) {
      existing[equipment.id] ??= equipment.name?.[locale] || equipment.name?.['zh-CN'] || equipment.id
    }
    writeFileSync(path, `${JSON.stringify(existing, null, 2)}\n`, 'utf8')
    return path
  })
}

/**
 * 上游一条获取途径都没有的武器 (剧情/预留变体) 站点不收录 —— 与 `weapons.ts` 的新增过滤
 * (`updateWeaponsFile`) 保持一致, 否则维基里会多出一个没有获取途径的同名页面。
 */
export function excludeSourcelessWeapons(
  items: ItemWikiData,
  sourcelessWeaponIds: ReadonlySet<string>,
): ItemWikiData {
  if (sourcelessWeaponIds.size === 0) return items
  return {
    ...items,
    weaponSummaries: items.weaponSummaries.filter((summary) => !sourcelessWeaponIds.has(summary.id)),
    weaponDetails: Object.fromEntries(
      Object.entries(items.weaponDetails).filter(([weaponId]) => !sourcelessWeaponIds.has(weaponId)),
    ),
  }
}

/**
 * 维基不收录的武器 = 上游**没有获取途径**、且站点列表 (`weapons.ts`) 里也没有的条目。
 *
 * 为什么必须减去站点列表: 上游把某个已收录武器标成无途径（例如刚实装的前瞻武器还在等途径配置）时，
 * 规划器里有它、维基里却没它，比“来源未知”更糟。前瞻武器不在 `WeaponBasicTable` 里，
 * 根本不在 sourceless 集合里，所以不受影响。
 */
export function selectUnlistedWeaponIds(
  sourcelessWeaponIds: readonly string[],
  listedWeaponIds: ReadonlySet<string>,
): Set<string> {
  return new Set(sourcelessWeaponIds.filter((weaponId) => !listedWeaponIds.has(weaponId)))
}

/** 维基需要排除的全部武器：无获取途径且未收录的条目 + 永久排除的外观变体。 */
export function collectExcludedWikiWeaponIds(
  sourcelessWeaponIds: readonly string[],
  listedWeaponIds: ReadonlySet<string>,
): Set<string> {
  return new Set([
    ...selectUnlistedWeaponIds(sourcelessWeaponIds, listedWeaponIds),
    ...permanentlyExcludedWeaponIds,
  ])
}

/**
 * 从维基数据里剔掉这些武器 (与 `weapons.ts` 的收录过滤保持一致)。
 * 入参为空时原样返回, 避免同步热路径上多复制两个对象。
 */
export function excludeWikiWeapons(
  items: ItemWikiData,
  weaponIds: ReadonlySet<string>,
): ItemWikiData {
  if (weaponIds.size === 0) return items
  return {
    ...items,
    weaponSummaries: items.weaponSummaries.filter((summary) => !weaponIds.has(summary.id)),
    weaponDetails: Object.fromEntries(
      Object.entries(items.weaponDetails).filter(([weaponId]) => !weaponIds.has(weaponId)),
    ),
  }
}

export interface WikiDataResult {
  categories: string[]
  files: string[]
  counts: Record<string, number>
  itemData: ItemWikiData
  acquisitionWarnings: string[]
  assets: WikiAssets
}
export function generateWikiData(
  akedataPath: string,
  imagedbPath: string,
  generatedI18nDir: string,
  dataOutputDir: string,
  characters: CharacterWikiData
): WikiDataResult {
  const textTables = loadAllTextTables(akedataPath)
  const gameTextTable = loadTable(akedataPath, 'TextTable') as Record<string, GameTextEntry>
  const source: ItemWikiSource = {
    itemTable: loadTable(akedataPath, 'ItemTable') as ItemWikiSource['itemTable'],
    weaponBasicTable: loadTable(akedataPath, 'WeaponBasicTable') as ItemWikiSource['weaponBasicTable'],
    weaponUpgradeTemplateTable: loadTable(akedataPath, 'WeaponUpgradeTemplateTable') as ItemWikiSource['weaponUpgradeTemplateTable'],
    weaponBreakthroughTemplateTable: loadTable(akedataPath, 'WeaponBreakThroughTemplateTable') as ItemWikiSource['weaponBreakthroughTemplateTable'],
    skillPatchTable: loadTable(akedataPath, 'SkillPatchTable') as ItemWikiSource['skillPatchTable'],
    equipTable: loadTable(akedataPath, 'EquipTable') as ItemWikiSource['equipTable'],
    equipSuitTable: loadTable(akedataPath, 'EquipSuitTable') as ItemWikiSource['equipSuitTable'],
    equipFormulaTable: loadTable(akedataPath, 'EquipFormulaTable') as ItemWikiSource['equipFormulaTable'],
    equipFormulaChainTable: loadTable(akedataPath, 'EquipFormulaChainTable') as ItemWikiSource['equipFormulaChainTable'],
    equipStatFormats: buildAttrShowConfigs(akedataPath),
    textTables,
  }
  const acquisition = buildWeaponAcquisitionData(akedataPath)
  const unlistedWeaponIds = collectExcludedWikiWeaponIds(
    acquisition.sourcelessWeaponIds,
    readWeaponIdsFromDisk(resolve(dataOutputDir, '..', '..', '..')),
  )
  const generated = excludeWikiWeapons(
    buildItemWikiData(source),
    unlistedWeaponIds,
  )
  for (const summary of generated.weaponSummaries) {
    summary.acquisitionSources = acquisition.sourcesByWeapon[summary.id] ?? []
  }
  const glossaryPath = join(dataOutputDir, 'wiki', 'rich-text.json')
  const glossary = buildWikiGlossary(
    loadTable(akedataPath, 'HyperlinkTextTable') as Record<string, HyperlinkTextEntry>,
    textTables
  )
  writeFileSync(glossaryPath, `${JSON.stringify(rawGlossary(glossary), null, 2)}\n`, 'utf8')
  // 前瞻武器不在 wiki 数据里, 但图标要先转换好, 供后续接入使用
  const extraWeaponIconIds = readForesightWeaponIconIds(akedataPath)
  const assets = collectWikiAssets({ characters, items: generated, richText: glossary }, { extraWeaponIconIds })
  const assetPath = join(dataOutputDir, 'wiki', 'assets.json')
  writeFileSync(assetPath, `${JSON.stringify(assets, null, 2)}\n`, 'utf8')
  const enumOutput = buildEnums(akedataPath, imagedbPath, dataOutputDir, textTables, gameTextTable, characters.enumLabels)
  const planner = buildPlannerGameData(akedataPath, characters, generated)
  const catalogs = buildWikiI18nCatalogs(characters, generated, acquisition, enumOutput.enums, glossary, planner.i18n, gameTextTable, textTables)
  const files = [
    writeSummaryFile(dataOutputDir, 'weapons', generated.weaponSummaries),
    writeSummaryFile(dataOutputDir, 'equipment', generated.equipmentSummaries),
    ...writeDetailFiles(dataOutputDir, 'weapons', generated.weaponDetails),
    ...writeDetailFiles(dataOutputDir, 'equipment', generated.equipmentDetails),
    writePlannerPreviewFile(dataOutputDir, generated),
    writePlannerGameData(dataOutputDir, planner.data),
    enumOutput.path,
    ...writeWikiI18nFiles(generatedI18nDir, catalogs),
    ...writeEquipmentNameFiles(generatedI18nDir, generated.equipmentSummaries),
    assetPath,
    glossaryPath,
  ]
  return {
    categories: ['weapons', 'equipment'],
    files,
    counts: {
      weapons: generated.weaponSummaries.length,
      equipment: generated.equipmentSummaries.length,
    },
    itemData: generated,
    assets,
    acquisitionWarnings: acquisition.warnings,
  }
}
