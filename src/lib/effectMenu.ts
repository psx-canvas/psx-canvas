import {
  IconBackground, IconBlur, IconBorderOuter, IconBrush, IconColorFilter, IconColorSwatch, IconContrast, IconCrop, IconDroplet, IconGrain, IconGridDots,
  IconCircleHalf2, IconReplace, IconSparkles, IconStack2, IconSun, IconShadow, IconWaveSine, IconPalette, IconPhotoEdit, IconPerspective, IconVector,
} from '@tabler/icons-react'
import type { ComponentType } from 'react'
import { EFFECT_LABELS, type EffectType } from './effects'

type Icon = ComponentType<{ size?: number; stroke?: number }>

export const EFFECT_ICONS: Record<EffectType, Icon> = {
  blur: IconBlur,
  sharpen: IconSparkles,
  border: IconBorderOuter,
  shadow: IconShadow,
  hue: IconPalette,
  saturation: IconDroplet,
  brightness: IconSun,
  contrast: IconContrast,
  grayscale: IconCircleHalf2,
  invert: IconReplace,
  replaceColor: IconColorFilter,
  chromaKey: IconBackground,
  pixelate: IconGridDots,
  posterize: IconStack2,
  dither: IconGrain,
  noise: IconWaveSine,
  crop: IconCrop,
  skew: IconPerspective,
  distort: IconVector,
}

/** The menu's sections, in order. Every effect type appears in exactly one. */
export const EFFECT_GROUPS: { title: string; icon: Icon; types: EffectType[] }[] = [
  { title: 'Blur & detail', icon: IconBlur, types: ['blur', 'sharpen'] },
  { title: 'Style', icon: IconBrush, types: ['border', 'shadow'] },
  { title: 'Color', icon: IconColorSwatch, types: ['hue', 'saturation', 'brightness', 'contrast', 'grayscale', 'invert', 'replaceColor', 'chromaKey'] },
  { title: 'Retro', icon: IconGridDots, types: ['pixelate', 'posterize', 'dither', 'noise'] },
  { title: 'Transform', icon: IconPhotoEdit, types: ['crop', 'skew', 'distort'] },
]

/**
 * The effect that best matches a search query, or null. Labels starting with the query win over
 * labels merely containing it ("hue" finds "Adjust hue"); ties go to menu order. Effects in
 * `disabled` are never matched.
 */
export function matchEffect(query: string, disabled: Partial<Record<EffectType, string>> = {}): EffectType | null {
  const q = query.trim().toLowerCase()
  if (!q) return null
  let contains: EffectType | null = null
  for (const t of EFFECT_GROUPS.flatMap((g) => g.types)) {
    if (t in disabled) continue
    const label = EFFECT_LABELS[t].toLowerCase()
    if (label.startsWith(q)) return t
    if (!contains && label.includes(q)) contains = t
  }
  return contains
}
