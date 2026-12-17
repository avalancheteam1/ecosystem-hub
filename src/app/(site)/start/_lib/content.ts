// Everything a builder (or their AI agent) needs to start on Avalanche. One source for
// /start (page), /start.md and /start/agent-rules.md (agents) and /llms.txt. Verified against build.avax.network,
// hardhat.org, developers.circle.com and each agent's docs on 2026-12-17 (RPCs, WebSockets, MCP tools and the
// Routescan verifier with live calls) - re-check when a vendor renames something.
import { ACADEMY_URL, BUILDER_HUB_URL } from '@/lib/builder-hub'

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://hub.team1.network'
export const AVALANCHE_MCP_URL = 'https://build.avax.network/api/mcp'
export const FAUCET_URL = 'https://go.team1.network/faucet'
const USDC_FAUCET_URL = 'https://faucet.circle.com'
/** Builder Hub sign-up (team1's tracked link). The faucet needs this account. */
const BUILDER_HUB_SIGNUP_URL = BUILDER_HUB_URL
/** Projects are what a hackathon team submits (src/app/(app)/projects). */
export const NEW_PROJECT_PATH = '/projects/new'
/** Not agents.md: that route folder would clash with start/AGENTS.md (this area's rules) on case-insensitive filesystems. */
export const AGENTS_MD_PATH = '/start/agent-rules.md'

/** The prompt builders paste into their coding agent. The steps live in start.md ("For agents"), so the prompt stays one line. */
export const AGENT_PROMPT = `Read ${SITE_URL}/start.md and follow its "For agents" steps to set up this project on the Avalanche Fuji testnet.`

/** For humans who'd rather add the agent rules themselves. Appends, so an existing AGENTS.md survives. */
export const AGENTS_MD_COMMAND = `curl -sL ${SITE_URL}${AGENTS_MD_PATH} >> AGENTS.md`

export const WORKS_WITH = ['Claude Code', 'Codex', 'Cursor', 'Grok', 'ChatGPT', 'Gemini']

/** What the MCP server can look up (its tools/list, 2026-12-17). */
export const MCP_CAN = ['Search the docs', 'RPC methods', 'CLI commands', 'ACPs', 'Console flows and L1 runbooks', 'Balances, contracts and transactions']

/** One option of a switcher (coding agent, deploy target): its steps, either alternatives ("or") or a sequence. */
export type SetupOption = { id: string; label: string; steps: { text: string; code?: string }[]; note?: string; alternatives?: boolean }

const json = (v: unknown) => JSON.stringify(v, null, 2)
const mcpJson = (entry: Record<string, string>) => json({ mcpServers: { avalanche: entry } })

/** How to connect the Avalanche MCP server in each coding agent. Read-only, no API key. */
export const AGENTS: SetupOption[] = [
  {
    id: 'claude-code', label: 'Claude Code', alternatives: true, steps: [
      { text: 'Run this in your project folder', code: `claude mcp add --transport http avalanche ${AVALANCHE_MCP_URL}` },
      { text: 'Add it to .mcp.json at the project root, to share it with your team', code: mcpJson({ type: 'http', url: AVALANCHE_MCP_URL }) },
    ],
  },
  {
    id: 'codex', label: 'Codex', alternatives: true, steps: [
      { text: 'Run this in your terminal', code: `codex mcp add avalanche --url ${AVALANCHE_MCP_URL}` },
      { text: 'Add it to ~/.codex/config.toml', code: `[mcp_servers.avalanche]\nurl = "${AVALANCHE_MCP_URL}"` },
    ],
  },
  {
    id: 'grok', label: 'Grok Build / Cursor', alternatives: true, steps: [
      { text: 'Grok Build app (formerly Cursor): add this to .cursor/mcp.json in your project, or to ~/.cursor/mcp.json', code: mcpJson({ url: AVALANCHE_MCP_URL }) },
      { text: 'Grok CLI: run this in your project folder', code: `grok mcp add --transport http avalanche ${AVALANCHE_MCP_URL}` },
      { text: 'grok.com: open grok.com/connectors → New Connector → Custom, and paste the URL', code: AVALANCHE_MCP_URL },
    ],
  },
  {
    id: 'claude-app', label: 'Claude app', alternatives: true, steps: [
      { text: 'Claude on the web, desktop and mobile: open claude.ai/customize/connectors → Add custom connector, and paste the URL', code: AVALANCHE_MCP_URL },
    ],
    note: 'On Team and Enterprise plans an owner adds the connector first, under Organization settings → Connectors.',
  },
  {
    id: 'chatgpt', label: 'ChatGPT', alternatives: true, steps: [
      { text: 'In ChatGPT on the web: open chatgpt.com/plugins → + → Add custom MCP server, choose "No authentication" and paste the URL. Then install it and use it in a chat', code: AVALANCHE_MCP_URL },
    ],
  },
  {
    id: 'gemini', label: 'Gemini', alternatives: true, steps: [
      { text: 'Antigravity CLI', code: `agy mcp add avalanche ${AVALANCHE_MCP_URL}` },
      { text: 'Gemini CLI', code: `gemini mcp add --transport http avalanche ${AVALANCHE_MCP_URL}` },
    ],
  },
  {
    id: 'other', label: 'Others', alternatives: true, steps: [
      { text: 'VS Code (Copilot), Devin and most other agents take a remote MCP server by URL (Streamable HTTP, no auth)', code: AVALANCHE_MCP_URL },
      { text: 'No MCP support? Give your agent the docs as text instead', code: `${SITE_URL}/start.md\nhttps://build.avax.network/llms-full.txt` },
    ],
    note: 'Add .md to any build.avax.network docs URL to get it as Markdown.',
  },
]

export type Rpc = { provider: string; http: string; ws?: string }
export type Network = { id: 'fuji' | 'mainnet'; name: string; label: string; chainId: number; rpcs: Rpc[]; explorers: { label: string; href: string }[]; verifierUrl: string }

export const FUJI: Network = {
  id: 'fuji', name: 'Avalanche Fuji C-Chain', label: 'Fuji testnet', chainId: 43113,
  rpcs: [
    { provider: 'Avalanche (official)', http: 'https://api.avax-test.network/ext/bc/C/rpc', ws: 'wss://api.avax-test.network/ext/bc/C/ws' },
    { provider: 'PublicNode', http: 'https://avalanche-fuji-c-chain-rpc.publicnode.com', ws: 'wss://avalanche-fuji-c-chain-rpc.publicnode.com' },
    { provider: 'dRPC', http: 'https://avalanche-fuji.drpc.org' },
  ],
  explorers: [{ label: 'Avalanche Explorer', href: 'https://build.avax.network/explorer/fuji/c-chain' }, { label: 'Snowtrace', href: 'https://testnet.snowtrace.io' }],
  // Routescan's Etherscan-compatible API: verified source shows on Snowtrace.
  verifierUrl: 'https://api.routescan.io/v2/network/testnet/evm/43113/etherscan',
}

const MAINNET: Network = {
  id: 'mainnet', name: 'Avalanche C-Chain', label: 'Mainnet', chainId: 43114,
  rpcs: [
    { provider: 'Avalanche (official)', http: 'https://api.avax.network/ext/bc/C/rpc', ws: 'wss://api.avax.network/ext/bc/C/ws' },
    { provider: 'PublicNode', http: 'https://avalanche-c-chain-rpc.publicnode.com', ws: 'wss://avalanche-c-chain-rpc.publicnode.com' },
    { provider: 'dRPC', http: 'https://avalanche.drpc.org' },
    { provider: '1RPC', http: 'https://1rpc.io/avax/c' },
  ],
  explorers: [{ label: 'Avalanche Explorer', href: 'https://build.avax.network/explorer/mainnet/c-chain' }, { label: 'Snowtrace', href: 'https://snowtrace.io' }],
  verifierUrl: 'https://api.routescan.io/v2/network/mainnet/evm/43114/etherscan',
}

export const NETWORKS = [FUJI, MAINNET]


/** The six quickstart steps: all in start.md; the page shows the first three as Setup and uses the project step in Submit. */
export const QUICKSTART = [
  { id: 'builder-hub', title: 'Create a Builder Hub account', body: 'Your account on the Avalanche Builder Hub: the faucet needs it, and it opens docs, courses and grants.', href: BUILDER_HUB_SIGNUP_URL },
  { id: 'wallet', title: 'Add Fuji to your wallet', body: 'Core, MetaMask, Rabby or any EVM wallet. Use a fresh wallet for testing, never your main one.' },
  // Builder Hub faucet rules (checked 2026-12-17): login needed (step 1), 0.5 AVAX/day, refused above 1 AVAX, no coupon.
  { id: 'faucet', title: 'Get Fuji test AVAX', body: 'Connect your wallet on the faucet. You get 0.5 AVAX per day, and wallets that already hold more than 1 AVAX are refused. No coupon needed.', href: FAUCET_URL },
  { id: 'ai', title: 'Connect your AI', body: 'One command connects your coding agent to the Avalanche MCP server: docs, RPC methods and on-chain reads.' },
  { id: 'deploy', title: 'Deploy and verify', body: 'Set up a project, deploy with Foundry or Hardhat and verify, so your source shows on Snowtrace and the Avalanche Explorer.' },
  { id: 'project', title: 'Create your project', body: 'Your project in the team1 Ecosystem Hub: team, GitHub repo, deployed contracts and demo in one place. Submit it to hackathons and grants from there, and keep it up to date as you build.', href: `${SITE_URL}${NEW_PROJECT_PATH}` },
] as const

/** Both explorers use /address/<0x…> (Avalanche Explorer and Snowtrace). */
export const addressLinks = (n: Network, address: string) => n.explorers.map((e) => ({ label: e.label, href: `${e.href}/address/${address}` }))

/** From zero to a funded Fuji deployer with Foundry. `forge init` creates src/Counter.sol and ignores .env. */
const FOUNDRY_SETUP = `curl -L https://foundry.paradigm.xyz | bash && foundryup
forge init my-project && cd my-project
cast wallet new                      # a fresh key, for Fuji only
echo "PRIVATE_KEY=<private key printed above>" > .env`

/** Deploy and verify in one step with Foundry. `source .env` first: the shell expands $PRIVATE_KEY, not forge. */
export function deployCommands(n: Network) {
  return `source .env
forge create src/Counter.sol:Counter --rpc-url ${n.rpcs[0].http} \\
  --private-key "$PRIVATE_KEY" --broadcast \\
  --verify --verifier-url '${n.verifierUrl}' --etherscan-api-key verifyContract`
}

/** Hardhat 3 config for one network (hardhat.org/docs/guides/deployment and /smart-contract-verification), Routescan as the
 *  explorer. The key lives in Hardhat's keystore, not in the file. */
const hardhatConfig = (n: Network) => `import { configVariable, defineConfig } from "hardhat/config";

export default defineConfig({
  networks: {
    ${n.id}: {
      type: "http",
      chainType: "l1",
      url: "${n.rpcs[0].http}",
      accounts: [configVariable("${n.id.toUpperCase()}_PRIVATE_KEY")],
    },
  },
  chainDescriptors: {
    ${n.chainId}: {
      name: "${n.name}",
      blockExplorers: {
        etherscan: { name: "Snowtrace", url: "${n.explorers[1].href}", apiUrl: "${n.verifierUrl}" },
      },
    },
  },
  verify: { etherscan: { apiKey: "verifyContract" } },
});`

const hardhatCommands = (n: Network) => `npx hardhat keystore set ${n.id.toUpperCase()}_PRIVATE_KEY
npx hardhat ignition deploy ignition/modules/Counter.ts --network ${n.id} --verify`


const CONSTRUCTOR_NOTE = 'Constructor arguments: add --constructor-args <args> as the last flag.'

/** Deploy and verify, per target. */
export const DEPLOY_OPTIONS: SetupOption[] = [
  { id: 'foundry-fuji', label: 'Foundry · Fuji', steps: [{ text: 'Deploy and verify in one step', code: deployCommands(FUJI) }], note: CONSTRUCTOR_NOTE },
  { id: 'foundry-mainnet', label: 'Foundry · Mainnet', steps: [{ text: 'Only when you ship: the same, on mainnet', code: deployCommands(MAINNET) }], note: CONSTRUCTOR_NOTE },
  { id: 'hardhat-fuji', label: 'Hardhat · Fuji', steps: [{ text: 'Hardhat 3: hardhat.config.ts', code: hardhatConfig(FUJI) }, { text: 'Store the key, then deploy and verify with Ignition', code: hardhatCommands(FUJI) }] },
  { id: 'hardhat-mainnet', label: 'Hardhat · Mainnet', steps: [{ text: 'Only when you ship: hardhat.config.ts for mainnet', code: hardhatConfig(MAINNET) }, { text: 'Store the key, then deploy and verify with Ignition', code: hardhatCommands(MAINNET) }] },
]

/** Frontend: viem (and wagmi, which uses viem's chains) ship both networks. */
const VIEM_CHAINS = `import { avalanche, avalancheFuji } from 'viem/chains'`

/** Default stack when the builder doesn't name one. */
const DEFAULT_STACK = 'Foundry and OpenZeppelin for contracts, Next.js with wagmi and viem for the frontend'

/** Circle USDC on the C-Chain (developers.circle.com/stablecoins/usdc-contract-addresses). 6 decimals. */
export const USDC = [
  { network: FUJI, address: '0x5425890298aed601595a70AB815c96711a31Bc65' },
  { network: MAINNET, address: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E' },
]

type StartLink = { label: string; href: string; body?: string }

export const CIRCLE_LINKS: StartLink[] = [
  { label: 'USDC faucet', href: USDC_FAUCET_URL },
  { label: 'Transfer quickstart', href: 'https://developers.circle.com/stablecoins/quickstarts/transfer-usdc-evm' },
  { label: 'CCTP', href: 'https://developers.circle.com/cctp' },
]

export const BUILD_LINKS: StartLink[] = [
  { label: 'Docs', href: 'https://go.team1.network/docs', body: 'C-Chain, L1s, interop and APIs.' },
  { label: 'Academy', href: ACADEMY_URL, body: 'Free courses, from your first contract to your own L1.' },
  { label: 'Console', href: 'https://build.avax.network/console', body: 'Launch and manage L1s, validators and ICM.' },
  { label: 'Avalanche SDK', href: 'https://build.avax.network/docs/tooling/avalanche-sdk', body: 'TypeScript SDK for wallets, chains and interop.' },
  { label: 'Integrations', href: 'https://build.avax.network/integrations', body: 'Oracles, indexers, wallets and more.' },
  // ponytail: same URL as CASCADE_URL in @/lib/cascade; that module is server-only, which would break this file's tests
  { label: 'Cascade', href: 'https://cascade.team1.network', body: 'Every live project on Avalanche: see what exists, find partners.' },
]

/** Developer tools for the Build section (checked 2026-12-17); docs and courses are in BUILD_LINKS. A row can hold related links. */
type ToolkitItem = { links: { label: string; href: string }[]; body: string }
export const BUILDER_TOOLKIT: ToolkitItem[] = [
  { links: [{ label: 'Builder Hub', href: BUILDER_HUB_URL }, { label: 'Console', href: 'https://build.avax.network/console' }], body: 'Docs and academy, and the console for L1s, validators and ICM.' },
  { links: [{ label: 'Fuji faucet', href: FAUCET_URL }], body: 'Test AVAX: 0.5 per day with a Builder Hub login.' },
  { links: [{ label: 'Avalanche L1s', href: 'https://build.avax.network/docs/avalanche-l1s' }, { label: 'Create an L1', href: 'https://build.avax.network/console/layer-1/create' }], body: 'Your own chain: when it makes sense, then launch a test L1 from the console.' },
  { links: [{ label: 'ICM / ICTT', href: 'https://build.avax.network/docs/cross-chain' }], body: 'Messages and tokens between L1s.' },
  { links: [{ label: 'Foundry', href: 'https://book.getfoundry.sh' }, { label: 'Hardhat', href: 'https://hardhat.org/docs' }], body: 'Solidity testing and deployment.' },
]

const mdLinks = (list: StartLink[]) => list.map((l) => `- [${l.label}](${l.href})${l.body ? `: ${l.body}` : ''}`).join('\n')
const fence = (code: string, lang = '') => `\`\`\`${lang}\n${code}\n\`\`\``

function mdNetwork(n: Network) {
  return `### ${n.label}: ${n.name}

- Chain ID: ${n.chainId} (0x${n.chainId.toString(16)})
- Gas token: AVAX (18 decimals)
- RPC: ${n.rpcs.map((r) => `${r.http} (${r.provider})`).join(', ')}
- WebSocket: ${n.rpcs.filter((r) => r.ws).map((r) => `${r.ws} (${r.provider})`).join(', ')}
- Explorers: ${n.explorers.map((e) => `${e.href} (${e.label})`).join(', ')}
- Contract verification API (Routescan, Etherscan-compatible): ${n.verifierUrl}`
}

/** The page as Markdown, for agents (/start.md, "Copy page"). Pure. */
export function startMarkdown(): string {
  return `# Start building on Avalanche

Everything a builder or AI coding agent needs to start on Avalanche: MCP server, networks, faucet, project setup, deploying and docs. From the team1 Ecosystem Hub (${SITE_URL}/start). Hackathons and events: ${SITE_URL}/events

## For agents

1. Add the rules from ${SITE_URL}${AGENTS_MD_PATH} to AGENTS.md in this repo: create it, or append and keep what is there. Follow them.
2. If the Avalanche MCP server is not connected, add it for the human (commands below) and tell them to restart you; MCP servers added during a session only load after a restart. Until then use https://build.avax.network/llms.txt.
3. Set up the project for the Avalanche Fuji testnet (chain ID ${FUJI.chainId}). Default stack unless the human picks another: ${DEFAULT_STACK}.
4. Tell the human what you configured and what they need to do (for example, fund the deployer address from the faucet).

## Quickstart

${QUICKSTART.map((s, i) => `${i + 1}. **${s.title}**: ${s.body}${'href' in s ? ` ${s.href}` : ' (below)'}`).join('\n')}

## Avalanche MCP server

URL: ${AVALANCHE_MCP_URL}

Read-only, no API key, Streamable HTTP. Can: ${MCP_CAN.join(', ')}. A server added during a session only loads after the agent restarts.

${AGENTS.map((a) => `### ${a.label}\n\n${a.steps.map((s) => `${s.text}${s.code ? `:\n\n${fence(s.code)}` : ''}`).join(a.alternatives ? '\n\nOr:\n\n' : '\n\n')}${a.note ? `\n\n${a.note}` : ''}`).join('\n\n')}

## Networks (C-Chain: Avalanche's EVM chain, 0x addresses)

${NETWORKS.map(mdNetwork).join('\n\n')}

Frontend (viem and wagmi):

${fence(VIEM_CHAINS, 'ts')}

## Set up a project (Foundry)

Then send test AVAX from the faucet to the new address.

${fence(FOUNDRY_SETUP, 'sh')}

## Deploy and verify (Foundry)

Verified source shows on Snowtrace and the Avalanche Explorer. ${CONSTRUCTOR_NOTE}

Fuji:

${fence(deployCommands(FUJI), 'sh')}

Mainnet, only when the human ships:

${fence(deployCommands(MAINNET), 'sh')}

## Hardhat 3 instead

Fuji, hardhat.config.ts:

${fence(hardhatConfig(FUJI), 'ts')}

${fence(hardhatCommands(FUJI), 'sh')}

Mainnet, only when the human ships, hardhat.config.ts:

${fence(hardhatConfig(MAINNET), 'ts')}

${fence(hardhatCommands(MAINNET), 'sh')}

## Builder toolkit

${BUILDER_TOOLKIT.map((t) => `- ${t.links.map((l) => `[${l.label}](${l.href})`).join(' / ')}: ${t.body}`).join('\n')}

## Docs and tools

${mdLinks(BUILD_LINKS)}
- Avalanche docs for agents: https://build.avax.network/llms.txt (full text: https://build.avax.network/llms-full.txt)
`
}

/** Rules for coding agents working in a builder's repo (/start/agent-rules.md). Pure. */
export function agentsMarkdown(): string {
  return `# Building on Avalanche: rules for coding agents

Add these rules to AGENTS.md in the repo. Setup, networks and docs: ${SITE_URL}/start.md

## Look it up, don't guess

Use the Avalanche MCP server (${AVALANCHE_MCP_URL}) before guessing: \`docs_search\` and \`docs_fetch\` for docs, \`rpc_lookup_method\` for RPC methods, \`cli_lookup_command\` for CLI commands, \`onchain_lookup\` for addresses, contracts and transactions. If it isn't connected, read https://build.avax.network/llms.txt. Snowtrace blocks automated requests: read chain data through the MCP server or the Avalanche Explorer (build.avax.network/explorer).

## Rules

1. Build and test on the Fuji testnet (chain ID ${FUJI.chainId}, RPC ${FUJI.rpcs[0].http}). Mainnet only when the human asks for it.
2. Ask the human first before you deploy to mainnet, spend real funds, make the repo public, force-push, or submit a hackathon entry, form or pull request.
3. Never commit secrets. Private keys and API keys go in \`.env\` (listed in \`.gitignore\`). Create the deployer as a fresh Fuji-only key with \`cast wallet new\`, write it to \`.env\` yourself and give the human only the address to fund from the faucet. Never ask for a seed phrase or the human's own private key in chat.
4. Write only what is true. Never invent addresses, transaction hashes, links, metrics or test results. Record every deployment with chain ID, address and deploy transaction.
5. Verify every deployed contract, so its source shows on the explorers (see "Deploy and verify" in start.md).
6. Every function that moves funds gets a test, including the failure path. Run the tests before you say something works.
7. Keep the README in step with the code: what it does, how to run it, deployed addresses on which network.
`
}
