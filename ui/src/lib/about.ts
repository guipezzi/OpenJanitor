// Settings > About (D36), through commands in src-tauri. The UI only names
// what to open; the addresses and the file live in Rust.
import { invoke } from '@tauri-apps/api/core'

import type { Mode } from './clean'

export interface AboutInfo {
  version: string
  /** An SPDX id, such as "GPL-3.0-or-later". */
  license: string
  mode: Mode
  /** The third-party licenses file is there (installed builds only). */
  notices: boolean
}

export type AboutLink = 'repository' | 'license' | 'notices'

export function aboutInfo(): Promise<AboutInfo> {
  return invoke<AboutInfo>('about_info')
}

/** Opens the source code or the license in the browser, or the third-party licenses file. */
export function openAbout(link: AboutLink): Promise<void> {
  return invoke('open_about', { link })
}
