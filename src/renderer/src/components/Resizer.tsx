import { useCallback } from 'react'

interface Props {
  width: number
  min: number
  max: number
  defaultWidth: number
  onChange: (width: number) => void
}

/** Vertical drag handle between the sidebar and the terminal area. Double-click resets. */
export default function Resizer({
  width,
  min,
  max,
  defaultWidth,
  onChange
}: Props): React.JSX.Element {
  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault()
      const startX = e.clientX
      const startWidth = width
      const target = e.currentTarget
      target.setPointerCapture(e.pointerId)
      document.body.classList.add('resizing')

      const move = (ev: PointerEvent): void =>
        onChange(Math.min(max, Math.max(min, startWidth + ev.clientX - startX)))
      const up = (ev: PointerEvent): void => {
        target.releasePointerCapture(ev.pointerId)
        target.removeEventListener('pointermove', move)
        target.removeEventListener('pointerup', up)
        target.removeEventListener('pointercancel', up)
        document.body.classList.remove('resizing')
      }
      target.addEventListener('pointermove', move)
      target.addEventListener('pointerup', up)
      target.addEventListener('pointercancel', up)
    },
    [width, min, max, onChange]
  )

  return (
    <div
      className="resizer"
      role="separator"
      aria-orientation="vertical"
      title="Arraste para redimensionar (duplo clique restaura)"
      onPointerDown={onPointerDown}
      onDoubleClick={() => onChange(defaultWidth)}
    />
  )
}
