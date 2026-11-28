import { DappIdentity } from '@solana-mobile/seeker-connect-react-native'
import { createSolanaDevnet, SolanaCluster } from '@wallet-ui/react-native-kit'

/** The deployed Vouch web app: its JSON API serves the feed, profiles and the sponsored faucet. */
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://vouch-psi-six.vercel.app').replace(/\/+$/, '')

/**
 * JSON-RPC endpoint. By default the app's own proxy (a keyed endpoint that never ships in a
 * bundle); the public devnet endpoint is the fallback when the proxy does not answer.
 */
const RPC_URL = process.env.EXPO_PUBLIC_RPC_URL ?? `${API_URL}/api/rpc`

export class AppConfig {
  static apiUrl = API_URL
  static rpcUrl = RPC_URL
  static fallbackRpcUrl = 'https://api.devnet.solana.com'
  static cluster: SolanaCluster = createSolanaDevnet({ url: RPC_URL })
  /** What the wallet shows when it asks "Allow Vouch to connect?". The icon is relative to `uri`. */
  static identity: DappIdentity = { name: 'Vouch', uri: API_URL, icon: 'icon-192.png' }
}
