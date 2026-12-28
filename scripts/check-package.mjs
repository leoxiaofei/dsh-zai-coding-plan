import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = path => readFileSync(join(root, path), 'utf8')
const pkg = JSON.parse(read('package.json'))

assert.equal(pkg.name, 'dsh-zai-coding-plan')
assert.equal(pkg.type, 'module')
assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(pkg.dsh.client.platform, 'web')
assert.equal(pkg.exports['.'], './index.js')
assert.equal(pkg.exports['./client'], './client.js')
assert.equal(pkg.exports['./icon'], './icon.svg')
assert.match(pkg.engines.dsh, /^\^0\.4\.0-rc\.1$/)
assert.ok(pkg.files.includes('index.js') && pkg.files.includes('client.js') && pkg.files.includes('lib'))

for (const file of ['index.js', 'client.js', 'cordis.patch.yml', 'README.md', 'LICENSE', 'icon.svg', 'locale/zh.json', 'locale/en.json', 'THIRD_PARTY_NOTICES.md', 'third_party/ZCode-APACHE-2.0.txt']) {
  assert.ok(existsSync(join(root, file)), `missing ${file}`)
}
assert.ok(read('cordis.patch.yml').includes("name: dsh-zai-coding-plan"))
assert.ok(pkg.files.includes('THIRD_PARTY_NOTICES.md') && pkg.files.includes('third_party/ZCode-APACHE-2.0.txt'))

const icon = read('icon.svg')
assert.ok(statSync(join(root, 'icon.svg')).size <= 256 * 1024)
assert.match(icon, /^<svg[^>]+viewBox="0 0 36 36"/)
assert.ok(!/<(script|style|foreignObject|image|text)\b/i.test(icon), 'icon.svg must be self-contained geometry')

for (const locale of ['zh', 'en']) {
  const data = JSON.parse(read(`locale/${locale}.json`))
  assert.ok(data.meta?.title)
  assert.ok(data.meta?.description && data.meta.description.length > 40)
  assert.equal(data.meta.detail, undefined, 'README fallback is intentional; no detail image is declared')
}

// Verify every client-side translation key exists in both registered dictionaries.
const client = read('client.js')
assert.match(client, /ctx\.inject\(\['remote:zaiCodingPlan'\]/, 'client must inject the colon-qualified remote service key required by DSH 0.4')
assert.ok(!client.includes("ctx.inject(['remote.zaiCodingPlan']"), 'client must not use the removed dot-qualified remote service key')
const zhBlock = client.match(/\n    const zh = \{([\s\S]*?)\n    \}\n\n    const en = \{([\s\S]*?)\n    \}\n\n    const CSS = `/m)
assert.ok(zhBlock, 'could not locate locale dictionaries in client.js')
const evaluate = body => Function(`"use strict"; return ({${body}})`)( )
const zhKeys = new Set(Object.keys(evaluate(zhBlock[1])))
const enKeys = new Set(Object.keys(evaluate(zhBlock[2])))
assert.deepEqual([...zhKeys].sort(), [...enKeys].sort(), 'zh and en dictionaries must contain identical keys')
const used = new Set()
for (const match of client.matchAll(/\bt\(\s*'([^']+)'/g)) used.add(match[1])
const missing = [...used].filter(key => !zhKeys.has(key))
assert.deepEqual(missing, [], `client uses missing translation keys: ${missing.join(', ')}`)

console.log(`package check passed: ${pkg.name}@${pkg.version}; ${used.size} translation keys checked`)
