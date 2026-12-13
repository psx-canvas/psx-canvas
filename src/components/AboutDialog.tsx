import { IconBrandGithub } from '@tabler/icons-react'
import { useEffect, useRef } from 'react'

export const AUTHOR_HANDLE = 'musa11971'
export const REPO_URL = 'https://github.com/psx-canvas/psx-canvas'

/** Small macOS-style "About" window: icon, name, version, author, repo link. Escape or clicking outside closes it. */
export function AboutDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      className="dialog about-dialog"
      aria-label="About PSX Canvas"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <img className="about-icon" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" draggable={false} />
      <h2>PSX Canvas</h2>
      <p className="about-tagline">An intuitive editor for digital art.</p>
      <p className="about-author">
        By{' '}
        <a href={`https://github.com/${AUTHOR_HANDLE}`} target="_blank" rel="noreferrer">
          @{AUTHOR_HANDLE}
        </a>
      </p>
      <a className="about-repo" href={REPO_URL} target="_blank" rel="noreferrer" aria-label="PSX Canvas on GitHub" title="View on GitHub">
        <IconBrandGithub size={22} stroke={1.5} aria-hidden />
      </a>
    </dialog>
  )
}
