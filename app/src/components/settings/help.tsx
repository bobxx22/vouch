"use client";

import { ChevronDown, ExternalLink } from "lucide-react";
import type { ReactNode } from "react";

import { AddressPill } from "@/components/ui/misc";
import { useT } from "@/lib/client/i18n";
import { IS_TEST_NETWORK, PROGRAM_ADDRESS, USDC_MINT } from "@/lib/solana/deployment";

import { SettingsGroup, SettingsHeader } from "./rows";

/** Where the code lives and where problems are reported. */
const REPOSITORY_URL = "https://github.com/bobxx22/vouch";
const ISSUES_URL = `${REPOSITORY_URL}/issues`;

/** Help and about: short answers, the changelog, support, the fine print, the addresses. */
export function HelpSettings() {
  const t = useT();
  const h = t.help;
  const section = t.settingsNav.sections.help;

  return (
    <div>
      <SettingsHeader title={section.title} description={section.description} />

      <SettingsGroup title={h.faq} id="faq">
        {h.faqItems
          .filter((item) => IS_TEST_NETWORK || (item.id !== "faucet" && item.id !== "devnet"))
          .map((item) => (
          <Disclosure key={item.id} id={`faq-${item.id}`} title={item.q}>
            <p>{item.a}</p>
          </Disclosure>
        ))}
      </SettingsGroup>

      <SettingsGroup title={h.whatsNew} id="whats-new">
        <ol className="py-2">
          {h.changes.map((change) => (
            <li key={change.date} className="flex gap-5 border-b border-line py-4 last:border-b-0">
              <span className="eyebrow w-16 shrink-0 pt-1 text-faint">{change.date}</span>
              <ul className="flex min-w-0 flex-col gap-1.5 text-[14px] leading-relaxed text-ink/85">
                {change.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </SettingsGroup>

      <SettingsGroup title={h.support} id="support">
        <div className="py-4">
          <p className="max-w-xl text-[14px] leading-relaxed text-muted">{h.supportBody}</p>
          <OutLink href={ISSUES_URL}>{h.openIssue}</OutLink>
        </div>
      </SettingsGroup>

      <SettingsGroup title={h.legal} id="legal">
        <Disclosure title={h.terms} id="terms">
          <List items={h.termsItems} />
        </Disclosure>
        <Disclosure title={h.privacy} id="privacy-policy">
          <List items={h.privacyItems} />
        </Disclosure>
      </SettingsGroup>

      <SettingsGroup title={h.about} id="about">
        <div className="py-4">
          <p className="max-w-xl text-[14px] leading-relaxed text-muted">{h.aboutBody}</p>
          <dl className="mt-4 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-y border-line py-3">
              <dt className="text-[14px] font-medium">{h.program}</dt>
              <dd>
                <AddressPill value={PROGRAM_ADDRESS} />
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line py-3">
              <dt className="text-[14px] font-medium">{h.mint}</dt>
              <dd>
                <AddressPill value={USDC_MINT} />
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-[14px] leading-relaxed text-muted">{h.license}</p>
          <OutLink href={REPOSITORY_URL}>{h.sourceCode}</OutLink>
        </div>
      </SettingsGroup>
    </div>
  );
}

/** A question or a long text that opens in place: the platform's own disclosure. */
function Disclosure({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <details id={id} data-setting={id ? "" : undefined} className="group scroll-mt-24 border-b border-line">
      <summary className="pressable flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-medium focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{title}</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className="max-w-xl pb-5 text-[14px] leading-relaxed text-muted">{children}</div>
    </details>
  );
}

function List({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex gap-2.5">
          <span className="mt-[9px] size-1 shrink-0 rounded-full bg-faint" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink underline decoration-white/25 underline-offset-4 hover:decoration-white"
    >
      {children}
      <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}
