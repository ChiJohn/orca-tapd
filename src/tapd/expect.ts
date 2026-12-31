import { AssertionError } from 'node:assert'

function show(value: unknown): string {
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function matchObject(actual: unknown, expected: Record<string, unknown>): boolean {
  if (!actual || typeof actual !== 'object') return false
  return Object.entries(expected).every(([key, value]) => {
    const got = (actual as Record<string, unknown>)[key]
    if (value && typeof value === 'object' && (value as { __contains?: string }).__contains) {
      return String(got ?? '').includes((value as { __contains: string }).__contains)
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return matchObject(got, value as Record<string, unknown>)
    }
    return Object.is(got, value) || show(got) === show(value)
  })
}

function contains(actual: unknown, expected: unknown): boolean {
  if (typeof actual === 'string') return actual.includes(String(expected))
  if (Array.isArray(actual)) return actual.some((item) => Object.is(item, expected) || show(item) === show(expected))
  return false
}

class Expectation {
  constructor(
    private readonly actual: unknown,
    private readonly inverted = false
  ) {}

  get not() {
    return new Expectation(this.actual, !this.inverted)
  }

  private check(ok: boolean, message: string) {
    if (this.inverted ? ok : !ok) throw new AssertionError({ message })
  }

  toBe(expected: unknown) {
    this.check(Object.is(this.actual, expected), `expected ${show(this.actual)} to be ${show(expected)}`)
  }

  toEqual(expected: unknown) {
    if (expected && typeof expected === 'object' && Array.isArray((expected as { __arrayContaining?: unknown[] }).__arrayContaining)) {
      const wanted = (expected as { __arrayContaining: unknown[] }).__arrayContaining
      this.check(
        Array.isArray(this.actual) && wanted.every((item) => contains(this.actual, item)),
        `expected ${show(this.actual)} to contain ${show(wanted)}`
      )
      return
    }
    this.check(show(this.actual) === show(expected), `expected ${show(this.actual)} to equal ${show(expected)}`)
  }

  toBeNull() {
    this.toBe(null)
  }

  toBeUndefined() {
    this.toBe(undefined)
  }

  toHaveLength(n: number) {
    this.check(
      Boolean(this.actual && typeof this.actual === 'object' && (this.actual as { length: number }).length === n),
      `expected length ${n}`
    )
  }

  toContain(expected: unknown) {
    this.check(contains(this.actual, expected), `expected ${show(this.actual)} to contain ${show(expected)}`)
  }

  toMatchObject(expected: Record<string, unknown>) {
    this.check(matchObject(this.actual, expected), `expected ${show(this.actual)} to match ${show(expected)}`)
  }

  get rejects() {
    const promise = Promise.resolve(this.actual)
    return {
      toMatchObject: async (expected: Record<string, unknown>) => {
        try {
          await promise
          throw new AssertionError({ message: 'expected promise to reject' })
        } catch (error) {
          if (error instanceof AssertionError && error.message === 'expected promise to reject') throw error
          if (error instanceof AssertionError) throw error
          if (!matchObject(error, expected)) {
            throw new AssertionError({ message: `expected rejection ${show(error)} to match ${show(expected)}` })
          }
        }
      }
    }
  }
}

interface ExpectFn {
  (actual: unknown): Expectation
  arrayContaining(items: unknown[]): { __arrayContaining: unknown[] }
  stringContaining(text: string): { __contains: string }
}

export const expect: ExpectFn = Object.assign((actual: unknown) => new Expectation(actual), {
  arrayContaining: (items: unknown[]) => ({ __arrayContaining: items }),
  stringContaining: (text: string) => ({ __contains: text })
})
