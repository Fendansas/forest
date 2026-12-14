import { useLiveQuery } from 'dexie-react-hooks'
import { getSetting } from './db'

export interface PrintSettings {
  leskhoz: string
  lesnichestvo: string
  master: string
}

const EMPTY: PrintSettings = { leskhoz: '', lesnichestvo: '', master: '' }

export function usePrintSettings(): PrintSettings {
  return (
    useLiveQuery(async () => ({
      leskhoz: (await getSetting('print.leskhoz')) ?? '',
      lesnichestvo: (await getSetting('print.lesnichestvo')) ?? '',
      master: (await getSetting('print.master')) ?? '',
    }), []) ?? EMPTY
  )
}
