// Counts the clicks from the first page to a confirmed order, and the size of the first visit. Run by measure.py.
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
const { chromium } = createRequire(import.meta.url)('playwright')

const url = process.argv[2]
const samples = await (await fetch(`${url}/api/orders/samples`)).json()
const sample = id => samples.find(item => item.id === id)
const browser = await chromium.launch()
const result = {}

const before = {
  async sample(page, click, id) {
    await click(page.getByRole('link', { name: 'New order' }).first())
    await click(page.locator('#sample'))
    await click(page.getByRole('option', { name: sample(id).title }))
    await click(page.getByRole('button', { name: 'Create order draft' }))
  },
  async paste(page, click, email) {
    await click(page.getByRole('link', { name: 'New order' }).first())
    await click(page.locator('#email'))
    await page.locator('#email').fill(email)
    await click(page.getByRole('button', { name: 'Create order draft' }))
  },
  async check(page, click, product) {
    await click(page.getByRole('checkbox', { name: 'Customer matches the email.' }))
    await click(page.getByRole('checkbox', { name: /I checked this address/ }))
    if (product) {
      await click(page.locator('#product-0'))
      await click(page.getByRole('option', { name: product }))
    }
    await click(page.getByRole('checkbox', { name: 'Product and quantity match the email.' }))
    await click(page.getByRole('button', { name: /Save & check|Review checks/ }).first())
    await click(page.getByRole('button', { name: 'Confirm order' }))
  },
}
const after = {
  async sample(page, click, id) { await click(page.getByRole('button', { name: sample(id).title })) },
  async paste(page, click, email) {
    await click(page.locator('#email'))
    await page.locator('#email').fill(email)
    await click(page.getByRole('button', { name: 'Check the order' }))
  },
  async check(page, click, product) {
    await click(page.getByRole('button', { name: /^Approve: Customer/ }))
    if (product) await click(page.getByRole('button', { name: product }))
    await click(page.getByRole('button', { name: /^Approve: Product/ }))
    await click(page.getByRole('button', { name: /^Approve: Deliver to/ }))
    await click(page.getByRole('button', { name: 'Confirm order' }))
  },
}

async function run(name, start, product) {
  const page = await (await browser.newContext()).newPage()
  page.setDefaultTimeout(10000)
  const files = []
  page.on('response', response => files.push(response))
  await page.goto(url)
  await page.waitForLoadState('networkidle')
  const steps = await page.getByRole('link', { name: 'New order' }).count() ? before : after
  if (!('first visit, kB' in result)) {
    const sizes = { script: 0, styles: 0, fonts: 0 }
    for (const file of files) {
      const kind = { '.js': 'script', '.css': 'styles', 'ff2': 'fonts' }[new URL(file.url()).pathname.match(/(\.js|\.css|ff2)$/)?.[1]]
      // Fonts are already compressed. A host normally compresses the rest.
      if (kind) sizes[kind] += kind === 'fonts' ? (await file.body()).length : gzipSync(await file.body()).length
    }
    for (const [kind, size] of Object.entries(sizes)) result[`${kind}, compressed kB`] = +(size / 1000).toFixed(1)
    result['first visit, kB'] = +(Object.values(sizes).reduce((sum, size) => sum + size) / 1000).toFixed(1)
  }
  let clicks = 0
  const click = async target => { await target.click(); clicks++ }
  await start(steps, page, click)
  await page.waitForURL('**/review')
  await steps.check(page, click, product)
  await page.waitForURL('**/confirmed')
  result[`${name}: clicks`] = clicks
  await page.context().close()
}

await run('example, clear', (steps, ...args) => steps.sample(...args, 'straightforward'))
await run('example, product unclear', (steps, ...args) => steps.sample(...args, 'ambiguous'), /Barista oat milk/)
await run('pasted email, clear', (steps, ...args) => steps.paste(...args, sample('straightforward').body))
await browser.close()
console.log(JSON.stringify(result))
