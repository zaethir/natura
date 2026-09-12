export type EditorKind = 'maps' | 'items' | 'monsters' | 'encounters' | 'shops' | 'npcs' | 'quests'

const LINKS: Array<{ kind: EditorKind; id: string; label: string }> = [
  { kind: 'maps', id: 'goto-maps-btn', label: 'Maps' },
  { kind: 'items', id: 'goto-items-btn', label: 'Items' },
  { kind: 'monsters', id: 'goto-monsters-btn', label: 'Monsters' },
  { kind: 'encounters', id: 'goto-encounters-btn', label: 'Encounters' },
  { kind: 'shops', id: 'goto-shops-btn', label: 'Shops' },
  { kind: 'npcs', id: 'goto-npcs-btn', label: 'NPCs' },
  { kind: 'quests', id: 'goto-quests-btn', label: 'Quests' },
]

export function editorNavButtons(active: EditorKind): string {
  return LINKS.map((link) => {
    if (link.kind === active) {
      return `<button type="button" class="btn btn-secondary btn-small is-active" disabled>${link.label}</button>`
    }
    return `<button type="button" class="btn btn-secondary btn-small" id="${link.id}">${link.label}</button>`
  }).join('\n            ')
}
