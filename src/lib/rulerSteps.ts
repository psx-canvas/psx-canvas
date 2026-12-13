const NICE = [1, 2, 5]

/** Smallest "nice" step (1/2/5 × 10^n) whose on-screen size is at least minPx. */
export function niceStep(zoom: number, minPx: number) {
  for (let mag = 1; ; mag *= 10) {
    for (const m of NICE) {
      if (m * mag * zoom >= minPx) return m * mag
    }
  }
}

export function minorStepFor(major: number) {
  const mantissa = major / 10 ** Math.floor(Math.log10(major))
  if (mantissa === 2) return major / 2
  if (major >= 5) return major / 5
  return major
}
