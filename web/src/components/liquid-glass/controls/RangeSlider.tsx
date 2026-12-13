'use client'

// Adapted from Liquid Glass UI's RangeSlider (MIT). The portfolio uses a
// native range for its keyboard, accessibility and no-WebGL behaviour.
import { useRef, useState, type PointerEvent } from 'react'
import styles from './RangeSlider.module.css'
import { useElementSize } from './shared'
import { drawTrack, scaleOptics } from './glass/draw'
import { PRESS, pressedLens, sliderOptics, stepSpring, saturate, type Spring } from './glass/physics'
import { useGlassCanvas } from './glass/useGlassCanvas'

type RangeSliderProps = {
  id: string
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  color: string
}

// The hero slider's design units (params.ts / engine.ts).
const TRACK = 32
const LENS = { w: 245, h: 120 }
const REST = { w: 132, h: 68 }
const PRESS_LEAD = 22
/** The smallest `lensScale`: a held lens as tall as the thumb at rest. Above 1 it would leave the canvas. */
const MIN_LENS = REST.h / LENS.h
const MARGIN = { x: 80, top: 80, bottom: 220 }

export function RangeSlider({ id, value, onChange, min, max, color }: RangeSliderProps) {
  const [position, setPosition] = useState<number | null>(null)
  const [areaRef, { width: areaW }] = useElementSize<HTMLDivElement>()
  const unit = 12 / TRACK
  const length = Math.max(areaW / unit, 1)
  const areaH = 48
  const fraction = position ?? (max > min ? saturate((value - min) / (max - min)) : 0)
  const sim = useRef({ value: { x: fraction, v: 0 } as Spring, press: { x: 0, v: 0 } as Spring, stretch: 0, pressed: false })
  // One pointer at a time (a second finger changes nothing). `before`: the value the press found, put back if the browser takes the touch for a scroll before it has moved the thumb.
  const drag = useRef<{ id: number; startX: number; startFraction: number; before: number; moved: boolean } | null>(null)
  const scale = Math.max(MIN_LENS, Math.min(1, areaW / 360))
  const optics = scaleOptics(sliderOptics, scale)
  const held = { w: LENS.w * scale, h: LENS.h * scale }
  const restFrost = 0.75

  const glassCenter = () => {
    const s = sim.current
    const lens = pressedLens(s.press.x, REST, held, restFrost, optics)
    const pc = saturate(s.press.x)
    const inset = lens.hx * (1 - 0.44 * pc)
    return { lens, x: Math.min(length - inset, Math.max(inset, s.value.x * length - PRESS_LEAD * scale * pc)) }
  }

  const { canvasRef, invalidate } = useGlassCanvas({
    width: areaW + MARGIN.x * 2 * unit,
    height: (MARGIN.top + MARGIN.bottom) * unit,
    unit,
    cursorLight: true,
    step(dt, reduced) {
      const s = sim.current
      const pressTarget = s.pressed ? 1 : 0
      if (reduced) {
        s.value = { x: fraction, v: 0 }
        s.press = { x: pressTarget, v: 0 }
        s.stretch = 0
        return false
      }
      const moving = stepSpring(s.value, fraction, 30, 1, dt)
      // Velocity-driven squash & stretch
      const speed = s.value.v * length
      const stretch = Math.max(-0.04, Math.min(0.04, speed * 9e-5))
      s.stretch += (stretch - s.stretch) * Math.min(1, dt * 18)
      const pressing = stepSpring(s.press, pressTarget, PRESS.omega, PRESS.zeta, dt)
      return moving || pressing || Math.abs(s.stretch) > 1e-4
    },
    draw(bg, _fg, tokens) {
      const s = sim.current
      drawTrack(bg, {
        x: MARGIN.x * unit,
        y: MARGIN.top * unit,
        length: areaW,
        height: TRACK * unit,
        fillEnd: (MARGIN.x + s.value.x * length) * unit,
        track: tokens.track,
        accent: color,
      })
      const { lens, x } = glassCenter()
      return {
        ...lens,
        x: MARGIN.x + x,
        y: MARGIN.top,
        stretchX: 1 + Math.abs(s.stretch),
        stretchY: 1 - Math.abs(s.stretch) * 0.45,
        shiftX: s.stretch * -60,
        frostCenter: '#ffffff',
        frostEdge: '#e9ebef',
      }
    },
  })


  // Follow the finger continuously. Only the data changes in whole years.
  const setFraction = (next: number) => {
    const f = saturate(next)
    setPosition(f)
    onChange(Math.round(min + f * (max - min)))
  }
  const localX = (event: PointerEvent<HTMLInputElement>) =>
    event.clientX - event.currentTarget.getBoundingClientRect().left

  function onPointerDown(event: PointerEvent<HTMLInputElement>) {
    if (!canvasRef.current?.hasAttribute('data-ready') || !canvasRef.current.offsetWidth || !areaW || event.button !== 0 || drag.current) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    const x = localX(event)
    const { lens, x: center } = glassCenter()
    const start = Math.abs(x / unit - center) > lens.hx + 8 ? saturate(x / areaW) : fraction
    drag.current = { id: event.pointerId, startX: x, startFraction: start, before: value, moved: false }
    sim.current.pressed = true
    setFraction(start)
    invalidate()
  }

  function onPointerMove(event: PointerEvent<HTMLInputElement>) {
    const d = drag.current
    if (!d || d.id !== event.pointerId || !areaW) return
    const dx = localX(event) - d.startX
    if (Math.abs(dx) > 3) d.moved = true
    setFraction(d.startFraction + dx / areaW)
  }

  function release(event: PointerEvent<HTMLInputElement>) {
    const d = drag.current
    if (!d || d.id !== event.pointerId) return
    if (event.type === 'pointercancel' && !d.moved) onChange(d.before)
    drag.current = null
    sim.current.pressed = false
    setPosition(null)
    invalidate()
  }

  return (
    <div className={styles.slider} ref={areaRef} style={{ height: areaH }}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          left: -MARGIN.x * unit,
          top: areaH / 2 - MARGIN.top * unit,
          width: areaW + MARGIN.x * 2 * unit,
          height: (MARGIN.top + MARGIN.bottom) * unit,
        }}
      />
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-valuetext={String(value)}
        onChange={event => { if (!drag.current) onChange(event.currentTarget.valueAsNumber) }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      />
    </div>
  )
}
