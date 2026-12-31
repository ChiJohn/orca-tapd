import type { TapdItem, TapdKind } from './types'

export interface TapdGroup {
  key: string
  workspaceName: string
  iterationId: string | null
  iterationName: string | null
  items: TapdItem[]
}

export const KIND_LABELS: Record<TapdKind, string> = { story: '需求', bug: '缺陷', task: '任务' }

export function groupItems(items: TapdItem[]): TapdGroup[] {
  const groups = new Map<string, TapdGroup>()
  for (const item of items) {
    const key = `${item.workspaceId}|${item.iterationId ?? ''}`
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        workspaceName: item.workspaceName,
        iterationId: item.iterationId,
        iterationName: item.iterationName,
        items: []
      }
      groups.set(key, group)
    }
    group.items.push(item)
  }
  return [...groups.values()]
}

export function filterItems(
  items: TapdItem[],
  filters: { workspace: string; kinds: TapdKind[]; statusLabel: string; search: string }
): TapdItem[] {
  const q = filters.search.trim().toLowerCase()
  const kinds = new Set(filters.kinds)
  return items.filter(
    (item) =>
      (filters.workspace === 'all' || item.workspaceId === filters.workspace) &&
      kinds.has(item.kind) &&
      (filters.statusLabel === 'all' || item.statusLabel === filters.statusLabel) &&
      (!q || item.title.toLowerCase().includes(q) || item.id.includes(q))
  )
}
