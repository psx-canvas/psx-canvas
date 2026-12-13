const MARGIN = 4

/**
 * Ref callback for absolutely positioned popups (dropdowns, submenus): once mounted it nudges the element with a
 * CSS translate so it sits fully inside the window. Submenus (`flip`) open to the other side of their parent
 * instead of sliding over it when they would run off the right edge.
 */
function place(el: HTMLElement | null, flip: boolean) {
  if (!el) return
  el.style.translate = ''
  el.style.left = ''
  el.style.right = ''
  el.style.marginLeft = ''
  el.style.marginRight = ''
  let r = el.getBoundingClientRect()
  if (flip && r.right > window.innerWidth - MARGIN) {
    el.style.left = 'auto'
    el.style.right = '100%'
    el.style.marginLeft = '0'
    el.style.marginRight = '2px'
    r = el.getBoundingClientRect()
  }
  let dx = 0
  let dy = 0
  if (r.right > window.innerWidth - MARGIN) dx = window.innerWidth - MARGIN - r.right
  if (r.left + dx < MARGIN) dx = MARGIN - r.left
  if (r.bottom > window.innerHeight - MARGIN) dy = window.innerHeight - MARGIN - r.bottom
  if (r.top + dy < MARGIN) dy = MARGIN - r.top
  if (dx || dy) el.style.translate = `${dx}px ${dy}px`
}

export const keepInView = (el: HTMLElement | null) => place(el, false)
export const keepSubmenuInView = (el: HTMLElement | null) => place(el, true)
