import Feather from '@expo/vector-icons/Feather'
import type { Address, Instruction } from '@solana/kit'
import { useQueryClient } from '@tanstack/react-query'
import { ReactNode, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { api } from '@/api/client'
import { refreshAfterPayment, useBalances } from '@/api/queries'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { AmountPad } from '@/components/ui/amount-pad'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/kind-tag'
import { PressableScale } from '@/components/ui/pressable-scale'
import { Sheet } from '@/components/ui/sheet'
import { colors, fonts, radius, type } from '@/constants/theme'
import { describeError, isCancelled } from '@/solana/errors'
import type { SendStage } from '@/solana/send'
import { formatUsd, parseUsd, shortAddress } from '@/utils/format'
import { haptics } from '@/utils/haptics'
import { openExplorerTx } from '@/utils/links'

const PRESETS = ['1', '5', '10', '25']

/** The program refuses anything under one cent. */
const PROGRAM_MINIMUM = 10_000n

const STAGE_LABEL: Record<SendStage | 'connecting', string> = {
  confirming: 'Confirming on Solana…',
  connecting: 'Opening your wallet…',
  preparing: 'Preparing the transaction…',
  wallet: 'Approve it in your wallet…',
}

type State =
  | { step: 'amount'; error?: string }
  | { step: 'working'; stage: SendStage | 'connecting' }
  | { step: 'done'; signature: string; amount: bigint }

/**
 * Paying, from the amount to the confirmed transaction: used for contributions and for tips.
 *
 * The amount is typed on the app's own pad. "Pay" builds the program's instruction for the
 * connected wallet (connecting first if needed), hands the transaction to the wallet app over
 * Mobile Wallet Adapter, and waits for the cluster. The result links to Solana Explorer.
 */
export function PaySheet({
  action,
  build,
  children,
  doneCaption,
  eyebrow,
  minimum = PROGRAM_MINIMUM,
  onClose,
  onFaucet,
  rule,
  title,
  visible,
}: {
  /** The verb on the button: "Support", "Tip". */
  action: string
  build: (payer: Address, amount: bigint) => Promise<Instruction[]>
  children?: ReactNode
  /** What the confirmed payment was, after the amount: "to the escrow of @sam". */
  doneCaption: string
  eyebrow: string
  minimum?: bigint
  onClose: () => void
  /** Where "Get test USDC" leads when the wallet cannot afford the payment. */
  onFaucet?: () => void
  /** What happens to the money, in a sentence or two. */
  rule: string
  title: string
  visible: boolean
}) {
  const { account, sendTransaction } = useSeekerWallet()
  const balances = useBalances(account?.address)
  const queryClient = useQueryClient()
  const [amount, setAmount] = useState('5')
  const [state, setState] = useState<State>({ step: 'amount' })

  // A sheet that opens again starts over.
  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) setState({ step: 'amount' })
  }

  const value = parseUsd(amount)
  const tooSmall = value !== null && value < minimum
  const working = state.step === 'working'

  async function pay() {
    if (value === null || tooSmall || working) return
    setState({ stage: account ? 'preparing' : 'connecting', step: 'working' })
    try {
      const signature = await sendTransaction(
        (payer) => build(payer, value),
        (stage) => setState({ stage, step: 'working' }),
      )
      haptics.success()
      setState({ amount: value, signature, step: 'done' })
      refreshAfterPayment(queryClient)
      // Lets the web app update live; the server reads the transaction back from the chain.
      api.reportTransaction(signature).catch(() => undefined)
    } catch (error) {
      if (!isCancelled(error)) haptics.error()
      setState({ error: describeError(error), step: 'amount' })
    }
  }

  if (state.step === 'done') {
    return (
      <Sheet onClose={onClose} visible={visible}>
        <View style={styles.done}>
          <View style={styles.check}>
            <Feather color={colors.bg} name="check" size={30} />
          </View>
          <Text style={[type.statHero, styles.center]}>{formatUsd(state.amount)}</Text>
          <Text style={[type.bodyMuted, styles.center]}>{doneCaption}</Text>
          <Label color={colors.green} text="Confirmed on Solana devnet" />
          <PressableScale onPress={() => openExplorerTx(state.signature)} style={styles.signature}>
            <Text style={styles.signatureText}>{shortAddress(state.signature, 10)}</Text>
            <Feather color={colors.muted} name="arrow-up-right" size={16} />
          </PressableScale>
        </View>
        <View style={styles.actions}>
          <Button
            icon={<Feather color={colors.ink} name="external-link" size={16} />}
            onPress={() => openExplorerTx(state.signature)}
            testID="pay-explorer"
            title="View on Solana Explorer"
            variant="secondary"
          />
          <Button onPress={onClose} testID="pay-done" title="Done" />
        </View>
      </Sheet>
    )
  }

  const error = state.step === 'amount' ? state.error : undefined
  const needsFaucet = Boolean(error && /faucet/i.test(error))

  return (
    <Sheet locked={working} onClose={onClose} visible={visible}>
      <Text style={type.eyebrow}>{eyebrow}</Text>
      <Text numberOfLines={2} style={[type.title, styles.title]}>
        {title}
      </Text>
      {children}

      <View style={styles.amountRow}>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[type.statHero, amount === '' ? styles.placeholder : null]}
          testID="pay-amount"
        >
          ${amount === '' ? '0' : amount}
        </Text>
        <Text style={type.small}>
          {account
            ? balances.data
              ? `${formatUsd(balances.data.usdc)} test USDC in your wallet`
              : 'Reading your balance…'
            : 'Your wallet opens when you confirm'}
        </Text>
      </View>

      <View style={styles.presets}>
        {PRESETS.map((preset) => {
          const selected = amount === preset
          return (
            <PressableScale
              accessibilityRole="button"
              accessibilityState={{ selected }}
              disabled={working}
              feedback="select"
              key={preset}
              onPress={() => setAmount(preset)}
              style={[styles.preset, selected ? styles.presetSelected : null]}
              testID={`pay-preset-${preset}`}
            >
              <Text style={[styles.presetText, selected ? styles.presetTextSelected : null]}>${preset}</Text>
            </PressableScale>
          )
        })}
      </View>

      <View pointerEvents={working ? 'none' : 'auto'} style={working ? styles.dim : null}>
        <AmountPad onChange={setAmount} value={amount} />
      </View>

      <Text numberOfLines={4} style={[type.small, styles.rule]}>
        {rule}
      </Text>

      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error} testID="pay-error">
          {error}
        </Text>
      ) : tooSmall ? (
        <Text style={styles.error}>The minimum is {formatUsd(minimum)}.</Text>
      ) : null}

      {working ? (
        <View accessibilityLiveRegion="polite" style={styles.working} testID="pay-working">
          <ActivityIndicator color={colors.ink} size="small" />
          <Text style={styles.workingText}>{STAGE_LABEL[state.stage]}</Text>
        </View>
      ) : (
        <View style={styles.actions}>
          {needsFaucet && onFaucet ? (
            <Button onPress={onFaucet} testID="pay-faucet" title="Get test USDC" variant="secondary" />
          ) : null}
          <Button
            disabled={value === null || tooSmall}
            onPress={() => void pay()}
            testID="pay-confirm"
            title={value === null ? 'Enter an amount' : `${action} ${formatUsd(value)}`}
          />
        </View>
      )}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  actions: {
    gap: 10,
    marginTop: 14,
  },
  amountRow: {
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
  },
  center: {
    textAlign: 'center',
  },
  check: {
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: 6,
    width: 64,
  },
  dim: {
    opacity: 0.35,
  },
  done: {
    alignItems: 'center',
    gap: 10,
    paddingBottom: 8,
    paddingTop: 12,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 10,
  },
  placeholder: {
    color: colors.faint,
  },
  preset: {
    alignItems: 'center',
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    borderWidth: 1,
    flex: 1,
    height: 38,
    justifyContent: 'center',
  },
  presetSelected: {
    backgroundColor: colors.ink,
    borderColor: colors.ink,
  },
  presetText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  presetTextSelected: {
    color: colors.bg,
  },
  presets: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
    marginTop: 16,
  },
  rule: {
    marginTop: 8,
  },
  signature: {
    alignItems: 'center',
    borderColor: colors.line,
    borderRadius: radius.field,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  signatureText: {
    color: colors.muted,
    fontFamily: fonts.mono,
    fontSize: 13,
  },
  title: {
    marginTop: 6,
  },
  working: {
    alignItems: 'center',
    borderColor: colors.lineStrong,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    height: 52,
    justifyContent: 'center',
    marginTop: 14,
  },
  workingText: {
    color: colors.ink,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
})
