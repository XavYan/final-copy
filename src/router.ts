import { useEffect, useState } from 'preact/hooks'
import { toolInfos } from './tools/info'

export function toolHref(id: string): string {
  return `#/${id}`
}

export function parseRoute(hash: string): { toolId: string | null } {
  const id = hash.replace(/^#\/?/, '')
  return { toolId: toolInfos.some((t) => t.id === id) ? id : null }
}

/** Herramienta que pide la dirección. Una dirección desconocida vuelve a la portada. */
export function useRoute(): { toolId: string | null } {
  const [route, setRoute] = useState(() => parseRoute(location.hash))
  useEffect(() => {
    const sync = () => {
      const next = parseRoute(location.hash)
      if (!next.toolId && !['', '#', '#/'].includes(location.hash)) history.replaceState(null, '', '#/')
      setRoute(next)
    }
    sync()
    addEventListener('hashchange', sync)
    return () => removeEventListener('hashchange', sync)
  }, [])
  return route
}
