import type { ApiOhMySql } from '../shared/tipos'

declare global {
  interface Window {
    ohMySql: ApiOhMySql
  }
}

export {}
