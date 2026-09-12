import { listQuests } from '../data/quests/catalog'

export function questStageSelectOptions(includeBlank = true): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = includeBlank
    ? [{ value: '', label: '—' }]
    : []

  for (const quest of listQuests()) {
    options.push({ value: quest.id, label: `${quest.title} — started` })
    for (const stage of quest.stages) {
      options.push({
        value: `${quest.id}:${stage.id}`,
        label: `${quest.title} — ${stage.label}`,
      })
    }
    options.push({ value: `${quest.id}:done`, label: `${quest.title} — complete` })
  }

  return options
}

export function questStageSelectHtml(selected: string): string {
  return questStageSelectOptions()
    .map(
      (option) =>
        `<option value="${escapeAttr(option.value)}" ${option.value === selected ? 'selected' : ''}>${escapeAttr(option.label)}</option>`,
    )
    .join('')
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
