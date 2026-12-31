import { defineCheck } from 'orca/testing'

const board = {
  hasToken: true,
  user: '陈志强',
  fetchedAt: Date.now(),
  errors: [],
  workspaces: [
    { id: '1', name: '多经项目', enabled: true },
    { id: '2', name: '白驹充电', enabled: true }
  ],
  items: [
    {
      key: 'story:101',
      kind: 'story' as const,
      id: '101',
      workspaceId: '1',
      workspaceName: '多经项目',
      title: '未启动需求',
      status: 'status_4',
      statusLabel: '未启动',
      iterationId: 'it1',
      iterationName: '迭代一',
      owners: ['陈志强'],
      priority: null,
      created: '2026-10-22 09:00:00',
      modified: '2026-10-23 10:00:00',
      url: 'https://www.tapd.cn/1/prong/stories/view/101'
    },
    {
      key: 'task:121',
      kind: 'task' as const,
      id: '121',
      workspaceId: '1',
      workspaceName: '多经项目',
      title: '进行中任务',
      status: 'progressing',
      statusLabel: '进行中',
      iterationId: 'it2',
      iterationName: '迭代二',
      owners: ['陈志强'],
      priority: null,
      created: '2026-10-21 09:00:00',
      modified: '2026-10-23 11:00:00',
      url: 'https://www.tapd.cn/1/prong/tasks/view/121'
    }
  ]
}

export default defineCheck({
  empty: { storage: { tokenCleared: true } },
  board: {
    persisted: { plugin: { hasToken: true } },
    requests: {
      'tapd.board': () => board
    }
  }
})
