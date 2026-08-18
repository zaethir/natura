import { splitArc } from '../data/currency'

export function purseCoinsHtml(copper: number, arclight = 0, dimArc = false): string {
  const stack = splitArc(copper)
  const coins = [
    { amount: stack.gold, unit: 'g', kind: 'gold', title: 'Gold' },
    { amount: stack.silver, unit: 's', kind: 'silver', title: 'Silver' },
    { amount: stack.copper, unit: 'c', kind: 'copper', title: 'Copper' },
    { amount: Math.max(0, Math.floor(arclight)), unit: 'al', kind: 'arclight', title: 'Arclight crystals' },
  ]
  return coins
    .map(
      (coin) => `
        <span class="satchel-coin is-${coin.kind}${dimArc && coin.kind === 'arclight' ? ' is-dim' : ''}" title="${coin.title}">
          <span class="satchel-coin-amount">${coin.amount}</span><span class="satchel-coin-unit">${coin.unit}</span>
        </span>
      `,
    )
    .join('')
}
