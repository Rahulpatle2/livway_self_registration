import React, { useEffect, useRef, useState } from 'react'
import { View, Text, Pressable, StyleSheet } from 'react-native'

/*
  Signature canvas (WEB). Mouse aur touch dono se chalta hai (pointer events).
  onChange(dataUrl)  -> haath uthate hi PNG data URL ('' agar clear kiya)
  onDrawing          -> web par use nahi hota. Canvas par touch-action:none hai, isliye touch se likhte waqt page
                        waise bhi scroll nahi hota. Parent ScrollView ko lock karne se scrollbar gayab/wapas hota hai,
                        width badalti hai aur canvas khali ho jaata tha (signature "gayab" hone ka bug).
*/
const INK = '#001532'
const TEAL = '#00A4A4'
const DANGER = '#A11D1D'

export default function SignaturePad({
  value,
  onChange,
  height = 160,
  invalid = false,
  clearLabel = 'Clear',
  hint = 'Sign here',
}) {
  const canvasRef = useRef(null)
  const drawing = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const [width, setWidth] = useState(0)
  const [inked, setInked] = useState(false)

  const paintBackground = () => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#ffffff' // PNG transparent na ho, desktop par kaali jagah na dikhe
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.strokeStyle = INK
    ctx.lineWidth = 2.5
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
  }

  // Width badalne par browser canvas ko khali kar deta hai. Isliye background dobara banate hain
  // aur agar signature pehle se bani hui thi to usse wapas bhi bana dete hain.
  useEffect(() => {
    if (!width) return
    paintBackground()
    if (value) {
      const img = new window.Image()
      img.onload = () => {
        const ctx = canvasRef.current?.getContext('2d')
        if (ctx) ctx.drawImage(img, 0, 0, width, height)
      }
      img.src = value
      setInked(true)
    } else {
      setInked(false)
    }
  }, [width])

  // Form reset (value '') hone par canvas bhi saaf
  useEffect(() => {
    if (!value && inked) {
      paintBackground()
      setInked(false)
    }
  }, [value])

  const point = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: ((e.clientX - r.left) * width) / r.width, y: ((e.clientY - r.top) * height) / r.height }
  }

  const handleDown = (e) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drawing.current = true
    const p = point(e)
    last.current = p
    const ctx = canvasRef.current.getContext('2d')
    ctx.beginPath() // sirf tap karne par bhi ek bindu bane
    ctx.arc(p.x, p.y, 1.3, 0, Math.PI * 2)
    ctx.fillStyle = INK
    ctx.fill()
    setInked(true)
  }

  const handleMove = (e) => {
    if (!drawing.current) return
    const p = point(e)
    const ctx = canvasRef.current.getContext('2d')
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    last.current = p
  }

  const handleUp = () => {
    if (!drawing.current) return
    drawing.current = false
    onChange?.(canvasRef.current.toDataURL('image/png'))
  }

  const handleClear = () => {
    paintBackground()
    setInked(false)
    onChange?.('')
  }

  return (
    <View>
      <View style={[styles.box, { height }, invalid && styles.boxInvalid]}>
        <View style={StyleSheet.absoluteFill} onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width)
          setWidth((prev) => (Math.abs(prev - w) > 1 ? w : prev))
        }}>
          {width > 0 && (
            <canvas
              ref={canvasRef}
              width={width}
              height={height}
              style={{ width: '100%', height, display: 'block', touchAction: 'none', cursor: 'crosshair' }}
              onPointerDown={handleDown}
              onPointerMove={handleMove}
              onPointerUp={handleUp}
              onPointerCancel={handleUp}
            />
          )}
        </View>
        {!inked && (
          <View pointerEvents="none" style={styles.hintWrap}>
            <Text style={styles.hint}>{hint}</Text>
          </View>
        )}
      </View>
      <Pressable onPress={handleClear} style={styles.clearBtn}>
        <Text style={styles.clearText}>✕ {clearLabel}</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: '#73737340',
    borderRadius: 8,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
  },
  boxInvalid: { borderColor: DANGER, borderWidth: 1.5 },
  hintWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  hint: { color: '#73737399', fontSize: 16 },
  clearBtn: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 4 },
  clearText: { color: TEAL, fontSize: 14, fontWeight: '700' },
})