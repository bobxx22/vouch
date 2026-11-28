import { install } from 'react-native-quick-crypto'

// `crypto.subtle` and `crypto.getRandomValues` for @solana/kit: deriving a program address
// hashes its seeds with SHA-256 through WebCrypto.
install()

// @solana/kit decodes text with TextDecoder. Hermes has shipped TextEncoder for longer than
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
