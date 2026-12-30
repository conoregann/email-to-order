// Puts wrong values into the example orders and counts how many the review page would flag as not in the email.
// Run with: node --experimental-strip-types docs/measurements/evidence.mjs
import { findEvidence } from '../../app/src/lib/evidence.ts'

const email = (from, subject, body) => `From: ${from}\nSubject: ${subject}\n\n${body}`
const CUSTOMERS = [
  { name: 'Harbour Cafe', email: 'orders@harbour.example' }, { name: 'Meadow Deli', email: 'orders@meadow.example' },
  ...['Quay Bakery', 'Ireland Foods', 'Demo Cafe', 'Market Kitchen', 'Harbour Hotel', 'Meadow Farm', 'Oat House', 'Town Grill']
    .map(name => ({ name, email: `orders@${name.toLowerCase().replace(' ', '-')}.example` })),
]
const ADDRESSES = ['12 Quay Street, Demo Town, Ireland', '4 Market Lane, Demo Town, Ireland', '8 Meadow Road, Demo Town, Ireland',
  '21 Quay Street, Demo Town, Ireland', '12 Quay Road, Demo Town, Ireland', '8 Meadow Lane, Demo Town, Ireland', '80 Meadow Road, Demo Town, Ireland',
  '1 High Street, Demo Town, Ireland', '12 Quay Street, Other Town, Ireland', 'Unit 3, Mill Park, Demo Town, Ireland']
const PRODUCTS = [{ sku: 'OAT-1L-06', name: 'Barista oat milk 1L' }, { sku: 'OAT-1L-12', name: 'Original oat milk 1L' },
  { sku: 'COF-1KG-06', name: 'House coffee beans 1kg' }, { sku: 'CUP-12OZ-50', name: 'Paper cups 12oz' }]
// The five examples in api/src/orders/service.py, with the right answers.
const EXAMPLES = [
  { body: email('orders@harbour.example', 'Stock order', 'Please send 2 cases of OAT-1L-06 (6 x 1L per case) to Harbour Cafe, 12 Quay Street, Demo Town, Ireland. Thanks!'), customer: 0, address: 0, asked: 'OAT-1L-06', sku: 'OAT-1L-06', quantity: 2 },
  { body: email('orders@harbour.example', 'Oat milk', 'Please send 3 cases of oat milk to 12 Quay Street, Demo Town, Ireland. Please check which oat milk we need.'), customer: 0, address: 0, asked: 'oat milk', sku: null, quantity: 3 },
  { body: email('orders@harbour.example', 'Coffee order', 'Please order 1 case of COF-1KG-06 (6 x 1kg). I will confirm the delivery address later.'), customer: 0, address: null, asked: 'COF-1KG-06', sku: 'COF-1KG-06', quantity: 1 },
  { body: email('orders@meadow.example', 'Cups', 'We need 75 CUP-12OZ-50 cups for Meadow Deli, 8 Meadow Road, Demo Town, Ireland. Not sure how many cases that is.'), customer: 1, address: 2, asked: 'CUP-12OZ-50', sku: 'CUP-12OZ-50', quantity: 75 },
  { body: email('orders@meadow.example', 'Large order', 'Please send 20 cases of CUP-12OZ-50 (50 cups per case) to 8 Meadow Road, Demo Town, Ireland.'), customer: 1, address: 2, asked: 'CUP-12OZ-50', sku: 'CUP-12OZ-50', quantity: 20 },
]

const tally = {}
const missed = []
function count(name, flagged, detail) {
  tally[name] ??= { flagged: 0, of: 0 }
  tally[name].of++
  if (flagged) tally[name].flagged++
  else if (name.startsWith('wrong')) missed.push(`${name}: ${detail}`)
}
for (const example of EXAMPLES) {
  function look({ customer = example.customer, address = example.address === null ? '' : ADDRESSES[example.address], asked = example.asked, sku = example.sku, quantity = example.quantity }) {
    const evidence = findEvidence(example.body, { delivery_address: address, lines: [{ requested_product: asked, sku, quantity: String(quantity), quantity_unit: 'case', match_confirmed: false }] }, CUSTOMERS[customer], PRODUCTS)
    return { customer: !evidence.customer, address: !evidence.delivery, product: !evidence.lines[0].span, quantity: !evidence.lines[0].quantityFound }
  }
  const right = look({})
  for (const field of ['customer', 'address', 'product', 'quantity']) if (field !== 'address' || example.address !== null) count(`right ${field}`, right[field])
  CUSTOMERS.forEach((customer, index) => { if (index !== example.customer) count('wrong customer', look({ customer: index }).customer, customer.name) })
  ADDRESSES.forEach((address, index) => { if (index !== example.address) count('wrong address', look({ address }).address, address) })
  // The oat milk example fits two products, so neither of those is wrong.
  for (const { sku, name } of PRODUCTS) if (sku !== example.sku && !(example.sku === null && sku.startsWith('OAT'))) {
    count('wrong product, invented wording', look({ asked: name, sku }).product, `${name} for ${example.asked}`)
    count('wrong product, right wording', look({ sku }).product, `${name} for ${example.asked}`)
  }
  for (let quantity = 1; quantity <= 100; quantity++) if (quantity !== example.quantity) count('wrong quantity', look({ quantity }).quantity, `${quantity} for ${example.quantity}`)
}
for (const [name, { flagged, of }] of Object.entries(tally)) console.log(name.padEnd(34), `${flagged} of ${of} flagged`)
console.log('\nMissed:', missed.length ? `\n  ${missed.join('\n  ')}` : 'none')
