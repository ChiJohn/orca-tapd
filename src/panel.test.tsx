import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'

const sampleBoard = {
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

test('shows grouped stories and tasks, then opens detail', async () => {
  const host = mockHost({
    requests: {
      'tapd.board': () => sampleBoard,
      'tapd.detail': () => ({
        item: sampleBoard.items[1],
        description: '任务说明',
        transitions: [{ to: 'done', label: '已完成', blockedBy: [] }],
        comments: [],
        dispatched: false
      }),
      'tapd.workspaces': () => ({ workspaces: [{ id: 'w1', name: 'demo', path: 'D:/demo', branch: 'main' }] })
    }
  })
  const view = await mount(panel, { host })
  assert.ok(view.find({ text: /进行中任务/ }))
  assert.ok(view.find({ text: /迭代二/ }))
  await view.press({ text: /需求 1/ })
  assert.equal(view.find({ text: /未启动需求/ }), null)
  await view.press({ text: /需求 1/ })
  await view.toggle({ testId: 'select:task:121' })
  assert.ok(view.find({ text: '改状态' }))
  await view.press({ text: '进行中任务' })
  assert.ok(view.find({ text: '任务说明' }))
  assert.ok(view.find({ text: '在 TAPD 打开' }))
  assert.ok(view.find({ text: '已完成' }))
  assert.ok(view.find({ type: 'Select', label: '派到工作区' }))
  assert.ok(view.find({ text: '派给智能体' }))
  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('does not refresh TAPD again when the worker only reports a finished board', async () => {
  const calls: { force?: boolean; refresh?: boolean }[] = []
  const host = mockHost({
    requests: {
      'tapd.board': (input) => {
        calls.push(input)
        return sampleBoard
      }
    }
  })
  const view = await mount(panel, { host })
  await view.post('tapd.changed', { count: 2 })
  assert.deepEqual(calls, [
    { force: false, refresh: true },
    { force: false, refresh: false }
  ])
  await view.unmount()
})

test('list rows show each title once, without a 选择 prefix', async () => {
  const host = mockHost({
    requests: {
      'tapd.board': () => sampleBoard
    }
  })
  const view = await mount(panel, { host })
  assert.equal(view.find({ type: 'Checkbox', label: /选择/ }), null)
  assert.equal(view.find({ type: 'Checkbox', label: /进行中任务/ }), null)
  assert.equal(view.find({ type: 'Checkbox', label: /未启动需求/ }), null)
  assert.ok(view.find({ type: 'Badge', text: '任务' }))
  assert.ok(view.find({ type: 'Badge', text: '需求' }))
  assert.ok(view.find({ text: '进行中任务' }))
  assert.ok(view.find({ text: '未启动需求' }))
  assert.equal(view.find({ text: '任务 进行中任务' }), null)
  assert.equal(view.find({ text: '需求 未启动需求' }), null)
  await view.unmount()
})

test('stays on detail when the board cache updates', async () => {
  const host = mockHost({
    requests: {
      'tapd.board': () => sampleBoard,
      'tapd.detail': () => ({
        item: sampleBoard.items[1],
        description: '任务说明',
        transitions: [{ to: 'done', label: '已完成', blockedBy: [] }],
        comments: [],
        dispatched: false
      }),
      'tapd.workspaces': () => ({ workspaces: [{ id: 'w1', name: 'demo', path: 'D:/demo', branch: 'main' }] })
    }
  })
  const view = await mount(panel, { host })
  await view.press({ text: '进行中任务' })
  assert.ok(view.find({ text: '任务说明' }))
  await view.post('tapd.changed', { count: 2 })
  assert.ok(view.find({ text: '任务说明' }))
  assert.equal(view.find({ text: '搜索标题 / 单号' }), null)
  await view.unmount()
})
