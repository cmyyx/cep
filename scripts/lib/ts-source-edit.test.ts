import { expect, it } from 'vitest'
import {
  ensureSeparatorBefore,
  findMatchingDelimiter,
  removeTopLevelObjectsById,
} from './ts-source-edit'

it('finds the array close while ignoring brackets in strings and comments', () => {
  const content = [
    'export const weapons: Weapon[] = [',
    "  { id: 'wpn_test', name: 'right]bracket' }, // ]",
    '  /* [ nested */',
    ']',
    '',
  ].join('\n')
  const open = content.indexOf('= [') + 2
  expect(findMatchingDelimiter(content, open)).toBe(content.lastIndexOf(']'))
})

it('inserts a separator before a trailing comment instead of appending inside it', () => {
  const content = [
    'export const weapons: Weapon[] = [',
    '  { id: "wpn_test" } // no comma',
    ']',
    '',
  ].join('\n')
  const open = content.indexOf('= [') + 2
  const close = content.lastIndexOf(']')
  const result = ensureSeparatorBefore(content, open, close)
  expect(result.delta).toBe(1)
  expect(result.content).toContain('{ id: "wpn_test" }, // no comma')
  expect(result.content).not.toContain(',// no comma')
})

it('removes complete multiline top-level objects and keeps their siblings', () => {
  const content = [
    'export const weapons: Weapon[] = [',
    '  {',
    "    id: 'wpn_drop',",
    "    name: '待移除',",
    '  },',
    "  { id: 'wpn_keep' },",
    ']',
    '',
  ].join('\n')
  const result = removeTopLevelObjectsById(
    content,
    'export const weapons: Weapon[] = [',
    new Set(['wpn_drop']),
  )
  expect(result).not.toContain('wpn_drop')
  expect(result).not.toContain('待移除')
  expect(result).toContain("id: 'wpn_keep'")
  expect(result).toContain('export const weapons: Weapon[] = [')
})

it('reads the top-level id from code, not comments or nested properties', () => {
  const content = [
    'export const weapons: Weapon[] = [',
    '  {',
    "    // old id: 'wpn_drop',",
    "    id: 'wpn_keep',",
    "    meta: { id: 'wpn_nested' },",
    '  },',
    "  { id: 'wpn_drop' },",
    ']',
    '',
  ].join('\n')
  const result = removeTopLevelObjectsById(
    content,
    'export const weapons: Weapon[] = [',
    new Set(['wpn_drop']),
  )
  expect(result).toContain("id: 'wpn_keep'")
  expect(result).toContain("meta: { id: 'wpn_nested' }")
  expect(result).not.toContain("  { id: 'wpn_drop' },")
})
