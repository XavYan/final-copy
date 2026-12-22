import { expect, test } from 'vitest'
import { parseRoute, toolHref } from './router'

test('la dirección de una herramienta lleva a ella', () => {
  expect(toolHref('unir-pdf')).toBe('#/unir-pdf')
  expect(parseRoute('#/unir-pdf')).toEqual({ toolId: 'unir-pdf' })
})

test('lo desconocido lleva a la portada', () => {
  expect(parseRoute('')).toEqual({ toolId: null })
  expect(parseRoute('#/')).toEqual({ toolId: null })
  expect(parseRoute('#/no-existe')).toEqual({ toolId: null })
})
