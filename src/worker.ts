import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { diffNew } from './tapd/seenStore'
import { TapdClient } from './tapd/tapdClient'
import { TapdService } from './tapd/tapdService'
import { loadTapdImage } from './tapd/previewImage'
import { readMcpToken } from './tapd/tokenSource'
import { toErrorInfo } from './tapd/result'
import type { TapdBoard } from './tapd/types'

const TOKEN = 'tapdToken'
const TOKEN_CLEARED = 'tokenCleared'
const DISABLED = 'disabledWorkspaces'
const SEEN = 'seenKeys'
const BOARD = 'boardCache'
const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const MCP = join(homedir(), '.cursor', 'mcp.json')

let orcaRef: OrcaWorkerApi | null = null
let tokenCache: string | undefined
let timer: ReturnType<typeof setInterval> | null = null
let boardInflight: Promise<TapdBoard & { hasToken: boolean; tokenHint?: string }> | null = null
let rateLimitedUntil = 0

function fail(error: unknown): never {
  const info = toErrorInfo(error)
  throw Object.assign(new Error(info.message), { code: info.code })
}

async function readToken(orca: OrcaWorkerApi): Promise<string | undefined> {
  if (tokenCache !== undefined) return tokenCache || undefined
  const stored = await orca.secrets.get(TOKEN)
  if (stored) {
    tokenCache = stored
    return stored
  }
  const cleared = await orca.storage.get(TOKEN_CLEARED)
  if (cleared === true) {
    tokenCache = ''
    return undefined
  }
  const imported = readMcpToken(MCP)
  if (imported) {
    await orca.secrets.set(TOKEN, imported)
    tokenCache = imported
    return imported
  }
  tokenCache = ''
  return undefined
}

async function disabledWorkspaces(orca: OrcaWorkerApi): Promise<string[]> {
  const value = await orca.storage.get(DISABLED)
  return Array.isArray(value) ? value.map(String) : []
}

async function refreshService(orca: OrcaWorkerApi): Promise<TapdService> {
  await readToken(orca)
  const disabled = await disabledWorkspaces(orca)
  return new TapdService(new TapdClient({ token: () => tokenCache || undefined }), {
    disabledWorkspaces: () => disabled
  })
}

async function updateStatus(orca: OrcaWorkerApi, count: number | null): Promise<void> {
  await orca.host.call('statusBar.update', {
    id: 'tapd-pending',
    text: count === null ? 'TAPD –' : `TAPD ${count}`,
    tone: count && count > 0 ? 'warning' : 'neutral',
    tooltip: count === null ? '尚未配置 TAPD 令牌' : `未完成 ${count}`
  })
}

async function cachedBoard(orca: OrcaWorkerApi): Promise<(TapdBoard & { hasToken: boolean }) | null> {
  const cached = await orca.storage.get(BOARD)
  if (!cached || typeof cached !== 'object' || Array.isArray(cached)) return null
  const token = await readToken(orca)
  return { ...(cached as unknown as TapdBoard), hasToken: Boolean(token) }
}

async function boardService(orca: OrcaWorkerApi): Promise<TapdService> {
  const tapd = await refreshService(orca)
  const cached = await cachedBoard(orca)
  if (cached?.items.length) tapd.remember(cached.items)
  else await tapd.board(false)
  return tapd
}

async function loadBoard(orca: OrcaWorkerApi, force = false): Promise<TapdBoard & { hasToken: boolean; tokenHint?: string }> {
  if (!force && boardInflight) return boardInflight
  const run = loadBoardNow(orca, force)
  boardInflight = run
  try {
    return await run
  } finally {
    if (boardInflight === run) boardInflight = null
  }
}

async function loadBoardNow(orca: OrcaWorkerApi, force = false): Promise<TapdBoard & { hasToken: boolean; tokenHint?: string }> {
  const token = await readToken(orca)
  if (!token) {
    await updateStatus(orca, null)
    return { hasToken: false, user: '', items: [], workspaces: [], errors: [], fetchedAt: Date.now(), tokenHint: '请先配置 TAPD 令牌' }
  }
  const tapd = await refreshService(orca)
  let board: TapdBoard
  try {
    board = await tapd.board(force)
  } catch (error) {
    if (toErrorInfo(error).code === 'TAPD_RATE_LIMIT') rateLimitedUntil = Date.now() + 60_000
    throw error
  }
  await orca.storage.set(BOARD, JSON.parse(JSON.stringify(board)))
  await updateStatus(orca, board.items.length)
  const prev = await orca.storage.get(SEEN)
  const seen = Array.isArray(prev) ? new Set(prev.map(String)) : null
  const fresh = diffNew(seen, board.items)
  await orca.storage.set(
    SEEN,
    board.items.map((item) => item.key)
  )
  if (fresh.length) {
    await orca.host.call('notifications.show', {
      title: `TAPD 有 ${fresh.length} 张新单`,
      body: fresh
        .slice(0, 3)
        .map((item) => item.title)
        .join('、')
    })
  }
  orca.panels.post('tapd.changed', { count: board.items.length })
  return { ...board, hasToken: true }
}

async function poll(orca: OrcaWorkerApi): Promise<void> {
  if (Date.now() < rateLimitedUntil) return
  try {
    await loadBoard(orca, false)
  } catch (error) {
    orca.log(`poll failed: ${toErrorInfo(error).message}`)
  }
}

async function startPoll(orca: OrcaWorkerApi): Promise<void> {
  if (timer) clearInterval(timer)
  const settings = await orca.settings.get()
  const minutes = typeof settings.pollMinutes === 'number' ? settings.pollMinutes : 15
  timer = setInterval(() => void poll(orca), Math.max(5, minutes) * 60_000)
  void poll(orca)
}

export default function activate(orca: OrcaWorkerApi): void {
  orcaRef = orca
  void startPoll(orca)
  orca.settings.onDidChange(() => void startPoll(orca))

  orca.panels.handle('tapd.board', async ({ force, refresh }) => {
    try {
      if (!force) {
        const cached = await cachedBoard(orca)
        if (cached) {
          if (refresh !== false && Date.now() >= rateLimitedUntil) {
            void loadBoard(orca, false).catch((error) => orca.log(`refresh failed: ${toErrorInfo(error).message}`))
          }
          return cached
        }
      }
      return await loadBoard(orca, Boolean(force))
    } catch (error) {
      fail(error)
    }
  })

  orca.panels.handle('tapd.detail', async ({ key }) => {
    try {
      const tapd = await boardService(orca)
      const detail = await tapd.detail(key)
      const dispatched = (await orca.storage.get(`dispatched:${key}`)) === true
      return { ...detail, dispatched }
    } catch (error) {
      fail(error)
    }
  })

  orca.panels.handle('tapd.image', async ({ url, workspaceId }) => {
    try {
      const token = await readToken(orca)
      if (!token) fail(Object.assign(new Error('请先配置 TAPD 令牌'), { code: 'TAPD_TOKEN_MISSING' }))
      const image = await loadTapdImage({ pageUrl: url, workspaceId, token })
      const ext = image.mime.split('/')[1] || 'png'
      const name = `${createHash('sha1').update(url).digest('hex')}.${ext === 'jpeg' ? 'jpg' : ext}`
      const dir = join(PLUGIN_ROOT, '.orca', 'tapd-images')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, name), Buffer.from(image.base64, 'base64'))
      return { src: `.orca/tapd-images/${name}` }
    } catch (error) {
      fail(error)
    }
  })

  orca.panels.handle('tapd.transition', async ({ key, to, comment }) => {
    try {
      const tapd = await boardService(orca)
      await tapd.transition(key, to, comment)
      await loadBoard(orca, true)
      return { ok: true as const }
    } catch (error) {
      fail(error)
    }
  })

  orca.panels.handle('tapd.transitionOptions', async ({ keys }) => {
    try {
      const tapd = await boardService(orca)
      return await tapd.transitionOptions(keys)
    } catch (error) {
      fail(error)
    }
  })

  orca.panels.handle('tapd.transitionBatch', async ({ keys, label, comment }) => {
    try {
      const tapd = await boardService(orca)
      const choice = (await tapd.transitionOptions(keys)).find((item) => item.label === label)
      if (!choice) fail(Object.assign(new Error('没有可改到该状态的单'), { code: 'TAPD_TRANSITION_NOT_ALLOWED' }))
      const succeeded: string[] = []
      const failed: { key: string; message: string }[] = []
      for (const target of choice.targets) {
        try {
          await tapd.transition(target.key, target.to, comment)
          succeeded.push(target.key)
        } catch (error) {
          failed.push({ key: target.key, message: toErrorInfo(error).message })
        }
      }
      await loadBoard(orca, true)
      return { succeeded, failed }
    } catch (error) {
      fail(error)
    }
  })

  orca.panels.handle('tapd.saveToken', async ({ token }) => {
    const value = token.trim()
    if (!value) fail(Object.assign(new Error('令牌不能为空'), { code: 'TAPD_TOKEN_MISSING' }))
    await orca.secrets.set(TOKEN, value)
    await orca.storage.set(TOKEN_CLEARED, false)
    tokenCache = value
    await loadBoard(orca, true)
    return { ok: true as const }
  })

  orca.panels.handle('tapd.clearToken', async () => {
    await orca.secrets.delete(TOKEN)
    await orca.storage.set(TOKEN_CLEARED, true)
    tokenCache = ''
    await orca.storage.delete(BOARD)
    await updateStatus(orca, null)
    return { ok: true as const }
  })

  orca.panels.handle('tapd.setWorkspaceEnabled', async ({ workspaceId, enabled }) => {
    const current = new Set(await disabledWorkspaces(orca))
    if (enabled) current.delete(workspaceId)
    else current.add(workspaceId)
    await orca.storage.set(DISABLED, [...current])
    await loadBoard(orca, true)
    return { ok: true as const }
  })

  orca.panels.handle('tapd.workspaces', async (input) => {
    const tapdWorkspaceId = input?.tapdWorkspaceId
    const listed = await orca.host.call('workspace.list')
    const workspaces = listed.workspaces.map((item) => ({
      id: item.id,
      name: item.name,
      path: item.path,
      branch: item.branch
    }))
    const remembered = tapdWorkspaceId ? await orca.storage.get(`dispatchTarget:${tapdWorkspaceId}`) : null
    return typeof remembered === 'string' ? { workspaces, remembered } : { workspaces }
  })

  orca.panels.handle('tapd.dispatch', async ({ key, workspaceId }) => {
    try {
      if ((await orca.storage.get(`dispatched:${key}`)) === true) {
        fail(Object.assign(new Error('这张单已经派过'), { code: 'TAPD_ALREADY_DISPATCHED' }))
      }
      const tapd = await boardService(orca)
      const detail = await tapd.detail(key)
      const settings = await orca.settings.get()
      const agent = typeof settings.dispatchAgent === 'string' && settings.dispatchAgent.trim() ? settings.dispatchAgent.trim() : 'claude'
      const kind = detail.item.kind === 'story' ? '需求' : detail.item.kind === 'bug' ? '缺陷' : '任务'
      const prompt = [
        `请处理这张 TAPD ${kind}。`,
        `单号：${detail.item.id}`,
        `标题：${detail.item.title}`,
        `链接：${detail.item.url}`,
        `状态：${detail.item.statusLabel}`,
        detail.item.priority ? `优先级：${detail.item.priority}` : '',
        '',
        detail.description.slice(0, 1500),
        '',
        '先只读排查，给出根因和修复方案；不要直接改生产数据。'
      ]
        .filter(Boolean)
        .join('\n')
      const launched = await orca.host.call('agent.launch', { workspaceId, agent, prompt })
      await orca.storage.set(`dispatched:${key}`, true)
      await orca.storage.set(`dispatchTarget:${detail.item.workspaceId}`, workspaceId)
      return { terminalId: launched.terminalId }
    } catch (error) {
      fail(error)
    }
  })
}

export function deactivate(): void {
  if (timer) clearInterval(timer)
  timer = null
  orcaRef = null
}
