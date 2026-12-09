import { readFileSync } from 'fs'
import { join } from 'path'
import { API_VERSION } from '../../src/common/version'
import { tokenTtlSeconds } from '../../src/common/jwt.guard'

describe('version and token lifetime', () => {
  it('health reports the package version, not a hard-coded one', () => {
    expect(API_VERSION).toBe(JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')).version)
  })
  it('revocations outlive the longest token', () => {
    expect(tokenTtlSeconds('30d')).toBe(30 * 86400)
    expect(tokenTtlSeconds('12h')).toBe(12 * 3600)
    expect(tokenTtlSeconds('900')).toBe(900)
    expect(tokenTtlSeconds('weird')).toBe(30 * 86400)
  })
})
