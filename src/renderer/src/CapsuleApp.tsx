import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Eye,
  Headphones,
  Lock,
  MessageCircle,
  MonitorOff,
  NotebookPen,
  Plus
} from 'lucide-react'
import {
  AMBIENT_SOUND_PRESETS,
  BACKDROP_STYLE_PRESETS,
  type FlowLiveState
} from '@shared/types'
import { ambientNoise } from './utils/ambientNoise'
import { playOvertimeGentleChime, playSubtleTick } from './utils/sound'

function formatTimer(totalSec: number): string {
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function CapsuleApp(): React.JSX.Element {
  const [state, setState] = useState<FlowLiveState | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [lowProfile, setLowProfile] = useState(false)
  const [hovered, setHovered] = useState(false)

  // Cooldown exit state
  const [confirmingExit, setConfirmingExit] = useState(false)
  const [cooldownLeft, setCooldownLeft] = useState(10)
  const [toastTip, setToastTip] = useState<string | null>(null)

  const wasOvertimeRef = useRef(false)

  const applyDomDarkClass = useCallback((isDark: boolean) => {
    const root = document.documentElement
    if (isDark) root.classList.add('dark')
    else root.classList.remove('dark')
  }, [])

  useEffect(() => {
    void window.flowAPI.getInitialData().then((init) => {
      setState(init.state)
      wasOvertimeRef.current = init.state.isOvertime
      if (init.theme) {
        applyDomDarkClass(init.theme.effectiveDark)
      }
    })

    const unsubState = window.flowAPI.onStateChanged((next) => {
      setState((prev) => {
        if (
          next.lastInterceptedAt &&
          next.lastInterceptedAt !== prev?.lastInterceptedAt &&
          next.lastInterceptedApp
        ) {
          setToastTip(`已自动拦截 ${next.lastInterceptedApp}`)
        } else if (
          next.frequentSwitchAlertAt &&
          next.frequentSwitchAlertAt !== prev?.frequentSwitchAlertAt
        ) {
          setToastTip('检测到频繁切换窗口 · 深呼吸回到主线')
        }

        if (!wasOvertimeRef.current && next.isOvertime) {
          playOvertimeGentleChime()
          setToastTip('已达目标时长 · 无感顺延守护中')
        }
        wasOvertimeRef.current = next.isOvertime

        if (
          next.phase === 'peeking' &&
          next.peekRemainingSeconds <= 5 &&
          next.peekRemainingSeconds > 0
        ) {
          playSubtleTick()
        }
        return next
      })
    })

    const unsubTheme = window.flowAPI.onThemeChanged((nextTheme) => {
      applyDomDarkClass(nextTheme.effectiveDark)
    })

    return () => {
      ambientNoise.stop()
      unsubState()
      unsubTheme()
    }
  }, [applyDomDarkClass])

  // Sync procedural white noise playback with active Flow state
  useEffect(() => {
    const shouldPlay =
      Boolean(state) &&
      (state!.phase === 'flowing' || state!.phase === 'peeking') &&
      state!.whiteNoiseActive

    if (shouldPlay && state) {
      ambientNoise.play(state.whiteNoiseSound, state.whiteNoiseVolume)
    } else {
      ambientNoise.stop()
    }
  }, [state?.phase, state?.whiteNoiseActive, state?.whiteNoiseSound, state?.whiteNoiseVolume])

  useEffect(() => {
    if (!toastTip) return
    const t = setTimeout(() => setToastTip(null), 3400)
    return () => clearTimeout(t)
  }, [toastTip])

  useEffect(() => {
    if (!confirmingExit) return
    if (cooldownLeft <= 0) return
    const timer = setInterval(() => {
      setCooldownLeft((c) => Math.max(0, c - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [confirmingExit, cooldownLeft])

  const toggleExpanded = (nextVal?: boolean) => {
    const target = typeof nextVal === 'boolean' ? nextVal : !expanded
    setExpanded(target)
    if (!target) {
      setConfirmingExit(false)
    }
    void window.flowAPI.setCapsuleExpanded(target)
  }

  const handleEmergencyPeek = async () => {
    const res = await window.flowAPI.triggerEmergencyPeek()
    if (!res.ok && res.reason) {
      setToastTip(res.reason)
    } else {
      toggleExpanded(false)
    }
  }

  const handleFinishPeekNow = async () => {
    await window.flowAPI.finishEmergencyPeek()
    toggleExpanded(false)
  }

  const beginCooldownExit = () => {
    if (state?.isOvertime) {
      void confirmStopFlow(true)
      return
    }
    setCooldownLeft(state?.cooldownSeconds ?? 10)
    setConfirmingExit(true)
  }

  const confirmStopFlow = async (completedGoal: boolean) => {
    ambientNoise.stop()
    const res = await window.flowAPI.stopFlow({ completedGoal })
    if (res.ok) {
      setConfirmingExit(false)
      setExpanded(false)
    } else if (res.reason) {
      setToastTip(res.reason)
    }
  }

  if (!state || (state.phase !== 'flowing' && state.phase !== 'peeking')) {
    return <div className="w-full h-full bg-transparent" />
  }

  const isPeeking = state.phase === 'peeking'
  const isOvertime = state.isOvertime
  const isHardcore = state.exitLockMode === 'hardcore' && !isOvertime
  const progressRatio = isOvertime
    ? 1
    : state.totalSeconds > 0
      ? Math.max(
          0,
          Math.min(1, (state.totalSeconds - state.remainingSeconds) / state.totalSeconds)
        )
      : 0

  const peekRatio = isPeeking ? Math.max(0, Math.min(1, state.peekRemainingSeconds / 60)) : 0
  const ringRatio = isPeeking ? peekRatio : progressRatio

  const radius = 8.5
  const circumference = 2 * Math.PI * radius
  const strokeDashoffset = circumference * (1 - ringRatio)

  const peekRemainsCount = Math.max(0, state.maxPeeksPerSession - state.peekUsedCount)
  const ghostFade =
    lowProfile && !hovered && !expanded && !isPeeking ? 'opacity-45' : 'opacity-100'

  const ringStrokeColor = isPeeking ? '#FF9500' : isOvertime ? '#34C759' : '#007AFF'
  const currentSoundMeta =
    AMBIENT_SOUND_PRESETS.find((p) => p.id === state.whiteNoiseSound) || AMBIENT_SOUND_PRESETS[0]

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`w-full px-3.5 py-3 transition-opacity duration-300 ease-apple ${ghostFade}`}
    >
      <div
        className={`backdrop-blur-2xl overflow-hidden transition-all duration-300 ease-apple ${
          expanded ? 'rounded-[22px]' : 'rounded-[25px]'
        }`}
        style={{
          backgroundColor: 'var(--apple-capsule-bg)',
          border: isPeeking
            ? '1px solid rgba(255, 149, 0, 0.55)'
            : isOvertime
              ? '1px solid rgba(52, 199, 89, 0.45)'
              : '0.5px solid var(--apple-capsule-border)',
          boxShadow: 'var(--apple-capsule-shadow)'
        }}
      >
        {/* Compact Dynamic Island Pill Row (48px) */}
        <div className="h-[48px] px-3.5 flex items-center justify-between gap-2">
          <div className="drag-region flex items-center gap-2.5 min-w-0 flex-1 cursor-grab active:cursor-grabbing py-1.5">
            <div className="relative w-[22px] h-[22px] flex items-center justify-center shrink-0">
              <svg className="w-[22px] h-[22px] -rotate-90" viewBox="0 0 22 22">
                <circle
                  cx="11"
                  cy="11"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  className="text-black/[0.08] dark:text-white/[0.12]"
                />
                <circle
                  cx="11"
                  cy="11"
                  r={radius}
                  fill="none"
                  stroke={ringStrokeColor}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-700 ease-apple"
                />
              </svg>
              <span
                className={`absolute w-[6px] h-[6px] rounded-full animate-apple-pulse ${
                  isPeeking ? 'bg-[#FF9500]' : 'bg-[#34C759]'
                }`}
              />
            </div>

            <div className="min-w-0 flex-1">
              {toastTip ? (
                <div className="text-[12px] font-medium text-[#FF9500] dark:text-[#FF9F0A] truncate">
                  {toastTip}
                </div>
              ) : isPeeking ? (
                <div className="text-[12px] font-semibold text-[#CC7700] dark:text-[#FFB340] truncate">
                  查看消息 · {state.peekRemainingSeconds}s 后收起
                </div>
              ) : (
                <div
                  className="text-[13px] font-semibold tracking-tight truncate"
                  style={{ color: 'var(--apple-text-primary)' }}
                  title={state.taskTitle}
                >
                  {state.taskTitle}
                </div>
              )}
            </div>
          </div>

          <div className="no-drag flex items-center gap-1 shrink-0">
            {isPeeking ? (
              <button
                type="button"
                onClick={() => void handleFinishPeekNow()}
                className="px-2.5 py-1 rounded-full bg-[#FF9500] hover:brightness-105 active:scale-95 text-white font-semibold text-[11px] transition-all"
              >
                收起
              </button>
            ) : isOvertime ? (
              <button
                type="button"
                onClick={() => void confirmStopFlow(true)}
                className="px-2.5 py-1 rounded-full bg-[#34C759] hover:brightness-105 active:scale-95 text-white font-semibold text-[11px] transition-all"
                title="心流顺延中，点击完成结算"
              >
                完成
              </button>
            ) : (
              isHardcore && (
                <span
                  title="严格锁定中"
                  className="text-[#FF9500] dark:text-[#FF9F0A] flex items-center pr-0.5"
                >
                  <Lock className="w-3.5 h-3.5" />
                </span>
              )
            )}

            <span
              className={`font-mono text-[13.5px] font-semibold tabular-nums tracking-tight px-0.5 ${
                isPeeking
                  ? 'text-[#CC7700] dark:text-[#FFB340]'
                  : isOvertime
                    ? 'text-[#248A3D] dark:text-[#30D158]'
                    : 'text-[#007AFF] dark:text-[#0A84FF]'
              }`}
            >
              {isOvertime
                ? `+${formatTimer(state.overtimeSeconds)}`
                : formatTimer(state.remainingSeconds)}
            </span>

            {/* Brain Dump Quick Trigger */}
            <button
              type="button"
              onClick={() => void window.flowAPI.openBrainDump()}
              title="记一条闪念 (Alt+N)"
              className="w-[24px] h-[24px] rounded-full flex items-center justify-center text-[var(--apple-text-tertiary)] hover:text-[var(--apple-text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors"
            >
              <NotebookPen className="w-3.5 h-3.5" />
            </button>

            {/* White Noise Quick Toggle */}
            <button
              type="button"
              onClick={() => void window.flowAPI.toggleWhiteNoise()}
              title={
                state.whiteNoiseActive
                  ? `关闭白噪音（${currentSoundMeta.name}）`
                  : `开启白噪音（${currentSoundMeta.name}）`
              }
              className={`w-[24px] h-[24px] rounded-full flex items-center justify-center transition-colors ${
                state.whiteNoiseActive
                  ? 'bg-[#007AFF]/15 text-[#007AFF] dark:text-[#0A84FF]'
                  : 'text-[var(--apple-text-tertiary)] hover:text-[var(--apple-text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
            </button>

            {/* Low-profile Opacity Toggle */}
            <button
              type="button"
              onClick={() => setLowProfile((v) => !v)}
              title={lowProfile ? '恢复常亮' : '低存在感半透明'}
              className={`w-[24px] h-[24px] rounded-full flex items-center justify-center transition-colors ${
                lowProfile
                  ? 'bg-[#007AFF]/15 text-[#007AFF] dark:text-[#0A84FF]'
                  : 'text-[var(--apple-text-tertiary)] hover:text-[var(--apple-text-primary)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>

            {/* Expand Drawer Button */}
            <button
              type="button"
              onClick={() => toggleExpanded()}
              title={expanded ? '收起' : '更多控制'}
              className="w-[24px] h-[24px] rounded-full flex items-center justify-center transition-all hover:bg-black/[0.06] dark:hover:bg-white/[0.1] active:scale-90"
              style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
            >
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--apple-text-secondary)] transition-transform duration-300 ease-apple ${
                  expanded ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {/* Expanded Apple Action Drawer */}
        {expanded && (
          <div
            className="no-drag animate-sheet-in px-3.5 pb-3.5 pt-2.5 border-t space-y-2.5"
            style={{ borderColor: 'var(--apple-border)' }}
          >
            {!confirmingExit ? (
              <>
                <div className="flex items-center justify-between text-[11px] text-[var(--apple-text-secondary)] px-0.5">
                  <span>
                    拦截分心{' '}
                    <strong className="font-semibold text-[var(--apple-text-primary)]">
                      {state.interceptCount}
                    </strong>{' '}
                    次 · 闪念{' '}
                    <strong className="font-semibold text-[var(--apple-text-primary)]">
                      {state.sessionBrainDumps.length}
                    </strong>{' '}
                    条
                  </span>
                  <span>
                    临时查看剩余{' '}
                    <strong className="font-semibold text-[var(--apple-text-primary)]">
                      {peekRemainsCount}
                    </strong>{' '}
                    次
                  </span>
                </div>

                {/* Quick White Noise Switcher Row */}
                <div className="space-y-1">
                  <div className="text-[10.5px] text-[var(--apple-text-tertiary)] px-0.5">
                    白噪音音景（再次点击关闭）
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {AMBIENT_SOUND_PRESETS.map((preset) => {
                      const isActive =
                        state.whiteNoiseActive && state.whiteNoiseSound === preset.id
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            if (isActive) {
                              void window.flowAPI.toggleWhiteNoise(false)
                            } else {
                              void window.flowAPI.setWhiteNoiseSound(preset.id)
                            }
                          }}
                          className={`py-1 rounded-[8px] text-[11px] font-medium transition-all active:scale-95 ${
                            isActive
                              ? 'bg-[#007AFF] dark:bg-[#0A84FF] text-white font-semibold'
                              : 'text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)]'
                          }`}
                          style={
                            isActive ? undefined : { backgroundColor: 'var(--apple-subtle-fill)' }
                          }
                        >
                          {preset.shortName}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Quick Focus Backdrop Style Switcher Row */}
                <div className="space-y-1">
                  <div className="text-[10.5px] text-[var(--apple-text-tertiary)] px-0.5">
                    专注背景幕布（再次点击关闭）
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {BACKDROP_STYLE_PRESETS.map((bg) => {
                      const isActive = state.spotlightActive && state.backdropStyle === bg.id
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() => {
                            if (isActive) {
                              void window.flowAPI.toggleSpotlight(false)
                            } else {
                              void window.flowAPI.setBackdropStyle(bg.id)
                            }
                          }}
                          className={`py-1 rounded-[8px] text-[11px] font-medium transition-all active:scale-95 ${
                            isActive
                              ? 'bg-[#5856D6] dark:bg-[#5E5CE6] text-white font-semibold'
                              : 'text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)]'
                          }`}
                          style={
                            isActive ? undefined : { backgroundColor: 'var(--apple-subtle-fill)' }
                          }
                        >
                          {bg.shortName}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Quick Environment Row: Secondary Display Blackout + Extend +15m */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void window.flowAPI.toggleBlackoutDisplays()}
                    className={`py-1.5 px-2.5 rounded-[10px] text-[11.5px] font-medium flex items-center justify-center gap-1.5 transition-all active:scale-95 ${
                      state.blackoutOtherDisplays
                        ? 'bg-black/80 text-white dark:bg-white/15 dark:text-white'
                        : 'text-[var(--apple-text-secondary)]'
                    }`}
                    style={
                      state.blackoutOtherDisplays
                        ? undefined
                        : { backgroundColor: 'var(--apple-subtle-fill)' }
                    }
                  >
                    <MonitorOff className="w-3.5 h-3.5" />
                    {state.blackoutOtherDisplays ? '副屏已黑屏' : '黑屏其余副屏'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void window.flowAPI.extendFlowMinutes(15)
                      setToastTip('已顺延增加 15 分钟专注时长')
                    }}
                    className="py-1.5 px-2.5 rounded-[10px] text-[11.5px] font-medium text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)] flex items-center justify-center gap-1 transition-all active:scale-95"
                    style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    续时 15 分钟
                  </button>
                </div>

                {/* 60s Peek Action */}
                {isPeeking ? (
                  <button
                    type="button"
                    onClick={() => void handleFinishPeekNow()}
                    className="w-full py-2 rounded-[11px] bg-[#FF9500] text-white font-semibold text-[12.5px] flex items-center justify-center gap-1.5 active:scale-[0.985] transition-all"
                  >
                    <Check className="w-3.5 h-3.5" />
                    消息已看完 · 立即收起 ({state.peekRemainingSeconds}s)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={peekRemainsCount <= 0}
                    onClick={() => void handleEmergencyPeek()}
                    className={`w-full py-2 rounded-[11px] text-[12.5px] font-medium flex items-center justify-center gap-1.5 transition-all active:scale-[0.985] ${
                      peekRemainsCount > 0
                        ? 'bg-[#007AFF]/12 hover:bg-[#007AFF]/18 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:hover:bg-[#0A84FF]/28 dark:text-[#409CFF]'
                        : 'opacity-45 cursor-not-allowed text-[var(--apple-text-tertiary)]'
                    }`}
                    style={
                      peekRemainsCount > 0
                        ? undefined
                        : { backgroundColor: 'var(--apple-subtle-fill)' }
                    }
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    {peekRemainsCount > 0
                      ? '临时查看消息 60 秒（看完自动收起）'
                      : '本轮查看次数已用完'}
                  </button>
                )}

                {/* Exit or Hardcore Lock Row */}
                {isHardcore ? (
                  <div className="w-full py-2 px-3 rounded-[11px] bg-[#FF9500]/12 dark:bg-[#FF9F0A]/18 text-[11.5px] font-medium text-[#CC7700] dark:text-[#FFB340] flex items-center justify-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>严格锁定中 · {formatTimer(state.remainingSeconds)} 后自动解锁</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={beginCooldownExit}
                    className={`w-full py-1.5 rounded-[11px] text-[12px] font-medium active:scale-[0.985] transition-all ${
                      isOvertime
                        ? 'bg-[#34C759] text-white font-semibold'
                        : 'text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)]'
                    }`}
                    style={
                      isOvertime ? undefined : { backgroundColor: 'var(--apple-subtle-fill)' }
                    }
                  >
                    {isOvertime ? '✓ 完成本轮心流并恢复桌面' : '完成或结束专注…'}
                  </button>
                )}
              </>
            ) : (
              /* 10s Calm Action Sheet Confirmation */
              <div className="space-y-2">
                <div className="text-[12px] text-[var(--apple-text-secondary)] px-0.5 leading-snug">
                  正在专注「
                  <span className="font-medium text-[var(--apple-text-primary)]">
                    {state.taskTitle}
                  </span>
                  」，要现在离开吗？
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setConfirmingExit(false)
                    toggleExpanded(false)
                  }}
                  className="w-full py-2 rounded-[11px] bg-[#007AFF] dark:bg-[#0A84FF] text-white font-semibold text-[12.5px] active:scale-[0.985] transition-transform"
                >
                  继续专注
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={cooldownLeft > 0}
                    onClick={() => void confirmStopFlow(true)}
                    className={`py-1.5 rounded-[10px] text-[11.5px] font-medium transition-all ${
                      cooldownLeft > 0
                        ? 'opacity-50 cursor-not-allowed text-[var(--apple-text-tertiary)]'
                        : 'bg-[#34C759]/15 text-[#248A3D] dark:bg-[#30D158]/20 dark:text-[#30D158] active:scale-95'
                    }`}
                    style={
                      cooldownLeft > 0
                        ? { backgroundColor: 'var(--apple-subtle-fill)' }
                        : undefined
                    }
                  >
                    {cooldownLeft > 0 ? `冷静确认 (${cooldownLeft}s)` : '已完成目标'}
                  </button>

                  <button
                    type="button"
                    disabled={cooldownLeft > 0}
                    onClick={() => void confirmStopFlow(false)}
                    className={`py-1.5 rounded-[10px] text-[11.5px] font-medium transition-all ${
                      cooldownLeft > 0
                        ? 'opacity-50 cursor-not-allowed text-[var(--apple-text-tertiary)]'
                        : 'bg-[#FF3B30]/14 text-[#D70015] dark:bg-[#FF453A]/20 dark:text-[#FF6961] active:scale-95'
                    }`}
                    style={
                      cooldownLeft > 0
                        ? { backgroundColor: 'var(--apple-subtle-fill)' }
                        : undefined
                    }
                  >
                    {cooldownLeft > 0 ? `请深呼吸 (${cooldownLeft}s)` : '结束本轮'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
