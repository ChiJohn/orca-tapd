import type { TapdBatchChoice, TapdBoard, TapdComment, TapdItem, TapdTransition } from './tapd/types'

export {}

export interface TapdBoardView extends TapdBoard {
  hasToken: boolean
  tokenHint?: string
}

export interface TapdDetailView {
  item: TapdItem
  description: string
  transitions: TapdTransition[]
  comments: TapdComment[]
  dispatched: boolean
}

export interface OrcaWorkspaceOption {
  id: string
  name: string
  path: string
  branch: string | null
}

declare module 'orca' {
  interface PluginRequests {
    'tapd.board': { input: { force?: boolean; refresh?: boolean }; output: TapdBoardView }
    'tapd.detail': { input: { key: string }; output: TapdDetailView }
    'tapd.image': { input: { url: string; workspaceId: string }; output: { src: string } }
    'tapd.transition': { input: { key: string; to: string; comment?: string }; output: { ok: true } }
    'tapd.transitionOptions': { input: { keys: string[] }; output: TapdBatchChoice[] }
    'tapd.transitionBatch': {
      input: { keys: string[]; label: string; comment?: string }
      output: { succeeded: string[]; failed: { key: string; message: string }[] }
    }
    'tapd.saveToken': { input: { token: string }; output: { ok: true } }
    'tapd.clearToken': { output: { ok: true } }
    'tapd.setWorkspaceEnabled': { input: { workspaceId: string; enabled: boolean }; output: { ok: true } }
    'tapd.workspaces': { input: { tapdWorkspaceId?: string }; output: { workspaces: OrcaWorkspaceOption[]; remembered?: string } }
    'tapd.dispatch': {
      input: { key: string; workspaceId: string }
      output: { terminalId: string }
    }
  }
  interface PluginPanelEvents {
    'tapd.changed': { count: number }
  }
}
