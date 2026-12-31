export type TapdKind = 'story' | 'bug' | 'task'

export interface TapdItem {
  key: string
  kind: TapdKind
  id: string
  workspaceId: string
  workspaceName: string
  title: string
  status: string
  statusLabel: string
  iterationId: string | null
  iterationName: string | null
  owners: string[]
  priority: string | null
  created?: string
  modified: string
  url: string
  storyId?: string
  workitemTypeId?: string
}

export interface TapdWorkspace {
  id: string
  name: string
  enabled: boolean
}

export interface TapdBoard {
  user: string
  items: TapdItem[]
  workspaces: TapdWorkspace[]
  errors: { workspaceId: string; workspaceName: string; message: string }[]
  fetchedAt: number
}

export interface TapdTransition {
  to: string
  label: string
  blockedBy: string[]
}

export interface TapdBatchChoice {
  label: string
  targets: { key: string; to: string }[]
}

export interface TapdComment {
  id: string
  author: string
  created: string
  text: string
}

export interface AppErrorInfo {
  code: string
  message: string
  detail?: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorInfo }
