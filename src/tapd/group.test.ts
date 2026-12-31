import { describe, test as it } from 'orca/testing'
import { expect } from './expect'
import { filterItems, groupItems } from './group'
import type { TapdItem } from './types'

const item = (partial: Partial<TapdItem> & Pick<TapdItem, 'key' | 'kind' | 'title'>): TapdItem => ({
  id: partial.key.split(':')[1] ?? partial.key,
  workspaceId: '1',
  workspaceName: '多经项目',
  status: 'open',
  statusLabel: '未启动',
  iterationId: 'it1',
  iterationName: '迭代一',
  owners: ['陈志强'],
  priority: null,
  modified: '2026-10-23 10:00:00',
  url: 'https://www.tapd.cn/1',
  ...partial
})

describe('groupItems', () => {
  it('groups by workspace and iteration, putting missing iterations together', () => {
    const groups = groupItems([
      item({ key: 'story:1', kind: 'story', title: '需求A' }),
      item({ key: 'task:2', kind: 'task', title: '任务B', iterationId: null, iterationName: null }),
      item({ key: 'bug:3', kind: 'bug', title: '缺陷C', workspaceId: '2', workspaceName: '白驹充电' })
    ])
    expect(groups.map((group) => `${group.workspaceName}:${group.iterationName ?? '未规划迭代'}:${group.items.length}`)).toEqual([
      '多经项目:迭代一:1',
      '多经项目:未规划迭代:1',
      '白驹充电:迭代一:1'
    ])
  })
})

describe('filterItems', () => {
  it('filters by kind, status and title or id', () => {
    const items = [
      item({ key: 'story:1', kind: 'story', title: '登录页' }),
      item({ key: 'task:22', kind: 'task', title: '补任务', statusLabel: '进行中' }),
      item({ key: 'bug:3', kind: 'bug', title: '崩溃' })
    ]
    expect(filterItems(items, { workspace: 'all', kinds: ['task'], statusLabel: 'all', search: '' }).map((row) => row.key)).toEqual(['task:22'])
    expect(filterItems(items, { workspace: 'all', kinds: ['story', 'bug', 'task'], statusLabel: '进行中', search: '' }).map((row) => row.key)).toEqual(['task:22'])
    expect(filterItems(items, { workspace: 'all', kinds: ['story', 'bug', 'task'], statusLabel: 'all', search: '22' }).map((row) => row.key)).toEqual(['task:22'])
  })
})
