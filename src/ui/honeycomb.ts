export interface HexPack {
  cols: number
  rows: number
  hexW: number
  hexH: number
  col: number
  row: number
}

const HEX_RATIO = 54 / 48
const HEX_GAP = 6
const HEX_PAD = 8

export function packHexes(wellW: number, wellH: number, minCount = 0): HexPack {
  const innerW = Math.max(40, wellW - 2 - HEX_PAD * 2)
  const innerH = Math.max(40, wellH - 2 - HEX_PAD * 2)
  let best: HexPack = { cols: 3, rows: 2, hexW: 32, hexH: 36, col: 38, row: 34 }
  let bestLeft = Number.POSITIVE_INFINITY
  let bestCount = 0

  for (let rows = 2; rows <= 5; rows++) {
    for (let cols = 3; cols <= 10; cols++) {
      const hFromHeight = (innerH - HEX_GAP * (rows - 1)) / (1 + 0.75 * (rows - 1))
      const wFromWidth = (innerW - (cols - 0.5) * HEX_GAP) / (cols + 0.5)
      const hexH = Math.floor(Math.min(hFromHeight, wFromWidth * HEX_RATIO))
      const hexW = Math.floor(hexH / HEX_RATIO)
      if (hexW < 18 || hexH < 20) continue
      const col = hexW + HEX_GAP
      const row = Math.round(hexH * 0.75) + HEX_GAP
      const usedW = (cols - 1) * col + col / 2 + hexW
      const usedH = hexH + (rows - 1) * row
      if (usedW > innerW || usedH > innerH) continue
      const leftover = innerW - usedW + (innerH - usedH)
      const count = cols * rows
      const fitsNeed = !minCount || count >= minCount
      const bestFits = !minCount || bestCount >= minCount
      if (fitsNeed && !bestFits) {
        bestLeft = leftover
        bestCount = count
        best = { cols, rows, hexW, hexH, col, row }
        continue
      }
      if (fitsNeed === bestFits && (leftover < bestLeft || (leftover === bestLeft && count > bestCount))) {
        bestLeft = leftover
        bestCount = count
        best = { cols, rows, hexW, hexH, col, row }
      }
    }
  }
  return best
}

export function hexCellPosition(
  pack: HexPack,
  index: number,
): { col: number; row: number; x: number; y: number } {
  const col = index % pack.cols
  const row = Math.floor(index / pack.cols)
  const x = HEX_PAD + col * pack.col + (row % 2 === 1 ? pack.col / 2 : 0)
  const y = HEX_PAD + row * pack.row
  return { col, row, x, y }
}
