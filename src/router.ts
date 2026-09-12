export type RouteId =
  | 'landing'
  | 'login'
  | 'register'
  | 'character-create'
  | 'prologue'
  | 'attributions'
  | 'game'
  | 'admin'
  | 'admin-map-editor'
  | 'admin-item-editor'
  | 'admin-monster-editor'
  | 'admin-shop-editor'
  | 'admin-npc-editor'
  | 'admin-quest-editor'
  | 'admin-encounter-editor'

type RouteHandler = (params: URLSearchParams) => void

const routes = new Map<RouteId, RouteHandler>()

export function onRoute(id: RouteId, handler: RouteHandler): void {
  routes.set(id, handler)
}

function parseHash(): { id: RouteId; params: URLSearchParams } {
  const hash = window.location.hash.replace(/^#\/?/, '')
  const [path, query = ''] = hash.split('?')
  const id = (path || 'landing') as RouteId
  return { id, params: new URLSearchParams(query) }
}

export function navigate(id: RouteId, params?: Record<string, string>): void {
  const search = params ? `?${new URLSearchParams(params).toString()}` : ''
  window.location.hash = `#/${id}${search}`
}

export function startRouter(): void {
  const run = () => {
    const { id, params } = parseHash()
    const handler = routes.get(id) ?? routes.get('landing')
    handler?.(params)
  }

  window.addEventListener('hashchange', run)
  run()
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
