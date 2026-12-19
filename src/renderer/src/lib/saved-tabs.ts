const KEY = 'tidewatch.tabs'

export interface SavedTabs {
  /** Folder of each open terminal, in order. */
  folders: string[]
  active: number
}

export function parseTabs(raw: string | null): SavedTabs {
  try {
    const { folders, active } = JSON.parse(raw ?? '')
    if (Array.isArray(folders) && folders.every((f) => typeof f === 'string')) {
      return { folders, active: Number.isInteger(active) && folders[active] ? active : 0 }
    }
  } catch {
    /* nothing saved, or not ours */
  }
  return { folders: [], active: 0 }
}

export const loadTabs = (): SavedTabs => parseTabs(localStorage.getItem(KEY))
export const saveTabs = (tabs: SavedTabs): void => localStorage.setItem(KEY, JSON.stringify(tabs))
