import React, { useEffect, useState } from 'react'
import type { SpotlightStatePayload } from '@shared/types'

export default function SpotlightApp(): React.JSX.Element {
  const [data, setData] = useState<SpotlightStatePayload>({
    enabled: false,
    style: 'warm-linen',
    dimOpacity: 0.52,
    focusRects: [],
    isMaximized: false
  })

  useEffect(() => {
    const unsub = window.flowAPI.onSpotlightUpdated((next) => {
      setData(next)
    })
    return () => unsub()
  }, [])

  if (!data.enabled || data.isMaximized) {
    return <div className="w-screen h-screen bg-transparent pointer-events-none" />
  }

  const { style, dimOpacity, focusRects } = data
  const isLightBackdrop = style === 'warm-linen' || style === 'sage-mist'

  return (
    <div className="w-screen h-screen bg-transparent pointer-events-none overflow-hidden">
      <svg className="w-full h-full block pointer-events-none">
        <defs>
          {/* Active Window Cutout Mask */}
          <mask id="flow-backdrop-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {focusRects.map((rect, idx) =>
              rect.width > 0 && rect.height > 0 ? (
                <rect
                  key={idx}
                  x={Math.max(0, rect.x - 3)}
                  y={Math.max(0, rect.y - 3)}
                  width={rect.width + 6}
                  height={rect.height + 6}
                  rx="10"
                  ry="10"
                  fill="black"
                  style={{
                    transition: 'all 180ms cubic-bezier(0.32, 0.72, 0, 1)'
                  }}
                />
              ) : null
            )}
          </mask>

          {/* Subtle organic matte paper grain filter for Warm Linen / Sage Mist */}
          <filter id="matte-grain" x="0%" y="0%" width="100%" height="100%">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.82"
              numOctaves="2"
              stitchTiles="stitch"
            />
            <feColorMatrix type="saturate" values="0" />
          </filter>

          {/* Warm Linen (暖白米纸) Gradient */}
          <linearGradient id="bg-warm-linen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F2EFE9" />
            <stop offset="55%" stopColor="#EAE5DC" />
            <stop offset="100%" stopColor="#E2DCD1" />
          </linearGradient>
          <radialGradient id="glow-warm-linen" cx="28%" cy="20%" r="65%">
            <stop offset="0%" stopColor="#FFFDF9" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#EAE5DC" stopOpacity="0" />
          </radialGradient>

          {/* Sage Mist (松雾护眼绿) Gradient */}
          <linearGradient id="bg-sage-mist" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CEDBD3" />
            <stop offset="52%" stopColor="#BFCFC6" />
            <stop offset="100%" stopColor="#B0C3B8" />
          </linearGradient>
          <radialGradient id="glow-sage-mist" cx="72%" cy="18%" r="68%">
            <stop offset="0%" stopColor="#EAF2ED" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#BFCFC6" stopOpacity="0" />
          </radialGradient>

          {/* Apple Aurora Dusk (暮色深蓝) Gradients */}
          <linearGradient id="bg-apple-aurora" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0C1424" />
            <stop offset="50%" stopColor="#121E34" />
            <stop offset="100%" stopColor="#090F1B" />
          </linearGradient>
          <radialGradient id="glow-aurora-1" cx="20%" cy="18%" r="55%">
            <stop offset="0%" stopColor="#264C78" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#0C1424" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="glow-aurora-2" cx="82%" cy="84%" r="55%">
            <stop offset="0%" stopColor="#35316B" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#090F1B" stopOpacity="0" />
          </radialGradient>

          {/* Zen Obsidian (极简暗室) Gradient */}
          <radialGradient id="bg-zen-obsidian" cx="50%" cy="42%" r="72%">
            <stop offset="0%" stopColor="#1B1D24" />
            <stop offset="100%" stopColor="#0B0C0F" />
          </radialGradient>
        </defs>

        {/* Masked Serene Focus Backdrop */}
        <g mask="url(#flow-backdrop-mask)">
          {style === 'dim' && (
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill={`rgba(8, 10, 14, ${dimOpacity})`}
              style={{ transition: 'fill 260ms ease' }}
            />
          )}

          {style === 'warm-linen' && (
            <>
              <rect x="0" y="0" width="100%" height="100%" fill="url(#bg-warm-linen)" />
              <rect x="0" y="0" width="100%" height="100%" fill="url(#glow-warm-linen)" />
              <rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                filter="url(#matte-grain)"
                opacity="0.035"
              />
            </>
          )}

          {style === 'sage-mist' && (
            <>
              <rect x="0" y="0" width="100%" height="100%" fill="url(#bg-sage-mist)" />
              <rect x="0" y="0" width="100%" height="100%" fill="url(#glow-sage-mist)" />
              <rect
                x="0"
                y="0"
                width="100%"
                height="100%"
                filter="url(#matte-grain)"
                opacity="0.03"
              />
            </>
          )}

          {style === 'apple-aurora' && (
            <>
              <rect x="0" y="0" width="100%" height="100%" fill="url(#bg-apple-aurora)" />
              <rect x="0" y="0" width="100%" height="100%" fill="url(#glow-aurora-1)" />
              <rect x="0" y="0" width="100%" height="100%" fill="url(#glow-aurora-2)" />
            </>
          )}

          {style === 'zen-obsidian' && (
            <rect x="0" y="0" width="100%" height="100%" fill="url(#bg-zen-obsidian)" />
          )}
        </g>

        {/* Crisp Subtle Hairline Framing Around Active Cutout Window (Opaque Themes) */}
        {style !== 'dim' &&
          focusRects.map((rect, idx) =>
            rect.width > 0 && rect.height > 0 ? (
              <rect
                key={`border_${idx}`}
                x={Math.max(0, rect.x - 3)}
                y={Math.max(0, rect.y - 3)}
                width={rect.width + 6}
                height={rect.height + 6}
                rx="10"
                ry="10"
                fill="none"
                stroke={isLightBackdrop ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.14)'}
                strokeWidth="1"
                style={{
                  transition: 'all 180ms cubic-bezier(0.32, 0.72, 0, 1)'
                }}
              />
            ) : null
          )}
      </svg>
    </div>
  )
}
