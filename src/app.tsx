import { useEffect } from 'preact/hooks'
import { useRoute } from './router'
import { toolInfos } from './tools/info'
import { Catalog } from './ui/Catalog'

export function App() {
  const { toolId } = useRoute()
  const tool = toolInfos.find((t) => t.id === toolId)

  useEffect(() => {
    document.title = tool ? `${tool.name} | Final Copy` : 'Final Copy'
  }, [tool])

  if (!tool) return <Catalog tools={toolInfos} />
  return (
    <main class="pending">
      <a class="back" href="#/">Volver a las herramientas</a>
      <h1>{tool.name}</h1>
      <p>Esta herramienta aún no está disponible.</p>
    </main>
  )
}
