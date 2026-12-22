import { useEffect, useRef, useState } from 'preact/hooks'
import { session } from './core/session'
import { useRoute } from './router'
import { toolInfos } from './tools/info'
import { registry } from './tools/registry'
import { Catalog } from './ui/Catalog'
import { ToolScreen } from './ui/ToolScreen'

export function App() {
  const { toolId } = useRoute()
  const info = toolInfos.find((t) => t.id === toolId)
  const tool = registry.find((t) => t.id === toolId)
  const [, refresh] = useState(0)
  const first = useRef(true)

  useEffect(() => {
    document.title = info ? `${info.name} | Final Copy` : 'Final Copy'
    // Al cambiar de pantalla, quien usa teclado o lector empieza por el título.
    if (!first.current) document.querySelector('h1')?.focus()
    first.current = false
    scrollTo(0, 0)
  }, [info])

  if (tool) return <ToolScreen key={tool.id} tool={tool} />
  if (info) {
    return (
      <main class="pending">
        <a class="back" href="#/">Volver a las herramientas</a>
        <h1 tabIndex={-1}>{info.name}</h1>
        <p>Esta herramienta aún no está disponible.</p>
      </main>
    )
  }
  const waiting = session.waiting()
  const usable = registry.filter((t) => waiting.some((file) => t.accept.includes(file.mime)))
  return (
    <Catalog
      tools={waiting.length > 0 ? toolInfos.filter((t) => usable.some((u) => u.id === t.id)) : toolInfos}
      waiting={waiting}
      onDiscard={() => {
        session.carry([])
        refresh((n) => n + 1)
        document.querySelector('h1')?.focus()
      }}
    />
  )
}
