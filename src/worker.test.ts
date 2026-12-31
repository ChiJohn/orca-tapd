import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('asks for a token before talking to TAPD', async () => {
  const host = mockHost({
    capabilities: ['storage:own', 'secrets:own', 'settings:own', 'workspace:read', 'agent:launch', 'notifications:show'],
    settings: { pollMinutes: 15, dispatchAgent: 'claude' },
    storage: { tokenCleared: true }
  })
  const worker = await mountWorker(main, { host })
  const board = await worker.request('tapd.board', { force: true })
  assert.equal(board.hasToken, false)
  assert.equal(board.items.length, 0)
  await worker.deactivate()
})
