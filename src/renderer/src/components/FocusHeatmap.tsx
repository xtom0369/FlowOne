import React, { useMemo, useState } from 'react'
import { Flame, Sparkles, X } from 'lucide-react'
import type { FlowSessionRecord } from '@shared/types'
import { AppleSegmentedControl } from './AppleControls'

export interface DayFocusSummary {
  dateKey: string // YYYY-MM-DD (local timezone)
  date: Date
  totalMinutes: number
  sessionCount: number
  interceptCount: number
  level: 0 | 1 | 2 | 3 | 4
  isToday: boolean
  isFuture: boolean
}

export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function computeLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0
  if (minutes < 30) return 1
  if (minutes < 90) return 2
  if (minutes < 180) return 3
  return 4
}

export function computeFocusStreaks(history: FlowSessionRecord[]): {
  currentStreak: number
  bestStreak: number
  activeDaysTotal: number
  todayMinutes: number
  todayLevel: 0 | 1 | 2 | 3 | 4
} {
  const dayMinutesMap = new Map<string, number>()
  for (const item of history) {
    const dt = new Date(item.startedAt)
    if (Number.isNaN(dt.getTime())) continue
    const key = toLocalDateKey(dt)
    const mins = Math.max(1, Math.round(item.actualSeconds / 60))
    dayMinutesMap.set(key, (dayMinutesMap.get(key) || 0) + mins)
  }

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayKey = toLocalDateKey(today)
  const todayMinutes = dayMinutesMap.get(todayKey) || 0

  // Current streak: counts back from today (or yesterday if user hasn't started today yet)
  let currentStreak = 0
  const cursor = new Date(today)
  if (!dayMinutesMap.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1)
  }
  while (dayMinutesMap.has(toLocalDateKey(cursor))) {
    currentStreak += 1
    cursor.setDate(cursor.getDate() - 1)
  }

  // Best streak across all recorded dates
  const sortedKeys = Array.from(dayMinutesMap.keys()).sort()
  let bestStreak = 0
  let run = 0
  let prevTime: number | null = null
  for (const key of sortedKeys) {
    const [y, m, d] = key.split('-').map(Number)
    const t = new Date(y, m - 1, d).getTime()
    if (prevTime !== null && Math.round((t - prevTime) / 86400000) === 1) {
      run += 1
    } else {
      run = 1
    }
    if (run > bestStreak) bestStreak = run
    prevTime = t
  }

  return {
    currentStreak,
    bestStreak,
    activeDaysTotal: dayMinutesMap.size,
    todayMinutes,
    todayLevel: computeLevel(todayMinutes)
  }
}

const WEEKDAY_LABELS = ['一', '', '三', '', '五', '', '日']

const LEVEL_COLORS_LIGHT: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'rgba(118, 118, 128, 0.12)',
  1: '#B8F2C7',
  2: '#64DF83',
  3: '#34C759',
  4: '#1D8F3B'
}

const LEVEL_COLORS_DARK: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'rgba(255, 255, 255, 0.075)',
  1: '#154726',
  2: '#1E733B',
  3: '#29AD4C',
  4: '#32D74B'
}

export function FocusHeatmap(props: {
  history: FlowSessionRecord[]
  isDark: boolean
  selectedDateKey: string | null
  onSelectDateKey: (dateKey: string | null) => void
}): React.JSX.Element {
  const { history, isDark, selectedDateKey, onSelectDateKey } = props
  const [rangeMode, setRangeMode] = useState<'half' | 'year'>('half')
  const [hoveredDay, setHoveredDay] = useState<DayFocusSummary | null>(null)

  const weeksCount = rangeMode === 'half' ? 26 : 52

  const { columns, monthHeaders, periodActiveDays, periodTotalMinutes, streaks } = useMemo(() => {
    const byDay = new Map<
      string,
      { totalSec: number; sessionCount: number; interceptCount: number }
    >()

    for (const item of history) {
      const dt = new Date(item.startedAt)
      if (Number.isNaN(dt.getTime())) continue
      const key = toLocalDateKey(dt)
      const prev = byDay.get(key) || { totalSec: 0, sessionCount: 0, interceptCount: 0 }
      prev.totalSec += item.actualSeconds
      prev.sessionCount += 1
      prev.interceptCount += item.interceptCount
      byDay.set(key, prev)
    }

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayKey = toLocalDateKey(today)

    // Align grid end to Sunday of the current week (Monday = 0 .. Sunday = 6)
    const todayMonIndex = (today.getDay() + 6) % 7
    const endOfWeek = new Date(today)
    endOfWeek.setDate(today.getDate() + (6 - todayMonIndex))

    const startDate = new Date(endOfWeek)
    startDate.setDate(endOfWeek.getDate() - weeksCount * 7 + 1)

    const cols: DayFocusSummary[][] = []
    const months: Array<{ colIndex: number; label: string }> = []
    let lastMonth = -1
    let activeDays = 0
    let totalMins = 0

    const iter = new Date(startDate)
    for (let w = 0; w < weeksCount; w++) {
      const weekCol: DayFocusSummary[] = []
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(iter)
        const key = toLocalDateKey(cellDate)
        const isFuture = cellDate.getTime() > today.getTime()
        const agg = byDay.get(key)
        const mins = agg ? Math.max(1, Math.round(agg.totalSec / 60)) : 0
        if (!isFuture && mins > 0) {
          activeDays += 1
          totalMins += mins
        }
        if (d === 0 && cellDate.getMonth() !== lastMonth) {
          // Avoid crowded month label at very first partial edge unless enough room
          if (w === 0 || w - (months[months.length - 1]?.colIndex ?? -4) >= 3) {
            months.push({ colIndex: w, label: `${cellDate.getMonth() + 1}月` })
          }
          lastMonth = cellDate.getMonth()
        }
        weekCol.push({
          dateKey: key,
          date: cellDate,
          totalMinutes: mins,
          sessionCount: agg?.sessionCount || 0,
          interceptCount: agg?.interceptCount || 0,
          level: isFuture ? 0 : computeLevel(mins),
          isToday: key === todayKey,
          isFuture
        })
        iter.setDate(iter.getDate() + 1)
      }
      cols.push(weekCol)
    }

    return {
      columns: cols,
      monthHeaders: months,
      periodActiveDays: activeDays,
      periodTotalMinutes: totalMins,
      streaks: computeFocusStreaks(history)
    }
  }, [history, weeksCount])

  const palette = isDark ? LEVEL_COLORS_DARK : LEVEL_COLORS_LIGHT
  const cellPx = rangeMode === 'half' ? 14 : 9
  const gapPx = rangeMode === 'half' ? 4 : 2.5

  const feedbackText = useMemo(() => {
    if (streaks.todayMinutes <= 0) {
      return '今天尚未点亮格子，试试「5 分钟起步」轻松点亮今日第一格。'
    }
    if (streaks.todayMinutes < 45) {
      return `今日已点亮专注格子（${streaks.todayMinutes} 分钟），继续保持心流节奏。`
    }
    if (streaks.todayMinutes < 120) {
      return `状态正佳！今日已深度专注 ${streaks.todayMinutes} 分钟，时间格子正在变深。`
    }
    return `心流大师日！今日累计专注 ${streaks.todayMinutes} 分钟，已点亮高强度深绿格。`
  }, [streaks.todayMinutes])

  const activeInspectDay =
    hoveredDay ||
    (selectedDateKey
      ? columns.flat().find((d) => d.dateKey === selectedDateKey) || null
      : null)

  return (
    <section
      className="rounded-[14px] border p-4 backdrop-blur-xl space-y-3.5 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
      style={{
        backgroundColor: 'var(--apple-card)',
        borderColor: 'var(--apple-border)'
      }}
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[14.5px] font-semibold tracking-tight">专注时间格子</h2>
            {streaks.currentStreak > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#34C759]/14 text-[#1E8E3E] dark:bg-[#30D158]/20 dark:text-[#32D74B]">
                <Flame className="w-3 h-3" />
                连续 {streaks.currentStreak} 天
              </span>
            )}
          </div>
          <p className="text-[11.5px] text-[var(--apple-text-secondary)] mt-0.5">
            {rangeMode === 'half' ? '近半年' : '近一年'}共点亮{' '}
            <strong className="font-semibold text-[var(--apple-text-primary)]">
              {periodActiveDays}
            </strong>{' '}
            天 · 累计{' '}
            <strong className="font-semibold text-[var(--apple-text-primary)]">
              {periodTotalMinutes >= 60
                ? `${(periodTotalMinutes / 60).toFixed(1)} 小时`
                : `${periodTotalMinutes} 分钟`}
            </strong>
            {streaks.bestStreak > 0 && ` · 最长连击 ${streaks.bestStreak} 天`}
          </p>
        </div>

        <div className="w-[132px] shrink-0">
          <AppleSegmentedControl<'half' | 'year'>
            size="sm"
            value={rangeMode}
            onChange={(v) => setRangeMode(v)}
            options={[
              { value: 'half', label: '近半年' },
              { value: 'year', label: '全年' }
            ]}
          />
        </div>
      </div>

      {/* Heatmap Matrix */}
      <div className="overflow-x-auto pb-1">
        <div className="inline-block min-w-full">
          {/* Month Header Row */}
          <div className="relative h-4 ml-[22px] mb-1">
            {monthHeaders.map((m) => (
              <span
                key={`${m.colIndex}_${m.label}`}
                className="absolute text-[10px] font-medium text-[var(--apple-text-tertiary)]"
                style={{ left: `${m.colIndex * (cellPx + gapPx)}px` }}
              >
                {m.label}
              </span>
            ))}
          </div>

          <div className="flex items-start">
            {/* Weekday Labels */}
            <div
              className="flex flex-col mr-[6px] shrink-0"
              style={{ gap: `${gapPx}px` }}
            >
              {WEEKDAY_LABELS.map((label, i) => (
                <div
                  key={i}
                  className="text-[9.5px] text-[var(--apple-text-tertiary)] flex items-center justify-end w-4"
                  style={{ height: `${cellPx}px` }}
                >
                  {label}
                </div>
              ))}
            </div>

            {/* Weeks Columns */}
            <div className="flex" style={{ gap: `${gapPx}px` }}>
              {columns.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col" style={{ gap: `${gapPx}px` }}>
                  {week.map((day) => {
                    const isSelected = selectedDateKey === day.dateKey
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        disabled={day.isFuture}
                        onMouseEnter={() => !day.isFuture && setHoveredDay(day)}
                        onMouseLeave={() => setHoveredDay(null)}
                        onClick={() => {
                          if (day.isFuture) return
                          onSelectDateKey(isSelected ? null : day.dateKey)
                        }}
                        className={`transition-all duration-150 focus:outline-none ${
                          day.isFuture
                            ? 'opacity-20 cursor-default'
                            : 'cursor-pointer hover:scale-125'
                        }`}
                        style={{
                          width: `${cellPx}px`,
                          height: `${cellPx}px`,
                          borderRadius: rangeMode === 'half' ? '3.5px' : '2.2px',
                          backgroundColor: palette[day.level],
                          boxShadow: isSelected
                            ? '0 0 0 1.8px #007AFF'
                            : day.isToday
                              ? isDark
                                ? '0 0 0 1.4px rgba(255,255,255,0.65)'
                                : '0 0 0 1.4px rgba(0,122,255,0.65)'
                              : day.level === 4 && isDark
                                ? '0 0 6px rgba(50, 215, 75, 0.35)'
                                : undefined
                        }}
                        aria-label={`${day.dateKey} 专注 ${day.totalMinutes} 分钟`}
                      />
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Live Inspection & Positive Feedback Footer */}
      <div
        className="pt-2.5 border-t flex items-center justify-between gap-3 flex-wrap"
        style={{ borderColor: 'var(--apple-border)' }}
      >
        <div className="flex items-center gap-2 min-w-0 text-[11.5px]">
          {activeInspectDay ? (
            <>
              <span
                className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: palette[activeInspectDay.level] }}
              />
              <span className="font-medium text-[var(--apple-text-primary)]">
                {activeInspectDay.date.toLocaleDateString('zh-CN', {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  weekday: 'short'
                })}
              </span>
              <span className="text-[var(--apple-text-secondary)]">
                {activeInspectDay.totalMinutes > 0
                  ? `专注 ${activeInspectDay.totalMinutes} 分钟 · 完成 ${activeInspectDay.sessionCount} 轮 · 拦截 ${activeInspectDay.interceptCount} 次`
                  : '当天暂无专注记录'}
              </span>
              {selectedDateKey && (
                <button
                  type="button"
                  onClick={() => onSelectDateKey(null)}
                  className="ml-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10.5px] bg-[#007AFF]/12 text-[#007AFF] dark:bg-[#0A84FF]/20 dark:text-[#409CFF]"
                >
                  清除筛选
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </>
          ) : (
            <span className="text-[var(--apple-text-secondary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#34C759] shrink-0" />
              {feedbackText}
            </span>
          )}
        </div>

        {/* Color Scale Legend */}
        <div className="flex items-center gap-1 text-[10.5px] text-[var(--apple-text-tertiary)] shrink-0">
          <span>少</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className="w-[10px] h-[10px] rounded-[2.5px]"
              style={{ backgroundColor: palette[lvl] }}
              title={
                lvl === 0
                  ? '0 分钟'
                  : lvl === 1
                    ? '1–29 分钟'
                    : lvl === 2
                      ? '30–89 分钟'
                      : lvl === 3
                        ? '90–179 分钟'
                        : '180+ 分钟'
              }
            />
          ))}
          <span>多</span>
        </div>
      </div>
    </section>
  )
}
