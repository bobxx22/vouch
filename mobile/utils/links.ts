import * as WebBrowser from 'expo-web-browser'
import { Linking } from 'react-native'

import { colors } from '@/constants/theme'
import { explorerAddressUrl, explorerTxUrl } from '@/solana/deployment'

/** Opens a web page in the phone's in-app browser tab, or the default browser as a fallback. */
export async function openUrl(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, { toolbarColor: colors.bg })
  } catch {
    await Linking.openURL(url).catch(() => undefined)
  }
}

export function openExplorerTx(signature: string): void {
  void openUrl(explorerTxUrl(signature))
}

export function openExplorerAddress(address: string): void {
  void openUrl(explorerAddressUrl(address))
}
