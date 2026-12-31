import {
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  Collapsible,
  EmptyState,
  Heading,
  Image,
  Input,
  KeyValue,
  Link,
  Row,
  Select,
  Separator,
  Spinner,
  Stack,
  Text,
  Textarea,
  Toolbar,
  atom,
  host,
  plugin,
  read,
  set,
  type PanelContext,
  type Tone
} from 'orca'
import './protocol'
import { KIND_LABELS, filterItems, groupItems } from './tapd/group'
import { statusTone } from './tapd/statusTone'
import type { TapdBatchChoice, TapdBoard, TapdKind } from './tapd/types'
import type { OrcaWorkspaceOption, TapdDetailView } from './protocol'

const KINDS: TapdKind[] = ['story', 'bug', 'task']

const board = atom<TapdBoard | null>(null)
const hasToken = atom('hasToken', false, { persist: 'plugin' })
const loading = atom(false)
const error = atom<string | null>(null)
const tokenDraft = atom('')
const workspace = atom('workspace', 'all', { persist: 'plugin' })
const kinds = atom<TapdKind[]>('kinds', KINDS, { persist: 'plugin' })
const statusLabel = atom('statusLabel', 'all', { persist: 'plugin' })
const search = atom('search', '', { persist: 'plugin' })
const selected = atom<string[]>([])
const currentKey = atom<string | null>(null)
const detail = atom<TapdDetailView | null>(null)
const images = atom<Record<string, string>>({})
const imageErrors = atom<Record<string, string>>({})
const remark = atom('')
const batchChoices = atom<TapdBatchChoice[]>([])
const batchLabel = atom<string | null>(null)
const orcaWorkspaces = atom<OrcaWorkspaceOption[]>([])
const dispatchWorkspace = atom('')
const busy = atom(false)

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function kindTone(kind: TapdKind): Tone {
  if (kind === 'bug') return 'danger'
  if (kind === 'story') return 'accent'
  return 'success'
}

function statusBadgeTone(label: string): Tone {
  const tone = statusTone(label)
  if (tone === 'doing') return 'accent'
  if (tone === 'done') return 'success'
  return 'neutral'
}

function groupTitle(group: { iterationId: string | null; iterationName: string | null }): string {
  return group.iterationId ? (group.iterationName ?? group.iterationId) : '未规划迭代'
}

async function loadBoard(force = false, refresh = true): Promise<void> {
  set(loading, true)
  set(error, null)
  try {
    const next = await plugin.request('tapd.board', { force, refresh }, { timeoutMs: 120_000 })
    set(hasToken, next.hasToken)
    set(board, next)
    if (next.errors.length) set(error, next.errors.map((item) => `${item.workspaceName}：${item.message}`).join('\n'))
  } catch (err) {
    set(error, message(err))
  } finally {
    set(loading, false)
  }
}

async function openDetail(key: string): Promise<void> {
  set(currentKey, key)
  set(detail, null)
  set(images, {})
  set(imageErrors, {})
  set(remark, '')
  try {
    const next = await plugin.request('tapd.detail', { key }, { timeoutMs: 60_000 })
    set(detail, next)
    const urls = [...next.description.matchAll(/\[图片\]\s+(https?:\/\/\S+)/g)].map((match) => match[1])
    for (const url of urls) {
      try {
        const image = await plugin.request('tapd.image', { url, workspaceId: next.item.workspaceId }, { timeoutMs: 60_000 })
        set(images, { ...read(images), [url]: image.src })
      } catch (err) {
        set(imageErrors, { ...read(imageErrors), [url]: message(err) })
      }
    }
    const listed = await plugin.request('tapd.workspaces', { tapdWorkspaceId: next.item.workspaceId })
    set(orcaWorkspaces, listed.workspaces)
    const remembered = listed.remembered && listed.workspaces.some((item) => item.id === listed.remembered) ? listed.remembered : ''
    if (remembered) set(dispatchWorkspace, remembered)
    else if (!read(dispatchWorkspace) && listed.workspaces[0]) set(dispatchWorkspace, listed.workspaces[0].id)
  } catch (err) {
    set(error, message(err))
  }
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('tapd.changed', () => void loadBoard(false, false)))
  void loadBoard(false)
}

function TokenForm() {
  return (
    <Stack gap="md">
      <Heading>TAPD</Heading>
      <Callout tone="warning" title="还没有 TAPD 令牌">
        首次会尝试从 ~/.cursor/mcp.json 导入。也可以在这里粘贴个人访问令牌。
      </Callout>
      <Input label="TAPD 令牌" type="password" value={read(tokenDraft)} onChange={(value) => set(tokenDraft, value)} />
      <Button
        variant="solid"
        disabled={!read(tokenDraft).trim() || read(busy)}
        onPress={async () => {
          set(busy, true)
          try {
            await plugin.request('tapd.saveToken', { token: read(tokenDraft) })
            set(tokenDraft, '')
            await loadBoard(true)
          } catch (err) {
            set(error, message(err))
          } finally {
            set(busy, false)
          }
        }}
      >
        保存并读取
      </Button>
      {read(error) && <Callout tone="danger" title="读取失败">{read(error)}</Callout>}
    </Stack>
  )
}

function BoardView() {
  const data = read(board)
  const items = data?.items ?? []
  const visible = filterItems(items, {
    workspace: read(workspace),
    kinds: read(kinds),
    statusLabel: read(statusLabel),
    search: read(search)
  })
  const groups = groupItems(visible)
  const statusOptions = ['all', ...new Set(items.map((item) => item.statusLabel))]
  const chosen = read(selected)

  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>TAPD</Heading>
        <Row gap="xs">
          {data?.user && <Badge>{data.user}</Badge>}
          <Button icon="refresh" variant="ghost" disabled={read(loading)} onPress={() => void loadBoard(true)}>
            刷新
          </Button>
          <Button
            variant="ghost"
            disabled={read(busy)}
            onPress={async () => {
              set(busy, true)
              try {
                await plugin.request('tapd.clearToken')
                set(hasToken, false)
                set(board, null)
                set(currentKey, null)
                set(detail, null)
              } catch (err) {
                set(error, message(err))
              } finally {
                set(busy, false)
              }
            }}
          >
            清除令牌
          </Button>
        </Row>
      </Row>
      {read(loading) && <Spinner label="正在读取 TAPD" />}
      {read(error) && <Callout tone="danger" title="部分读取失败">{read(error)}</Callout>}
      <Toolbar label="任务筛选" gap="xs">
        <Select
          label="项目"
          labelHidden
          value={read(workspace)}
          options={[{ value: 'all', label: '全部项目' }, ...(data?.workspaces ?? []).map((item) => ({ value: item.id, label: item.enabled ? item.name : `${item.name}（已关闭）` }))]}
          onChange={(value) => set(workspace, value)}
        />
        {KINDS.map((kind) => (
          <Button
            key={kind}
            size="sm"
            variant={read(kinds).includes(kind) ? 'solid' : 'outline'}
            onPress={() => {
              const current = read(kinds)
              set(kinds, current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind])
            }}
          >
            {KIND_LABELS[kind]} {items.filter((item) => item.kind === kind).length}
          </Button>
        ))}
        <Select
          label="状态"
          labelHidden
          value={read(statusLabel)}
          options={statusOptions.map((value) => ({ value, label: value === 'all' ? '全部状态' : value }))}
          onChange={(value) => set(statusLabel, value)}
        />
        <Input
          label="搜索标题 / 单号"
          labelHidden
          type="search"
          placeholder="搜索标题 / 单号"
          value={read(search)}
          onChange={(value) => set(search, value)}
        />
      </Toolbar>
      {chosen.length > 0 && (
        <Row gap="xs">
          <Text>已选 {chosen.length}</Text>
          <Button
            size="sm"
            onPress={async () => {
              const options = await plugin.request('tapd.transitionOptions', { keys: chosen })
              set(batchChoices, options)
              set(batchLabel, options[0]?.label ?? null)
            }}
          >
            改状态
          </Button>
          <Button size="sm" variant="ghost" onPress={() => set(selected, [])}>
            取消选择
          </Button>
        </Row>
      )}
      {read(batchLabel) && (
        <Stack gap="xs">
          <Select
            label="批量改到"
            value={read(batchLabel) ?? ''}
            options={read(batchChoices).map((item) => ({ value: item.label, label: `${item.label} ${item.targets.length}/${chosen.length}` }))}
            onChange={(value) => set(batchLabel, value)}
          />
          <Textarea label="备注" value={read(remark)} onChange={(value) => set(remark, value)} />
          <Button
            variant="solid"
            onPress={async () => {
              const label = read(batchLabel)
              if (!label) return
              const result = await plugin.request('tapd.transitionBatch', { keys: chosen, label, comment: read(remark) }, { timeoutMs: 120_000 })
              set(selected, result.failed.map((item) => item.key))
              set(batchLabel, null)
              await loadBoard(true)
            }}
          >
            确认修改
          </Button>
        </Stack>
      )}
      {groups.length === 0 && !read(loading) && <EmptyState title="没有符合条件的单子" />}
      {groups.map((group) => (
        <Collapsible
          key={group.key}
          title={groupTitle(group)}
          description={`${group.workspaceName} · ${group.items.length}`}
          defaultOpen
        >
          <Box direction="column" border radius="md" background="card" padding="none">
            {group.items.map((item, index) => (
              <Stack key={item.key} gap="none">
                {index > 0 ? <Separator /> : null}
                <Box direction="row" gap="xs" align="start" paddingX="sm" paddingY="xs">
                  <Box shrink={false}>
                    <Checkbox
                      key={`select:${item.key}`}
                      label={'\u00a0'}
                      checked={chosen.includes(item.key)}
                      onChange={(checked) => {
                        const next = new Set(read(selected))
                        if (checked) next.add(item.key)
                        else next.delete(item.key)
                        set(selected, [...next])
                      }}
                    />
                  </Box>
                  <Badge tone={kindTone(item.kind)}>{KIND_LABELS[item.kind]}</Badge>
                  <Box grow minWidth={0} direction="column" gap="xs">
                    <Text truncate>
                      <Link onPress={() => void openDetail(item.key)}>{item.title}</Link>
                    </Text>
                    <Row gap="xs" align="center">
                      <Badge tone={statusBadgeTone(item.statusLabel)}>{item.statusLabel}</Badge>
                      <Text muted size="xs">
                        {item.created?.slice(5, 16) || '—'}
                      </Text>
                    </Row>
                  </Box>
                </Box>
              </Stack>
            ))}
          </Box>
        </Collapsible>
      ))}
      {(data?.workspaces ?? []).some((item) => !item.enabled) || (data?.workspaces.length ?? 0) > 0 ? (
        <Collapsible title="项目开关" defaultOpen={false}>
          <Stack gap="xs">
            {(data?.workspaces ?? []).map((item) => (
              <Checkbox
                key={item.id}
                label={item.name}
                checked={item.enabled}
                onChange={(enabled) => void plugin.request('tapd.setWorkspaceEnabled', { workspaceId: item.id, enabled }).then(() => loadBoard(true))}
              />
            ))}
          </Stack>
        </Collapsible>
      ) : null}
    </Stack>
  )
}

function DetailView({ data }: { data: TapdDetailView }) {
  const item = data.item
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>{item.title}</Heading>
        <Button variant="ghost" onPress={() => { set(currentKey, null); set(detail, null) }}>
          返回
        </Button>
      </Row>
      <KeyValue
        items={[
          { label: '类型', value: KIND_LABELS[item.kind] },
          { label: '状态', value: item.statusLabel },
          { label: '项目', value: item.workspaceName },
          { label: '迭代', value: item.iterationId ? (item.iterationName ?? item.iterationId) : '未规划迭代' },
          { label: '处理人', value: item.owners.join('、') || '—' },
          { label: '优先级', value: item.priority || '—' },
          { label: '创建', value: item.created || '—' }
        ]}
      />
      <Link
        onPress={async () => {
          await host.call('shell.openExternal', { url: item.url })
        }}
      >
        在 TAPD 打开
      </Link>
      <Row gap="xs" wrap>
        {data.transitions.map((transition) => (
          <Button
            key={transition.to}
            size="sm"
            disabled={transition.blockedBy.length > 0 || read(busy)}
            tooltip={transition.blockedBy.length ? `需要填写：${transition.blockedBy.join('、')}，请在 TAPD 中操作` : undefined}
            onPress={async () => {
              set(busy, true)
              try {
                await plugin.request('tapd.transition', { key: item.key, to: transition.to, comment: read(remark) })
                await loadBoard(true)
                await openDetail(item.key)
              } catch (err) {
                set(error, message(err))
              } finally {
                set(busy, false)
              }
            }}
          >
            {transition.label}
          </Button>
        ))}
      </Row>
      <Row gap="xs" align="end" wrap>
        <Box grow minWidth={160}>
          <Select
            label="派到工作区"
            value={read(dispatchWorkspace)}
            options={read(orcaWorkspaces).map((item) => ({ value: item.id, label: item.branch ? `${item.name} · ${item.branch}` : item.name }))}
            onChange={(value) => set(dispatchWorkspace, value)}
          />
        </Box>
        <Button
          variant="solid"
          disabled={data.dispatched || !read(dispatchWorkspace) || read(busy)}
          onPress={async () => {
            set(busy, true)
            try {
              await plugin.request('tapd.dispatch', { key: item.key, workspaceId: read(dispatchWorkspace) }, { timeoutMs: 120_000 })
              await openDetail(item.key)
            } catch (err) {
              set(error, message(err))
            } finally {
              set(busy, false)
            }
          }}
        >
          {data.dispatched ? '已派单' : '派给智能体'}
        </Button>
      </Row>
      <Textarea label="备注" value={read(remark)} onChange={(value) => set(remark, value)} />
      {read(error) && <Callout tone="danger" title="操作失败">{read(error)}</Callout>}
      <Heading level={3}>描述</Heading>
      {data.description.split('\n').map((line, index) => {
        const marked = line.match(/^\[图片\]\s+(https?:\/\/\S+)\s*$/)
        if (!marked) return <Text key={index}>{line || ' '}</Text>
        const src = read(images)[marked[1]]
        const failed = read(imageErrors)[marked[1]]
        if (src) return <Image key={index} src={src} alt="TAPD 图片" size="full" />
        return <Text key={index}>{failed ? `图片没有加载出来：${failed}` : '正在加载图片…'}</Text>
      })}
      <Heading level={3}>评论</Heading>
      {data.comments.length === 0 && <Text muted>没有评论</Text>}
      {data.comments.map((comment) => (
        <Stack key={comment.id} gap="xs">
          <Text muted size="xs">
            {comment.author} · {comment.created}
          </Text>
          <Text>{comment.text}</Text>
        </Stack>
      ))}
    </Stack>
  )
}

export default function Panel() {
  if (!read(hasToken) && !read(board)?.items.length) return <TokenForm />
  const current = read(detail)
  if (read(currentKey) && current) return <DetailView data={current} />
  if (read(currentKey) && !current) {
    return (
      <Stack gap="md">
        <Spinner label="正在读取详情" />
        {read(error) && <Callout tone="danger" title="读取失败">{read(error)}</Callout>}
      </Stack>
    )
  }
  return <BoardView />
}
