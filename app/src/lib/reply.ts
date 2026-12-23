import type { Customer, Product, Validation, Values } from './types'

/** Questions only the customer can answer, worked out from the backend's checks. Nothing here is generated or sent. */
export function questions(values: Values, validation: Validation, products: Product[]): string[] {
  const result: string[] = []
  if (!values.delivery_address.trim()) result.push('Where should we deliver this order?')
  values.lines.forEach((line, index) => {
    const checked = validation.lines[index]
    const product = products.find(product => product.sku === line.sku)
    const name = product?.name ?? line.requested_product
    if (!checked || !name) return
    if (!product) {
      const options = products.filter(product => checked.candidates.includes(product.sku)).map(product => `${product.name} (${product.pack_size} per case)`)
      result.push(options.length ? `Which ${name} would you like: ${options.join(' or ')}?` : `Which product do you mean by “${name}”?`)
    }
    if (!(Number(line.quantity) > 0)) result.push(`How many cases of ${name} do you need?`)
    else if (line.quantity_unit === 'unknown') result.push(`Is ${Number(line.quantity)} ${name} a number of cases or single units?`)
    else if (checked.quantity_suggestion) {
      const { requested_units, pack_size, cases, supplied_units } = checked.quantity_suggestion
      result.push(`You asked for ${Number(requested_units)} units of ${name}, which comes in cases of ${pack_size}. Would ${cases} ${cases === 1 ? 'case' : 'cases'} (${supplied_units} units) suit you?`)
    } else if (product && checked.cases !== null && checked.cases > product.stock_cases) {
      result.push(`You asked for ${checked.cases} cases of ${name} and we have ${product.stock_cases}. ${product.stock_cases ? `Shall we send ${product.stock_cases}?` : 'Shall we leave it out?'}`)
    }
  })
  return result
}

export function reply(asked: string[], customer?: Customer): string {
  return `Hello${customer ? ` ${customer.name}` : ''},\n\nThank you for your order. Before we confirm it, please could you tell us:\n\n${asked.map(question => `- ${question}`).join('\n')}\n\nThank you.`
}
