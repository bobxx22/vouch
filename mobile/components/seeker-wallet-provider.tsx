import {
  DappIdentity,
  SeekerConnect,
  StoredAuthorization,
  WalletAvailability,
} from '@solana-mobile/seeker-connect-react-native'
import { Address, Instruction, Signature } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SolanaCluster } from '@wallet-ui/react-native-kit'
import { createContext, PropsWithChildren, useContext, useMemo } from 'react'

import { getSendMode } from '@/features/wallet/send-mode'
import { SendStage, sendWithWallet } from '@/solana/send'

export interface SeekerWalletAccount {
  address: Address
  label: string
}

export interface SeekerWalletContextValue {
  account?: SeekerWalletAccount
  /** Which wallet a connection would reach on this phone: the Seeker's own, another app, or none. */
  availability?: WalletAvailability
  chain: string
  connect: () => Promise<SeekerWalletAccount>
  disconnect: () => Promise<void>
  identity: DappIdentity
  /** True until the stored authorization has been read once after the app starts. */
  restoring: boolean
  /**
   * Builds one transaction from the instructions, has the wallet sign it through Mobile Wallet
   * Adapter and waits until the cluster confirms it. Connects first when nobody is connected.
   */
  sendTransaction: (
    build: (payer: Address) => Promise<Instruction[]>,
    onStage?: (stage: SendStage | 'connecting') => void,
  ) => Promise<Signature>
}

/**
 * How long the wallet app may take to start and answer. The library's default is 30 seconds;
 * a cold start, a chooser between two wallets and a passcode can take longer on a slow phone.
 */
const ASSOCIATION_TIMEOUT_MS = 60_000

const SeekerWalletContext = createContext<SeekerWalletContextValue>({} as SeekerWalletContextValue)

export function useSeekerWallet() {
  return useContext(SeekerWalletContext)
}

/**
 * Whether the wallet can sign without broadcasting. Wallets that speak the current protocol
 * list their features; older ones list nothing and always could.
 */
function canSignOnly(authorization: StoredAuthorization): boolean {
  const features = authorization.capabilities?.features ?? []
  return features.length === 0 || features.includes('solana:signTransactions')
}

export function SeekerWalletProvider({
  children,
  cluster,
  identity,
}: PropsWithChildren<{ cluster: SolanaCluster; identity: DappIdentity }>) {
  const chain = cluster.id
  const queryClient = useQueryClient()
  const queryKey = useMemo(() => ['seeker-authorization', chain], [chain])
  const { data: authorization, isPending } = useQuery({
    queryKey,
    queryFn: async () => {
      await SeekerConnect.configure({ associationTimeoutMs: ASSOCIATION_TIMEOUT_MS, chain, identity })
      const restored = await SeekerConnect.restore()
      return restored?.chain === chain ? restored : null
    },
    staleTime: Infinity,
  })
  const { data: availability } = useQuery({
    queryKey: ['seeker-availability', chain],
    queryFn: async () => {
      await SeekerConnect.configure({ associationTimeoutMs: ASSOCIATION_TIMEOUT_MS, chain, identity })
      return SeekerConnect.walletAvailability()
    },
  })

  const value = useMemo<SeekerWalletContextValue>(() => {
    const account = toAccount(authorization)

    async function seeker() {
      await SeekerConnect.configure({ associationTimeoutMs: ASSOCIATION_TIMEOUT_MS, chain, identity })
      return SeekerConnect
    }

    async function setAuthorization(next: StoredAuthorization | null) {
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, next)
    }

    async function authorize(): Promise<StoredAuthorization> {
      const next = await (await seeker()).connect()
      await setAuthorization(next)
      return next
    }

    return {
      account,
      availability,
      chain,
      async connect() {
        return toAccount(await authorize())!
      },
      async disconnect() {
        await (await seeker()).disconnect()
        await setAuthorization(null)
      },
      identity,
      restoring: isPending,
      async sendTransaction(build, onStage) {
        let current = authorization ?? null
        if (!current) {
          onStage?.('connecting')
          current = await authorize()
        }
        const address = toAccount(current)!.address
        const client = await seeker()
        const options = { commitment: 'confirmed' as const, skipPreflight: true }
        /**
         * One wallet launch that authorizes and signs. Wallets that cannot verify the app's
         * identity (Phantom for an app installed outside a store) refuse to re-authorize a
         * stored session, so the stored authorization is dropped first and the wallet is asked
         * to authorize afresh in the same session as the transaction. The transaction is built
         * and simulated before the wallet opens, so the session is never held open by RPC calls.
         */
        async function inOneLaunch(method: 'signTransactions' | 'signAndSendTransactions', payloads: Uint8Array[]) {
          await client.disconnect()
          try {
            const [results] = await client.transact([
              method === 'signAndSendTransactions' ? { method, options, payloads } : { method, payloads },
            ])
            return results
          } finally {
            // Whatever happened, show the connection the wallet left behind (or none).
            await setAuthorization(await client.restore().then((restored) => (restored?.chain === chain ? restored : null)))
          }
        }
        return sendWithWallet(
          {
            address,
            // The person can make the wallet send (Wallet tab), whatever the wallet offers.
            canSignOnly: getSendMode() === 'app' && canSignOnly(current),
            signAndSendTransactions: (payloads) => inOneLaunch('signAndSendTransactions', payloads),
            signTransactions: (payloads) => inOneLaunch('signTransactions', payloads),
          },
          await build(address),
          onStage,
        )
      },
    }
  }, [authorization, availability, chain, identity, isPending, queryClient, queryKey])

  return <SeekerWalletContext.Provider value={value}>{children}</SeekerWalletContext.Provider>
}

function toAccount(authorization: StoredAuthorization | null | undefined): SeekerWalletAccount | undefined {
  const account = authorization?.accounts[0]
  return account ? { address: account.address as Address, label: account.label ?? account.address } : undefined
}
