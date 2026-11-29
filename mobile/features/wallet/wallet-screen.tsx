import Feather from '@expo/vector-icons/Feather'
import Clipboard from '@react-native-clipboard/clipboard'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { api } from '@/api/client'
import { keys, useBalances } from '@/api/queries'
import type { FaucetResult } from '@/api/types'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/kind-tag'
import { PressableScale } from '@/components/ui/pressable-scale'
import { colors, fonts, radius, type } from '@/constants/theme'
import { type SendMode, setSendMode, useSendMode } from '@/features/wallet/send-mode'
import { describeError, isCancelled } from '@/solana/errors'
import { formatSol, formatUsd, shortAddress } from '@/utils/format'
import { haptics } from '@/utils/haptics'
import { openExplorerAddress, openExplorerTx } from '@/utils/links'

const SEND_MODES: [SendMode, string][] = [
  ['app', 'Vouch'],
  ['wallet', 'The wallet'],
]

const STEPS = [
  ['Connect', 'Phantom, Solflare, Backpack or the Seeker wallet, set to devnet.'],
  ['Get test USDC', 'One tap sends this wallet 1,000 test USDC and a little SOL for fees.'],
  ['Support a post', 'Pick one in the feed. Your wallet signs; the money sits in escrow on-chain.'],
  ['Tip a creator', 'Open a profile and tip. Every payment links to Solana Explorer.'],
] as const

function faucetSummary(result: FaucetResult): string {
  const parts: string[] = []
  if (BigInt(result.usdc) > 0n) parts.push(`${formatUsd(result.usdc)} test USDC`)
  if (BigInt(result.sol) > 0n) parts.push(`${formatSol(BigInt(result.sol))} SOL`)
  return parts.length > 0 ? `Sent ${parts.join(' and ')}` : 'Sent'
}

/**
 * The wallet: connect through Mobile Wallet Adapter, see what the wallet holds on devnet,
 * fill it from the faucet, disconnect.
 */
export function WalletScreen() {
  const insets = useSafeAreaInsets()
  const { account, availability, connect, disconnect, restoring } = useSeekerWallet()
  const balances = useBalances(account?.address)
  const queryClient = useQueryClient()
  const [connecting, setConnecting] = useState(false)
  const [connectError, setConnectError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [pulled, setPulled] = useState(false)
  const sendMode = useSendMode()

  const faucet = useMutation({
    mutationFn: (address: string) => api.faucet(address),
    onError: () => haptics.error(),
    onSuccess: (_result, address) => {
      haptics.success()
      void queryClient.invalidateQueries({ queryKey: keys.balances(address) })
    },
  })

  async function onConnect() {
    if (connecting) return
    setConnecting(true)
    setConnectError(null)
    try {
      await connect()
      haptics.success()
    } catch (error) {
      if (!isCancelled(error)) haptics.error()
      setConnectError(describeError(error))
    } finally {
      setConnecting(false)
    }
  }

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingTop: insets.top + 16 }]}
      refreshControl={
        account ? (
          <RefreshControl
            colors={[colors.purple, colors.green]}
            onRefresh={() => {
              setPulled(true)
              void balances.refetch().finally(() => setPulled(false))
            }}
            progressBackgroundColor={colors.elev}
            refreshing={pulled}
            tintColor={colors.muted}
          />
        ) : undefined
      }
      showsVerticalScrollIndicator={false}
      style={styles.screen}
    >
      <Label color={account ? colors.green : colors.faint} text={account ? 'Connected · devnet' : 'Wallet · devnet'} />

      {account ? (
        <>
          <PressableScale
            accessibilityLabel="Copy wallet address"
            onPress={() => {
              Clipboard.setString(account.address)
              setCopied(true)
              setTimeout(() => setCopied(false), 1600)
            }}
            style={styles.addressRow}
            testID="wallet-address"
          >
            <Text style={styles.address}>{shortAddress(account.address, 8)}</Text>
            <Feather color={copied ? colors.green : colors.muted} name={copied ? 'check' : 'copy'} size={16} />
          </PressableScale>

          <View style={styles.balance}>
            <Text adjustsFontSizeToFit numberOfLines={1} style={type.statHero} testID="wallet-usdc">
              {balances.data ? formatUsd(balances.data.usdc) : '$…'}
            </Text>
            <Text style={type.eyebrow}>Test USDC</Text>
          </View>
          <View style={styles.solRow}>
            <Text style={type.statSmall} testID="wallet-sol">
              {balances.data ? formatSol(balances.data.sol) : '…'}
            </Text>
            <Text style={type.eyebrow}>SOL for fees</Text>
          </View>
          {balances.isError ? <Text style={styles.error}>Could not read the balance. Pull down to retry.</Text> : null}

          <View style={styles.actions}>
            <Button
              loading={faucet.isPending}
              onPress={() => faucet.mutate(account.address)}
              testID="wallet-faucet"
              title="Get test USDC"
            />
            {faucet.data ? (
              <PressableScale
                onPress={() => openExplorerTx(faucet.data.signature)}
                style={styles.result}
                testID="faucet-result"
              >
                <Feather color={colors.green} name="check-circle" size={16} />
                <Text style={styles.resultText}>{faucetSummary(faucet.data)}</Text>
                <Text style={styles.resultLink}>Explorer</Text>
                <Feather color={colors.muted} name="arrow-up-right" size={14} />
              </PressableScale>
            ) : null}
            {faucet.isError ? (
              <Text style={styles.error} testID="faucet-error">
                {describeError(faucet.error)}
              </Text>
            ) : null}
            <Button
              icon={<Feather color={colors.ink} name="external-link" size={16} />}
              onPress={() => openExplorerAddress(account.address)}
              title="View wallet on Explorer"
              variant="secondary"
            />
            <Button
              onPress={() => {
                faucet.reset()
                void disconnect()
              }}
              testID="wallet-disconnect"
              title="Disconnect"
              variant="ghost"
            />
          </View>

          <View style={styles.mode}>
            <Text style={type.eyebrow}>Who sends a signed transaction</Text>
            <View accessibilityRole="radiogroup" style={styles.modeTrack}>
              {SEND_MODES.map(([mode, label]) => {
                const selected = sendMode === mode
                return (
                  <PressableScale
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    feedback="select"
                    key={mode}
                    onPress={() => setSendMode(mode)}
                    style={[styles.modeOption, selected ? styles.modeOptionSelected : null]}
                    testID={`send-mode-${mode}`}
                  >
                    <Text style={[styles.modeLabel, selected ? styles.modeLabelSelected : null]}>{label}</Text>
                  </PressableScale>
                )
              })}
            </View>
            <Text style={type.small}>
              {sendMode === 'app'
                ? 'The wallet signs and Vouch sends the transaction to devnet itself. If a payment does not go through with your wallet, switch to "The wallet".'
                : 'The wallet signs and sends. It has to be set to devnet, or the payment goes to another network and never confirms here.'}
            </Text>
          </View>
        </>
      ) : (
        <>
          <Text style={[type.displayLarge, styles.claim]}>
            Connect a wallet. <Text style={styles.light}>Every payment is yours to sign.</Text>
          </Text>
          <Text style={type.bodyMuted}>
            Vouch talks to the wallet app on this phone over Mobile Wallet Adapter. It never sees a key: the wallet
            shows each transaction and you approve it there.
          </Text>

          <View style={styles.actions}>
            {availability === 'certified' ? (
              <SeekerConnectButton
                enabled={!connecting && !restoring}
                onPress={() => void onConnect()}
                style={styles.seeker}
                testID="connect-with-seeker"
                theme="dark"
              />
            ) : (
              <Button
                disabled={restoring}
                loading={connecting}
                onPress={() => void onConnect()}
                testID="wallet-connect"
                title="Connect wallet"
              />
            )}
            {connectError ? (
              <Text style={styles.error} testID="connect-error">
                {connectError}
              </Text>
            ) : null}
            {availability === 'none' ? (
              <Text style={styles.error}>
                No Solana wallet app found on this phone. Install Phantom or Solflare, switch it to devnet, then come
                back.
              </Text>
            ) : null}
          </View>
        </>
      )}

      <View style={styles.steps}>
        <Text style={type.eyebrow}>Try it in a minute</Text>
        {STEPS.map(([title, body], index) => (
          <View key={title} style={styles.step}>
            <Text style={styles.stepNumber}>{String(index + 1).padStart(2, '0')}</Text>
            <View style={styles.stepText}>
              <Text style={type.title}>{title}</Text>
              <Text style={type.small}>{body}</Text>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  actions: {
    gap: 10,
    marginTop: 24,
  },
  address: {
    color: colors.ink,
    fontFamily: fonts.mono,
    fontSize: 15,
  },
  addressRow: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  balance: {
    gap: 6,
    marginTop: 28,
  },
  claim: {
    marginBottom: 12,
    marginTop: 18,
  },
  content: {
    paddingBottom: 32,
    paddingHorizontal: 20,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 19,
  },
  light: {
    color: colors.muted,
    fontFamily: fonts.light,
  },
  result: {
    alignItems: 'center',
    borderColor: colors.line,
    borderRadius: radius.field,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resultLink: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  resultText: {
    color: colors.ink,
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
  },
  screen: {
    backgroundColor: colors.bg,
    flex: 1,
  },
  seeker: {
    height: 56,
    width: '100%',
  },
  solRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  step: {
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 14,
  },
  stepNumber: {
    color: colors.purpleSoft,
    fontFamily: fonts.monoMedium,
    fontSize: 12,
    letterSpacing: 1,
    paddingTop: 3,
  },
  stepText: {
    flex: 1,
    gap: 2,
  },
  mode: {
    gap: 10,
    marginTop: 32,
  },
  modeLabel: {
    color: colors.muted,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  modeLabelSelected: {
    color: colors.ink,
  },
  modeOption: {
    alignItems: 'center',
    borderRadius: radius.pill,
    flex: 1,
    height: 36,
    justifyContent: 'center',
  },
  modeOptionSelected: {
    backgroundColor: colors.elev3,
  },
  modeTrack: {
    backgroundColor: colors.elev,
    borderColor: colors.line,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    padding: 4,
  },
  steps: {
    gap: 12,
    marginTop: 36,
  },
})
