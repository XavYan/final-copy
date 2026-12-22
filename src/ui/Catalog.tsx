import { useState } from 'preact/hooks'
import type { OutputFile, ToolInfo } from '../core/types'
import { toolHref } from '../router'
import { groups } from '../tools/info'
import { searchTools } from '../tools/search'
import { Icon, icons } from './Icon'

interface Props {
  tools: readonly ToolInfo[]
  /** Resultados de la herramienta anterior, con los que se quiere seguir. */
  waiting: readonly OutputFile[]
  onDiscard(): void
}

export function Catalog({ tools, waiting, onDiscard }: Props) {
  const [query, setQuery] = useState('')
  const found = searchTools(query, tools)
  const sections = groups
    .map((name) => ({ name, tools: found.filter((t) => t.group === name) }))
    .filter((s) => s.tools.length > 0)

  return (
    <>
      <header class="hero">
        <div class="hero-text">
          <p class="brand">
            <span class="logo" aria-hidden="true">FC</span>
            Final Copy
          </p>
          <h1 tabIndex={-1}>
            {waiting.length === 0
              ? '¿Qué quieres hacer con tu PDF?'
              : `¿Qué quieres hacer con ${waiting.length === 1 ? waiting[0]!.name : `estos ${waiting.length} archivos`}?`}
          </h1>
          {waiting.length > 0 && (
            <button type="button" class="on-petrol" onClick={onDiscard}>
              Empezar con otro archivo
            </button>
          )}
          <label class="search">
            <Icon path={icons.search} size={20} />
            <input
              type="search"
              placeholder="Buscar herramienta"
              aria-label="Buscar herramienta"
              value={query}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
          </label>
          <p class="privacy">
            <Icon path={icons.lock} size={18} />
            Tus archivos no salen de este dispositivo
          </p>
        </div>
        <div class="sheets" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </header>
      <main class="catalog">
        {sections.map((section) => (
          <section key={section.name} aria-labelledby={`grupo-${section.name}`}>
            <h2 id={`grupo-${section.name}`}>{section.name}</h2>
            <ul>
              {section.tools.map((tool) => (
                <li key={tool.id}>
                  <a href={toolHref(tool.id)}>
                    <Icon path={tool.icon} size={22} />
                    {tool.name}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <p class="empty" role="status">
        {found.length === 0 && 'Ninguna herramienta coincide con tu búsqueda'}
      </p>
    </>
  )
}
