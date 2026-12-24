import { expect, test } from 'vitest'
import { type Cut, drawn, isValidCut, moved, noCut, resized } from './area'

const near = (cut: Cut, expected: Cut) => {
  for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(cut[side]).toBeCloseTo(expected[side], 9)
}

test('dibuja el área en cualquier dirección, sin salirse', () => {
  near(drawn([0.2, 0.3], [0.6, 0.9]), { left: 0.2, top: 0.3, right: 0.4, bottom: 0.1 })
  near(drawn([0.6, 0.9], [0.2, 0.3]), { left: 0.2, top: 0.3, right: 0.4, bottom: 0.1 })
  near(drawn([0.5, 0.5], [2, -1]), { left: 0.5, top: 0, right: 0, bottom: 0.5 })
})

test('un área muy pequeña crece hasta el mínimo', () => {
  near(drawn([0.5, 0.5], [0.51, 0.49]), { left: 0.5, top: 0.45, right: 0.45, bottom: 0.5 })
  near(drawn([1, 0], [1, 0]), { left: 0.95, top: 0, right: 0, bottom: 0.95 })
  near(drawn([0.02, 0.98], [0, 1]), { left: 0, top: 0.95, right: 0.95, bottom: 0 })
})

const cut = { left: 0.2, top: 0.3, right: 0.4, bottom: 0.1 }

test('al moverla conserva su tamaño y se para en los bordes', () => {
  near(moved(cut, 0.1, -0.1), { left: 0.3, top: 0.2, right: 0.3, bottom: 0.2 })
  near(moved(cut, 9, 9), { left: 0.6, top: 0.4, right: 0, bottom: 0 })
  near(moved(noCut, 0.5, 0.5), noCut)
})

test('cada esquina cambia sus dos lados y deja al menos un 5 %', () => {
  near(resized(cut, ['top', 'left'], 0.1, 0.1), { ...cut, left: 0.3, top: 0.4 })
  near(resized(cut, ['bottom', 'right'], 0.1, -0.1), { ...cut, right: 0.3, bottom: 0.2 })
  near(resized(cut, ['top', 'left'], 9, 9), { ...cut, left: 0.55, top: 0.85 })
  near(resized(cut, ['bottom', 'right'], 9, 9), { ...cut, right: 0, bottom: 0 })
})

test('un área mínima pegada al borde se puede seguir cambiando', () => {
  const small = moved(drawn([0.1, 0.1], [0.1, 0.1]), 9, 9)
  for (const corner of [['top', 'left'], ['bottom', 'right']] as const) {
    expect(isValidCut(resized(small, corner, 0.01, 0))).toBe(true)
    expect(isValidCut(resized(small, corner, -0.01, 0))).toBe(true)
  }
})

test('sabe si lo que se quita tiene sentido', () => {
  expect(isValidCut(cut)).toBe(true)
  expect(isValidCut({ ...noCut, left: 0.15, right: 0.8 })).toBe(true)
  expect(isValidCut({ ...noCut, left: 0.2, right: 0.8 })).toBe(false)
  expect(isValidCut({ ...noCut, top: Number.NaN })).toBe(false)
})
