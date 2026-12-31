import fs from 'node:fs'
import path from 'node:path'

const root = 'D:/job/code/orca-tapd/src/tapd'
const typesPath = path.join(root, 'types.ts')
let types = fs.readFileSync(typesPath, 'utf8')
if (!types.includes('AppErrorInfo')) {
  types = `${types.trimEnd()}

export interface AppErrorInfo {
  code: string
  message: string
  detail?: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppErrorInfo }
`
  fs.writeFileSync(typesPath, types, 'utf8')
}

for (const file of fs.readdirSync(root).filter((name) => name.endsWith('.test.ts'))) {
  const p = path.join(root, file)
  let text = fs.readFileSync(p, 'utf8')
  text = text.replace(/import \{([^}]+)\} from 'vitest'/, (_m, names) => {
    const cleaned = names
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && s !== 'expect' && s !== 'it')
    if (!cleaned.includes('test as it')) cleaned.push('test as it')
    return `import { ${cleaned.join(', ')} } from 'orca/testing'\nimport { expect } from './expect'`
  })
  fs.writeFileSync(p, text, 'utf8')
  console.log('converted', file)
}
