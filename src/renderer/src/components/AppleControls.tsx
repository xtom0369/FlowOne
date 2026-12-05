import React from 'react'

/**
 * Authentic iOS / macOS Sonoma Switch with tactile active thumb stretch & Apple spring curve.
 */
export function AppleSwitch(props: {
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}): React.JSX.Element {
  const { checked, onChange, disabled } = props
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        if (!disabled) onChange(!checked)
      }}
      className={`group relative inline-flex h-[24px] w-[42px] shrink-0 items-center rounded-full p-[2px] transition-colors duration-250 ease-apple focus:outline-none ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? 'bg-[#34C759] dark:bg-[#30D158]'
          : 'bg-[#787880]/20 dark:bg-[#787880]/38'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-[20px] w-[20px] rounded-full bg-white shadow-[0_2px_5px_rgba(0,0,0,0.22),0_0_1px_rgba(0,0,0,0.1)] transition-all duration-250 ease-apple group-active:w-[23px] ${
          checked
            ? 'translate-x-[18px] group-active:translate-x-[15px]'
            : 'translate-x-0'
        }`}
      />
    </button>
  )
}

export interface SegmentedOption<T extends string | number> {
  value: T
  label: string
}

/**
 * Authentic Apple Segmented Control with smooth sliding white/elevated indicator thumb.
 */
export function AppleSegmentedControl<T extends string | number>(props: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (val: T) => void
  size?: 'sm' | 'md'
}): React.JSX.Element {
  const { options, value, onChange, size = 'md' } = props
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  )

  return (
    <div
      className={`relative grid rounded-[9px] p-[2.5px] select-none`}
      style={{
        backgroundColor: 'var(--apple-subtle-fill)',
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`
      }}
    >
      {/* Sliding Thumb */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-[2.5px] bottom-[2.5px] rounded-[7px] bg-white dark:bg-[#636366] shadow-[0_2px_6px_rgba(0,0,0,0.11),0_0.5px_1px_rgba(0,0,0,0.08)] transition-transform duration-300 ease-apple"
        style={{
          width: `calc((100% - 5px) / ${options.length})`,
          left: '2.5px',
          transform: `translateX(${activeIndex * 100}%)`
        }}
      />

      {options.map((opt) => {
        const selected = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`relative z-10 text-center font-medium transition-colors duration-200 ${
              size === 'sm' ? 'py-1 text-[11.5px]' : 'py-1.5 text-[12.5px]'
            } ${
              selected
                ? 'text-[#1D1D1F] dark:text-white font-semibold'
                : 'text-[#6E6E73] dark:text-[#AEAEB2] hover:text-[#1D1D1F] dark:hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

const BADGE_COLORS = {
  blue: 'from-[#0A84FF] to-[#007AFF]',
  indigo: 'from-[#6E6CE8] to-[#5856D6]',
  green: 'from-[#38D462] to-[#28CD41]',
  orange: 'from-[#FFAB2E] to-[#FF9500]',
  red: 'from-[#FF5E54] to-[#FF3B30]',
  teal: 'from-[#40C8E0] to-[#30B0C7]',
  gray: 'from-[#8E8E93] to-[#636366]'
}

/**
 * macOS System Settings style rounded-square icon badge.
 */
export function AppleIconBadge(props: {
  color: keyof typeof BADGE_COLORS
  children: React.ReactNode
  size?: 'sm' | 'md'
}): React.JSX.Element {
  const dim = props.size === 'sm' ? 'w-[24px] h-[24px] rounded-[6px]' : 'w-[28px] h-[28px] rounded-[7px]'
  return (
    <div
      className={`${dim} bg-gradient-to-b ${BADGE_COLORS[props.color]} text-white flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.14),inset_0_0.5px_0_rgba(255,255,255,0.32)] shrink-0`}
    >
      {props.children}
    </div>
  )
}

/**
 * macOS Window Traffic Lights (rendered on Windows/Linux; native macOS uses hiddenInset OS traffic lights).
 */
export function TrafficLights(props: {
  isMac: boolean
  onClose: () => void
  onMinimize: () => void
}): React.JSX.Element {
  if (props.isMac) {
    // Leave exact space for native macOS traffic lights
    return <div className="h-6 w-16 shrink-0" />
  }

  return (
    <div className="no-drag group flex items-center gap-[8px] py-1">
      <button
        type="button"
        onClick={props.onClose}
        title="收起到托盘"
        className="w-[12px] h-[12px] rounded-full bg-[#FF5F57] border border-black/10 flex items-center justify-center text-[#4D0000] transition-transform active:scale-90"
      >
        <svg
          className="w-[7px] h-[7px] opacity-0 group-hover:opacity-100 transition-opacity"
          viewBox="0 0 10 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" />
        </svg>
      </button>

      <button
        type="button"
        onClick={props.onMinimize}
        title="最小化"
        className="w-[12px] h-[12px] rounded-full bg-[#FEBC2E] border border-black/10 flex items-center justify-center text-[#5C3B00] transition-transform active:scale-90"
      >
        <svg
          className="w-[7px] h-[7px] opacity-0 group-hover:opacity-100 transition-opacity"
          viewBox="0 0 10 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <path d="M2 5H8" />
        </svg>
      </button>

      <div className="w-[12px] h-[12px] rounded-full bg-[#28C840]/45 dark:bg-[#28C840]/35 border border-black/5" />
    </div>
  )
}
