import React, { useCallback, useEffect, useRef, useState } from 'react'
import { CornerDownLeft, Hourglass, NotebookPen, X } from 'lucide-react'
import type { ModalOverlayMode } from '@shared/types'
import { AppleIconBadge } from './components/AppleControls'

export default function ModalApp(): React.JSX.Element {
  const [mode, setMode] = useState<ModalOverlayMode>({ type: 'hidden' })
  const [dumpText, setDumpText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const closeTabBtnRef = useRef<HTMLButtonElement>(null)

  const applyDomDarkClass = useCallback((isDark: boolean) => {
    const root = document.documentElement
    if (isDark) root.classList.add('dark')
    else root.classList.remove('dark')
  }, [])

  useEffect(() => {
    void window.flowAPI.getInitialData().then((init) => {
      if (init.theme) applyDomDarkClass(init.theme.effectiveDark)
      if (init.modalMode) setMode(init.modalMode)
    })

    const unsubMode = window.flowAPI.onModalModeChanged((nextMode) => {
      setMode(nextMode)
      if (nextMode.type === 'brain-dump') {
        setDumpText('')
        setTimeout(() => inputRef.current?.focus(), 40)
      } else if (nextMode.type === 'browser-intercept') {
        setTimeout(() => closeTabBtnRef.current?.focus(), 40)
      }
    })

    const unsubTheme = window.flowAPI.onThemeChanged((theme) => {
      applyDomDarkClass(theme.effectiveDark)
    })

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void window.flowAPI.closeModal()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      unsubMode()
      unsubTheme()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [applyDomDarkClass])

  const handleSubmitDump = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!dumpText.trim()) {
      await window.flowAPI.closeModal()
      return
    }
    await window.flowAPI.submitBrainDump(dumpText)
    setDumpText('')
  }

  if (mode.type === 'hidden') {
    return <div className="w-full h-full bg-transparent" />
  }

  if (mode.type === 'brain-dump') {
    return (
      <div className="w-full h-full p-4 flex items-start justify-center">
        <form
          onSubmit={handleSubmitDump}
          className="animate-sheet-in w-full rounded-[18px] backdrop-blur-2xl overflow-hidden"
          style={{
            backgroundColor: 'var(--apple-capsule-bg)',
            border: '0.5px solid var(--apple-capsule-border)',
            boxShadow: 'var(--apple-capsule-shadow)'
          }}
        >
          <div className="px-4 py-3.5 flex items-center gap-3">
            <AppleIconBadge color="indigo" size="sm">
              <NotebookPen className="w-3.5 h-3.5" />
            </AppleIconBadge>

            <input
              ref={inputRef}
              type="text"
              value={dumpText}
              onChange={(e) => setDumpText(e.target.value)}
              placeholder="记下脑中突然冒出的杂念，回车封存回到主线…"
              className="flex-1 bg-transparent text-[14.5px] font-medium placeholder:text-[var(--apple-text-tertiary)] focus:outline-none select-text"
              style={{ color: 'var(--apple-text-primary)' }}
            />

            <button
              type="button"
              onClick={() => void window.flowAPI.closeModal()}
              className="p-1 rounded-full text-[var(--apple-text-tertiary)] hover:text-[var(--apple-text-primary)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="px-4 py-2 border-t flex items-center justify-between text-[11px] text-[var(--apple-text-tertiary)]"
            style={{ borderColor: 'var(--apple-border)' }}
          >
            <span>专注期间已封存保护，完成后统一交还处理</span>
            <span className="flex items-center gap-1 font-medium text-[#007AFF] dark:text-[#0A84FF]">
              <CornerDownLeft className="w-3 h-3" />
              回车封存 · Esc 取消
            </span>
          </div>
        </form>
      </div>
    )
  }

  // Browser Entertainment Site Interceptor (Apple Screen Time style)
  const { alert, taskTitle } = mode

  return (
    <div className="w-full h-full p-4 flex items-center justify-center">
      <div
        className="animate-sheet-in w-full rounded-[22px] p-5 backdrop-blur-2xl space-y-4"
        style={{
          backgroundColor: 'var(--apple-capsule-bg)',
          border: '0.5px solid var(--apple-capsule-border)',
          boxShadow: 'var(--apple-capsule-shadow)'
        }}
      >
        <div className="flex items-start gap-3.5">
          <AppleIconBadge color="orange">
            <Hourglass className="w-4 h-4" />
          </AppleIconBadge>
          <div className="min-w-0 flex-1">
            <div
              className="text-[15px] font-semibold tracking-tight"
              style={{ color: 'var(--apple-text-primary)' }}
            >
              已帮你拦住娱乐网页 · {alert.matchedRuleLabel}
            </div>
            <div className="text-[12px] text-[var(--apple-text-secondary)] mt-0.5 truncate">
              当前标签页：{alert.pageTitle}
            </div>
            <div className="text-[12px] text-[var(--apple-text-secondary)] mt-1">
              此刻唯一目标：「
              <span className="font-semibold text-[#007AFF] dark:text-[#0A84FF]">
                {taskTitle}
              </span>
              」
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <button
            ref={closeTabBtnRef}
            type="button"
            onClick={() => void window.flowAPI.browserInterceptAction('close-tab', alert)}
            className="w-full py-2.5 rounded-[11px] bg-[#007AFF] hover:bg-[#0071EB] dark:bg-[#0A84FF] text-white font-semibold text-[13.5px] active:scale-[0.985] transition-all focus:outline-none"
          >
            关闭此标签页并回到专注（推荐）
          </button>

          <button
            type="button"
            onClick={() => void window.flowAPI.browserInterceptAction('allow-page', alert)}
            className="w-full py-1.5 rounded-[10px] text-[12px] font-medium text-[var(--apple-text-secondary)] hover:text-[var(--apple-text-primary)] active:scale-[0.985] transition-all"
            style={{ backgroundColor: 'var(--apple-subtle-fill)' }}
          >
            这是工作查阅资料 · 本轮放行此页面
          </button>
        </div>
      </div>
    </div>
  )
}
