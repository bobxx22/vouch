import { atob, btoa } from 'js-base64'
import { install } from 'react-native-quick-crypto'

/**
 * Globals the Solana libraries expect, set up before anything else is imported.
 *
 * None of them is allowed to stop the app from starting: the payment path of this app hashes
 * with its own SHA-256 (see `solana/pdas.ts`), so a missing native crypto module costs nothing
 * that a supporter would notice.
 */

// `crypto.subtle` and `crypto.getRandomValues`, as the Solana Mobile template sets them up for
// Solana Kit.
try {
  install()
} catch (error) {
  console.warn('react-native-quick-crypto could not be installed', error)
}

// The wallet bridge passes transaction bytes as base64 through `btoa` / `atob`. Hermes has both;
// an engine without them gets the JavaScript versions.
if (typeof globalThis.btoa !== 'function') globalThis.btoa = btoa
if (typeof globalThis.atob !== 'function') globalThis.atob = atob

// Solana Kit decodes text with TextDecoder. Hermes has shipped TextEncoder for longer than
// TextDecoder, so a small UTF-8 decoder stands in on engines that lack one.
if (typeof globalThis.TextDecoder === 'undefined') {
  globalThis.TextDecoder = class TextDecoder {
    decode(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input.buffer ?? input)
      let text = ''
      for (let i = 0; i < bytes.length;) {
        const first = bytes[i++]
        let point = first
        if (first >= 0xf0) {
          point =
            ((first & 0x07) << 18) | ((bytes[i++] & 0x3f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
        } else if (first >= 0xe0) {
          point = ((first & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
        } else if (first >= 0xc0) {
          point = ((first & 0x1f) << 6) | (bytes[i++] & 0x3f)
        }
        text += String.fromCodePoint(point)
      }
      return text
    }
  }
}
