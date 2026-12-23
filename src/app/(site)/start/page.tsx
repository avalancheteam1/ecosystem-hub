import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowDown, ArrowRight, ArrowUpRight, Bot, Droplets, FileCode2, History, Layers } from 'lucide-react'
import { CopyButton } from '@/components/copy-button'
import { SectionHeading } from '@/components/section-heading'
import { Button } from '@/components/ui/button'
import { canonical } from '@/lib/metadata'
import { CodeBlock } from './_components/code-block'
import { Copyable } from './_components/copyable'
import { NetworkPanel } from './_components/network-panel'
import { SetupSteps } from './_components/setup-steps'
import { SetupSwitch } from './_components/setup-switch'
import { AddNetworkButton, AddUsdcButton } from './_components/wallet-buttons'
import {
  AGENT_PROMPT, AGENTS, AGENTS_MD_COMMAND, AGENTS_MD_PATH, AVALANCHE_MCP_URL, BUILD_LINKS, BUILDER_TOOLKIT, CIRCLE_LINKS, DEPLOY_OPTIONS, FAUCET_URL, FUJI,
  MCP_CAN, NETWORKS, NEW_PROJECT_PATH, QUICKSTART, USDC, WORKS_WITH, addressLinks,
} from './_lib/content'

export const metadata: Metadata = {
  title: 'Start building on Avalanche',
  description: 'Connect Claude, Codex, Cursor, Grok or ChatGPT to the Avalanche MCP server, get Fuji test AVAX, and find RPC endpoints, explorers and how to deploy and verify.',
  ...canonical('/start'),
}

const SECTIONS = [['setup', 'Setup'], ['ai', 'AI agents'], ['build', 'Build and deploy'], ['submit', 'Submit'], ['resources', 'Resources']] as const

const ext = { target: '_blank', rel: 'noreferrer' } as const
const Dot = () => <span className="text-brand">.</span>
/** Two-tone section title: the thing, then what it gets you. */
const Title = ({ main, sub }: { main: string; sub: string }) => <>{main}<br /><span className="text-fg-faint">{sub}</span><Dot /></>

function ExtLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return <a href={href} {...ext} className={`group inline-flex min-h-11 items-center gap-1.5 hover:text-fg-heading ${className ?? 'text-fg-body'}`}>{children} <ArrowUpRight className="arrow-nudge size-3.5 text-fg-faint" aria-hidden /></a>
}

/** Terminal-style block: a caption and the text to paste (the copy button sits in the card's footer). */
function PasteBlock({ caption, value }: { caption: string; value: string }) {
  return (
    <div>
      <p className="border-b border-line px-4 py-2.5 font-mono text-xs text-fg-muted"><span className="text-brand">&gt;_</span> {caption}</p>
      <p className="flex gap-3 px-4 py-4 font-mono text-sm leading-relaxed text-fg-heading">
        <span aria-hidden className="text-brand">›</span><span className="min-w-0 [overflow-wrap:anywhere]">{value}</span>
      </p>
    </div>
  )
}

/** Why builders keep their project in the hub (Submit section). */
const SUBMIT_POINTS = [
  { icon: Layers, title: 'One project, every program', body: 'Submit the same project to hackathons, Mini Grants and Developer Tooling. No form to fill in twice.' },
  { icon: FileCode2, title: 'Repo and contracts', body: 'Add your GitHub repo and your deployed contract addresses, so judges can read the code and check it on-chain.' },
  { icon: History, title: 'Keep it up to date', body: 'Edit it whenever you ship. Every submission saves a version, so judges see what you sent and you keep building.' },
]

/** QUICKSTART step text by id: the sections below follow its order. */
const step = (id: (typeof QUICKSTART)[number]['id']) => QUICKSTART.find((x) => x.id === id)!

/** Builder kit for hackathon participants and their AI agents. Same content as /start.md (./_lib/content.ts). */
export default function StartPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div aria-hidden className="pointer-events-none absolute -top-40 right-[-10%] h-[36rem] w-[36rem] rounded-full bg-brand/15 blur-[120px]" />
        <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" />
        <div className="container-page relative grid gap-12 py-16 sm:py-24 lg:grid-cols-12 lg:items-center lg:gap-10">
          <div className="lg:col-span-6">
            <p className="meta animate-fade-in-up">Builder kit · for you and your AI</p>
            <h1 className="animate-fade-in-up mt-4 max-w-[12ch] text-[clamp(2.75rem,6.5vw,4.75rem)] leading-[1.02] tracking-[-0.02em] [animation-delay:80ms]">
              Start building on Avalanche<Dot />
            </h1>
            <p className="animate-fade-in-up mt-6 max-w-[46ch] text-lg text-fg-body [animation-delay:160ms]">
              Test AVAX, network details, deploy commands and an AI agent that knows Avalanche. Everything for your hackathon, on one page.
            </p>
            <div className="animate-fade-in-up mt-8 flex flex-col gap-3 [animation-delay:240ms] sm:flex-row sm:flex-wrap">
              <Button asChild size="lg"><a href={FAUCET_URL} {...ext}><Droplets aria-hidden /> Get test AVAX</a></Button>
              <Button asChild size="lg" variant="outline"><a href="#ai"><Bot aria-hidden /> Connect your AI <ArrowDown aria-hidden /></a></Button>
            </div>
          </div>

          <div className="animate-fade-in-up lg:col-span-6 [animation-delay:320ms]">
            <div className="overflow-hidden rounded-xl border border-line bg-surface-1/90 shadow-glow backdrop-blur-sm">
              <PasteBlock caption="paste into your coding agent" value={AGENT_PROMPT} />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line bg-surface-2 px-4 py-3 text-sm">
                <ExtLink href="/start.md">start.md</ExtLink>
                <ExtLink href={AGENTS_MD_PATH}>agent-rules.md</ExtLink>
                <ExtLink href="/llms.txt">llms.txt</ExtLink>
                <CopyButton value={AGENT_PROMPT} label="Copy prompt" size="default" variant="outline" className="ml-auto">Copy prompt</CopyButton>
              </div>
            </div>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
              <span className="meta">Works with</span>
              {WORKS_WITH.join(' · ')}
            </p>
          </div>
        </div>
      </section>

      <nav aria-label="Sections" className="sticky top-16 z-30 border-b border-line bg-surface-0/90 backdrop-blur-md">
        <ul className="no-scrollbar container-page flex gap-1 overflow-x-auto overflow-y-hidden">
          {SECTIONS.map(([id, label]) => (
            <li key={id}><a href={`#${id}`} className="inline-flex min-h-12 items-center px-3 text-sm whitespace-nowrap text-fg-muted transition-colors first:pl-0 hover:text-fg-heading">{label}</a></li>
          ))}
        </ul>
      </nav>

      {/* html has scroll-padding-top for the header; scroll-mt-16 adds the section nav */}
      <div className="container-page space-y-24 py-16 sm:py-24 [&>section]:scroll-mt-16">
        <section id="setup" aria-labelledby="setup-h">
          <SectionHeading id="setup-h" title={<Title main="Ready to build" sub="in four steps" />}>
            An account, Fuji in your wallet, free test AVAX and an AI that knows Avalanche. A few minutes, then you can build.
          </SectionHeading>
          <SetupSteps next={{ href: '#ai', title: 'Connect your AI' }} steps={[
            { ...step('builder-hub'), action: <Button asChild><a href={QUICKSTART[0].href} {...ext}>Sign up on the Builder Hub <ArrowUpRight aria-hidden /></a></Button> },
            { ...step('wallet'), action: <AddNetworkButton network={FUJI} variant="default" /> },
            { ...step('faucet'), action: <Button asChild><a href={FAUCET_URL} {...ext}><Droplets aria-hidden /> Open the faucet <ArrowUpRight aria-hidden /></a></Button> },
          ]} />
        </section>

        <section id="ai" aria-labelledby="ai-h">
          <SectionHeading id="ai-h" title={<Title main="Connect your AI" sub="in one command" />}>
            MCP lets your AI tool call Avalanche lookups: the docs, RPC and CLI reference, console flows and on-chain reads. Read-only, free, no API key. Restart your agent after adding it.
          </SectionHeading>
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="min-w-0 rounded-xl border border-line bg-surface-2 p-4 sm:p-6">
              <SetupSwitch label="Your coding agent" options={AGENTS} />
            </div>
            <aside className="space-y-6 self-start rounded-xl border border-line bg-surface-2 p-6">
              <div>
                <h3 className="meta">MCP server URL</h3>
                <CodeBlock value={AVALANCHE_MCP_URL} label="MCP URL" className="mt-2" />
              </div>
              <div>
                <h3 className="meta">Your agent can</h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {MCP_CAN.map((c) => <li key={c} className="rounded-full border border-line px-3 py-1 text-sm text-fg-body">{c}</li>)}
                </ul>
              </div>
              <div className="border-t border-line pt-5">
                <h3 className="meta">Agent rules for your repo</h3>
                <p className="mt-1 mb-2 text-sm text-fg-muted">Fuji first, no keys in git, ask before mainnet, nothing made up. Appends to AGENTS.md.</p>
                <CodeBlock value={AGENTS_MD_COMMAND} label="agent rules command" />
              </div>
            </aside>
          </div>
        </section>

        <section id="build" aria-labelledby="build-h">
          <SectionHeading id="build-h" title={<Title main="Build, deploy and verify" sub="on Avalanche" />}>
            Network details and RPC endpoints with live status, then deploy and verify with Foundry or Hardhat, on Fuji first, so judges can read your contract on Snowtrace and the Avalanche Explorer.
          </SectionHeading>
          <div className="space-y-12">
            <div>
              <h3 className="mb-4 text-xl">Networks and RPC endpoints</h3>
              <NetworkPanel networks={NETWORKS} />
            </div>
            <div className="space-y-4">
              <h3 className="text-xl">Deploy and verify</h3>
              <div className="rounded-xl border border-line bg-surface-2 p-4 sm:p-6">
                <SetupSwitch label="Deploy target" options={DEPLOY_OPTIONS} />
              </div>
            </div>
            <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
              <div>
                <h3 className="text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.05] tracking-[-0.012em]"><Title main="Builder toolkit" sub="to keep open" /></h3>
                <p className="mt-4 max-w-[44ch] text-fg-muted">The links you keep open while building: Builder Hub and console, faucet, your own L1, cross-chain messaging and the Solidity toolchains.</p>
              </div>
              <ul className="divide-y divide-line border-y border-line">
                {BUILDER_TOOLKIT.map((item) => (
                  <li key={item.links[0].href} className="py-3">
                    <p className="flex flex-wrap items-center gap-x-1.5">
                      {item.links.map((l, i) => (
                        <span key={l.href} className="inline-flex items-center gap-x-1.5">
                          {i > 0 && <span aria-hidden className="text-fg-faint">/</span>}
                          <ExtLink href={l.href} className="text-fg-heading">{l.label}</ExtLink>
                        </span>
                      ))}
                    </p>
                    <p className="text-sm text-fg-muted">{item.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="submit" aria-labelledby="submit-h">
          <SectionHeading id="submit-h" title={<Title main="Submit your project" sub="in the Ecosystem Hub" />}>
            {step('project').body}
          </SectionHeading>
          <ul className="grid gap-4 md:grid-cols-3">
            {SUBMIT_POINTS.map(({ icon: Icon, title, body }) => (
              <li key={title} className="rounded-xl border border-line bg-surface-2 p-6">
                <Icon className="size-6 text-brand" aria-hidden />
                <h3 className="mt-4 text-lg">{title}</h3>
                <p className="mt-1 text-sm text-fg-muted">{body}</p>
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button asChild size="lg"><Link href={NEW_PROJECT_PATH}>Create your project <ArrowRight aria-hidden /></Link></Button>
            <Button asChild size="lg" variant="outline"><Link href="/events">Find a hackathon <ArrowRight aria-hidden /></Link></Button>
          </div>
        </section>

        <section id="resources" aria-labelledby="resources-h">
          <SectionHeading id="resources-h" title={<Title main="Resources" sub="for later" />}>Documentation, courses and the console live on the Avalanche Builder Hub.</SectionHeading>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {BUILD_LINKS.map((l) => (
              <li key={l.href}>
                <a href={l.href} {...ext} className="group flex h-full flex-col rounded-xl border border-line bg-surface-2 p-5 transition duration-200 hover:-translate-y-0.5 hover:border-brand hover:shadow-glow">
                  <span className="flex items-center justify-between gap-2 text-lg text-fg-heading">{l.label} <ArrowUpRight className="arrow-nudge size-4 shrink-0 text-fg-faint" aria-hidden /></span>
                  {l.body && <span className="mt-1 text-sm text-fg-muted">{l.body}</span>}
                </a>
              </li>
            ))}
          </ul>

          <div className="mt-6 rounded-xl border border-line bg-surface-2 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h3 className="text-lg">Circle USDC</h3>
              <div className="flex flex-wrap gap-x-4 text-sm">{CIRCLE_LINKS.map((l) => <ExtLink key={l.href} href={l.href} className="text-fg-muted">{l.label}</ExtLink>)}</div>
            </div>
            <ul className="mt-2 divide-y divide-line">
              {USDC.map((u) => (
                <li key={u.address} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <p className="meta">{u.network.label} · 6 decimals</p>
                    <Copyable value={u.address} label={`${u.network.label} USDC address`} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 text-sm">
                    {addressLinks(u.network, u.address).map((l) => <ExtLink key={l.href} href={l.href}>{l.label}</ExtLink>)}
                    <AddUsdcButton network={u.network} address={u.address} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

      </div>
    </>
  )
}
