/** Inline marks for the game rail. Stroke uses currentColor. */

const stroke = `fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"`

export function railIcon(kind: string): string {
  const body =
    {
      options: `<circle cx="12" cy="12" r="3" ${stroke} /><path d="M12 4.2l1.4 2.1 2.4-.5.9 2.3 2.3.9-.5 2.4 2.1 1.4-2.1 1.4.5 2.4-2.3.9-.9 2.3-2.4-.5L12 19.8l-1.4-2.1-2.4.5-.9-2.3-2.3-.9.5-2.4L3.3 12l2.1-1.4-.5-2.4 2.3-.9.9-2.3 2.4.5z" ${stroke} />`,
      character: `<circle cx="12" cy="8" r="3.2" ${stroke} /><path d="M5.5 19.5c1.2-3.4 3.5-5 6.5-5s5.3 1.6 6.5 5" ${stroke} />`,
      log: `<path d="M7 5.5h10M7 12h10M7 18.5h7" ${stroke} />`,
      bag: `<path d="M8 9.5h8l.8 10H7.2z" ${stroke} /><path d="M10 9.5c0-2 4-2 4 0" ${stroke} />`,
      equipment: `<path d="M13.5 4.2l6.3 6.3-9.4 9.4H6.2v-4.2z" ${stroke} /><path d="M8.2 17.2 4.5 20.8" ${stroke} />`,
      quests: `<path d="M6.5 20V5.5h8.5l-1.6 3 1.6 3H6.5" ${stroke} />`,
      actions: `<path d="M12 4.5 13.8 10l5.7.2-4.5 3.6 1.6 5.5L12 16.2 7.4 19.3l1.6-5.5-4.5-3.6 5.7-.2z" ${stroke} />`,
      collection: `<path d="M6 5.5h5.5v13H6zM12.5 5.5H18v13h-5.5z" ${stroke} /><path d="M11.5 5.5v13" ${stroke} />`,
      logout: `<path d="M10 7.5V5.5h8v13h-8V16" ${stroke} /><path d="M4.5 12H14M7 9l-2.5 3L7 15" ${stroke} />`,
    }[kind] ?? ''

  return `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${body}</svg>`
}

/** Player-diamond mark used as the Natura logo. */
export function naturaMark(): string {
  return `
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M12 3.2 20.8 12 12 20.8 3.2 12Z" fill="none" stroke="#c9a84c" stroke-width="1.6" />
      <path d="M12 7.2 16.2 12 12 16.8 7.8 12Z" fill="#c9a84c" />
      <path d="M12 3.2v3.2" stroke="#6b9b5e" stroke-width="1.6" stroke-linecap="square" />
    </svg>
  `
}
