import { readFile } from 'node:fs/promises'
import { expect, type Locator, type Page } from '@playwright/test'
import { toolInfos } from '../src/tools/info'

export interface Upload {
  name: string
  mimeType: string
  buffer: Buffer
}

export const upload = (name: string, bytes: Uint8Array | string, mimeType = 'application/pdf'): Upload => ({
  name,
  mimeType,
  buffer: Buffer.from(bytes),
})

export async function choose(page: Page, ...files: Upload[]): Promise<void> {
  // Al venir de otra herramienta, por un instante sigue la pantalla de antes, y los archivos se perderían con ella.
  const tool = toolInfos.find(({ id }) => page.url().endsWith(`#/${id}`))
  if (tool) await expect(page.getByRole('heading', { level: 1 })).toHaveText(tool.name)
  await page.locator('input[type=file]').setInputFiles(files)
}

/** Pulsa el botón final y devuelve el archivo que se descarga solo. */
export async function runAndDownload(page: Page, action: Locator): Promise<{ name: string; bytes: Uint8Array }> {
  const [download] = await Promise.all([page.waitForEvent('download'), action.click()])
  const bytes = new Uint8Array(await readFile(await download.path()))
  return { name: download.suggestedFilename(), bytes }
}

/** Nada se sale de la pantalla, y todo lo que se pulsa mide al menos 44 px. */
export async function expectFits(page: Page): Promise<void> {
  const problems = await page.evaluate(() => {
    const shown = (el: Element) => el.getClientRects().length > 0 && !el.closest('.hidden-text')
    const visible = [...document.querySelectorAll('h1, h2, p, a, button, label, input, li')].filter(shown)
    const outside = visible.filter((el) => {
      const box = el.getBoundingClientRect()
      return box.left < 0 || box.right > innerWidth || (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
    })
    const small = visible.filter((el) => {
      const control = el.matches('a, button') || (el.matches('input') && !el.closest('label')) || (el.matches('label') && el.querySelector('input'))
      return control && el.getBoundingClientRect().height < 44
    })
    const root = document.documentElement
    return {
      outside: outside.map((el) => el.outerHTML),
      small: small.map((el) => el.outerHTML),
      scrolls: root.scrollWidth > root.clientWidth,
    }
  })
  expect(problems).toEqual({ outside: [], small: [], scrolls: false })
}
