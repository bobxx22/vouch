import { findLeaks, type Leak } from "@/lib/shared/streamer";
import {
  PROGRAM_ADDRESS,
  SLOT_HASHES_SYSVAR,
  USDC_MINT,
  VRF_ORACLE_QUEUE,
  VRF_PROGRAM_ADDRESS,
} from "@/lib/solana/deployment";

/**
 * A check for streamer mode, run in the browser: every text, every attribute a viewer could see
 * (or hover), the tab title and the link-preview tags, searched for wallet addresses, @handles,
 * dollar and SOL amounts and links that name a profile or a post. In development the app puts
 * it on `window.__vouchStreamerScan`; run it on every screen with the mode on.
 */

/** Addresses that belong to everyone, not to a person. */
const PUBLIC_ADDRESSES = [
  PROGRAM_ADDRESS,
  USDC_MINT,
  VRF_PROGRAM_ADDRESS,
  VRF_ORACLE_QUEUE,
  SLOT_HASHES_SYSVAR,
  "11111111111111111111111111111111",
] as string[];

const ATTRIBUTES = ["href", "src", "title", "alt", "aria-label", "aria-description", "placeholder", "value", "content"];

export type Finding = Leak & { where: string };

function describe(element: Element): string {
  const id = element.id ? `#${element.id}` : "";
  const label = element.getAttribute("aria-label");
  return `${element.tagName.toLowerCase()}${id}${label ? `[aria-label="${label.slice(0, 40)}"]` : ""}`;
}

export function scanPage(root: ParentNode = document): Finding[] {
  const findings: Finding[] = [];
  const check = (value: string | null | undefined, where: string) => {
    if (!value) return;
    for (const leak of findLeaks(value, PUBLIC_ADDRESSES)) findings.push({ ...leak, where });
  };

  check(document.title, "document.title");
  const body = root instanceof Document ? root.body : root;
  const walker = document.createTreeWalker(body as Node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (parent && /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(parent.tagName)) continue;
      check(node.textContent, parent ? describe(parent) : "text");
      continue;
    }
    const element = node as Element;
    if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(element.tagName)) continue;
    for (const name of ATTRIBUTES) check(element.getAttribute(name), `${describe(element)} @${name}`);
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      check(element.value, `${describe(element)} value`);
    }
  }
  for (const meta of document.head.querySelectorAll("meta[content]")) {
    check(meta.getAttribute("content"), `meta ${meta.getAttribute("property") ?? meta.getAttribute("name")}`);
  }
  return findings;
}
