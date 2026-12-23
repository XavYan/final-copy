import { expect, test } from 'vitest'
import { toolInfos } from './info'
import { registry } from './registry'

test('la portada enseña exactamente las herramientas que se pueden usar', () => {
  expect(registry.map((tool) => tool.id)).toEqual(toolInfos.map((info) => info.id))
})
