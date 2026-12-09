import { readFileSync } from 'fs'
import { join } from 'path'

/** The API version from server/package.json (works from src/ under ts-jest and from dist/ at runtime). */
export const API_VERSION: string = (() => {
  try {
    return (JSON.parse(readFileSync(join(__dirname, '..', '..', 'package.json'), 'utf8')) as { version: string }).version
  } catch {
    return process.env.npm_package_version ?? 'unknown'
  }
})()
