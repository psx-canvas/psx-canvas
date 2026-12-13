/** A selectable font: `name` is what the user sees (and what is stored), `stack` is the CSS font-family value. */
export interface TextFont {
  name: string
  stack: string
}

const f = (name: string, generic: string): TextFont => ({
  name,
  stack: `"${name}", ${generic}`,
})

/**
 * Fonts that ship with common operating systems/browsers (no web-font loading). Anything not installed on the
 * user's machine falls back to the generic family at the end of its stack.
 */
export const TEXT_FONTS: TextFont[] = [
  { name: 'System UI', stack: 'system-ui, sans-serif' },
  // Sans-serif
  f('Helvetica', 'sans-serif'),
  f('Helvetica Neue', 'sans-serif'),
  f('Arial', 'sans-serif'),
  f('Arial Black', 'sans-serif'),
  f('Arial Narrow', 'sans-serif'),
  f('Avenir', 'sans-serif'),
  f('Calibri', 'sans-serif'),
  f('Candara', 'sans-serif'),
  f('Century Gothic', 'sans-serif'),
  f('Franklin Gothic Medium', 'sans-serif'),
  f('Futura', 'sans-serif'),
  f('Geneva', 'sans-serif'),
  f('Gill Sans', 'sans-serif'),
  f('Impact', 'sans-serif'),
  f('Lucida Grande', 'sans-serif'),
  f('Optima', 'sans-serif'),
  f('Segoe UI', 'sans-serif'),
  f('Tahoma', 'sans-serif'),
  f('Trebuchet MS', 'sans-serif'),
  f('Verdana', 'sans-serif'),
  // Serif
  f('Baskerville', 'serif'),
  f('Bookman', 'serif'),
  f('Cambria', 'serif'),
  f('Didot', 'serif'),
  f('Garamond', 'serif'),
  f('Georgia', 'serif'),
  f('Palatino', 'serif'),
  f('Rockwell', 'serif'),
  f('Times', 'serif'),
  f('Times New Roman', 'serif'),
  // Monospace
  f('Consolas', 'monospace'),
  f('Courier', 'monospace'),
  f('Courier New', 'monospace'),
  f('Lucida Console', 'monospace'),
  f('Menlo', 'monospace'),
  f('Monaco', 'monospace'),
  // Display / script
  f('Brush Script MT', 'cursive'),
  f('Comic Sans MS', 'cursive'),
  f('Copperplate', 'fantasy'),
  f('Papyrus', 'fantasy'),
  // Generic families
  { name: 'serif', stack: 'serif' },
  { name: 'sans-serif', stack: 'sans-serif' },
  { name: 'monospace', stack: 'monospace' },
  { name: 'cursive', stack: 'cursive' },
  { name: 'fantasy', stack: 'fantasy' },
]

export const DEFAULT_FONT = 'Helvetica'

/** CSS font-family value for a stored font name (unknown names are used as-is with a sans-serif fallback). */
export function fontStack(name: string): string {
  return TEXT_FONTS.find((x) => x.name === name)?.stack ?? `"${name}", sans-serif`
}

export type FontStyleId = 'regular' | 'italic' | 'bold' | 'bold-italic'

export const FONT_STYLES: { id: FontStyleId; label: string; weight: number; italic: boolean }[] = [
  { id: 'regular', label: 'Regular', weight: 400, italic: false },
  { id: 'italic', label: 'Italic', weight: 400, italic: true },
  { id: 'bold', label: 'Bold', weight: 700, italic: false },
  { id: 'bold-italic', label: 'Bold Italic', weight: 700, italic: true },
]

/** CSS `font` shorthand for the given style, size (px) and family name. */
export function cssFont(style: FontStyleId, sizePx: number, family: string): string {
  const s = FONT_STYLES.find((x) => x.id === style) ?? FONT_STYLES[0]
  return `${s.italic ? 'italic ' : ''}${s.weight} ${sizePx}px ${fontStack(family)}`
}
