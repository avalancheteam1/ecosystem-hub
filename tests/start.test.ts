import { test } from 'vitest'
import assert from 'node:assert/strict'
import { AGENT_PROMPT, AGENTS, AGENTS_MD_COMMAND, AVALANCHE_MCP_URL, FUJI, NETWORKS, addressLinks, agentsMarkdown, deployCommands, startMarkdown, QUICKSTART } from '@/app/(site)/start/_lib/content'
import { latencyTone, walletChainParams } from '@/app/(site)/start/_lib/rules'

test('every agent setup connects the Avalanche MCP server', () => {
  for (const a of AGENTS) assert.ok(a.steps.some((s) => s.code?.includes(AVALANCHE_MCP_URL)), a.label)
})

test('wallet params use the hex chain ID and the official RPC', () => {
  const [fuji, mainnet] = NETWORKS
  assert.equal(walletChainParams(fuji).chainId, '0xa869')
  assert.equal(walletChainParams(mainnet).chainId, '0xa86a')
  assert.deepEqual(walletChainParams(fuji).rpcUrls, ['https://api.avax-test.network/ext/bc/C/rpc'])
})

test('start.md carries what an agent needs', () => {
  const md = startMarkdown()
  for (const a of AGENTS) for (const s of a.steps) if (s.code) assert.ok(md.includes(s.code), a.label)
  for (const n of NETWORKS) {
    assert.ok(md.includes(`Chain ID: ${n.chainId}`), n.label)
    for (const r of n.rpcs) assert.ok(md.includes(r.http), r.http)
  }
  assert.ok(md.includes(deployCommands(FUJI)), 'deploy commands')
  assert.ok(!/usdc/i.test(md), 'Circle stays on the page only')
  assert.ok(!md.includes('\u2014'), 'no em dashes')
})

test('deploy commands target the network and its Routescan verifier', () => {
  const cmd = deployCommands(FUJI)
  assert.ok(cmd.includes(FUJI.rpcs[0].http) && cmd.includes(FUJI.verifierUrl))
  assert.ok(cmd.startsWith('source .env') && cmd.includes('"$PRIVATE_KEY"'), 'key from .env, loaded by the shell')
  assert.ok(cmd.includes('--verify'), 'deploy and verify in one step')
})

test('address links go to both explorers', () => {
  assert.deepEqual(addressLinks(FUJI, '0xabc').map((l) => l.href), ['https://build.avax.network/explorer/fuji/c-chain/address/0xabc', 'https://testnet.snowtrace.io/address/0xabc'])
})

test('latency tone', () => {
  assert.equal(latencyTone(null), 'down')
  assert.equal(latencyTone(120), 'fast')
  assert.equal(latencyTone(800), 'slow')
})

test('AGENTS.md has the hard stops', () => {
  const md = agentsMarkdown()
  for (const rule of ['Fuji', 'mainnet', 'Never commit secrets', 'cast wallet new', 'Write only what is true', 'onchain_lookup', AVALANCHE_MCP_URL]) assert.ok(md.includes(rule), rule)
  assert.ok(!md.includes('\u2014'))
})

test('the prompt and curl never overwrite an existing AGENTS.md', () => {
  assert.ok(AGENTS_MD_COMMAND.includes('>> AGENTS.md'))
  assert.ok(AGENT_PROMPT.includes('/start.md') && AGENT_PROMPT.includes('For agents'), 'the prompt points at the agent steps')
  const md = startMarkdown()
  assert.ok(md.includes('## For agents') && md.includes('append'))
  assert.ok(md.includes('restart'), 'MCP servers only load after a restart')
})

test('start.md walks through all six quickstart steps', () => {
  const md = startMarkdown()
  assert.equal(QUICKSTART.length, 6)
  for (const s of QUICKSTART) {
    assert.ok(md.includes(s.title) && md.includes(s.body), s.id)
    if ('href' in s) assert.ok(md.includes(s.href), s.href)
  }
  assert.ok(md.includes('/projects/new'))
})
