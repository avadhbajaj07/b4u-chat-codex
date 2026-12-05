import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import type { ComponentType } from 'react'
import { cn } from '@/lib/utils'

export const metricTones = {
  mint: {
    surface: 'border-[#bfe9d8] bg-[#ddf8ed] [html[data-mode=dark]_&]:border-emerald-400/20 [html[data-mode=dark]_&]:bg-[#16342d]',
    icon: 'bg-[#bdebd9] text-[#125f4b] [html[data-mode=dark]_&]:bg-emerald-400/15 [html[data-mode=dark]_&]:text-emerald-200',
  },
  violet: {
    surface: 'border-[#dfcdf7] bg-[#eee3ff] [html[data-mode=dark]_&]:border-violet-400/20 [html[data-mode=dark]_&]:bg-[#332448]',
    icon: 'bg-[#ddc8fa] text-[#6235a2] [html[data-mode=dark]_&]:bg-violet-400/15 [html[data-mode=dark]_&]:text-violet-200',
  },
  peach: {
    surface: 'border-[#f6d8bd] bg-[#ffead7] [html[data-mode=dark]_&]:border-orange-400/20 [html[data-mode=dark]_&]:bg-[#43291f]',
    icon: 'bg-[#ffd4ae] text-[#8c411d] [html[data-mode=dark]_&]:bg-orange-400/15 [html[data-mode=dark]_&]:text-orange-200',
  },
  sky: {
    surface: 'border-[#c6ddf8] bg-[#e1efff] [html[data-mode=dark]_&]:border-blue-400/20 [html[data-mode=dark]_&]:bg-[#1d3149]',
    icon: 'bg-[#c9e0ff] text-[#22599f] [html[data-mode=dark]_&]:bg-blue-400/15 [html[data-mode=dark]_&]:text-blue-200',
  },
}

interface MetricCardProps {
  tone: keyof typeof metricTones
  title: string
  /** Pre-formatted value for display (e.g. "42" or "$1,250"). */
  value: string
  icon: ComponentType<{ className?: string }>
  /**
   * Delta-mode secondary row: arrow + delta text. Omit when the metric
   * doesn't have a sensible comparison (e.g. total pipeline value).
   */
  delta?: {
    /** Positive / negative / zero drives arrow + color. */
    sign: number
    /** Pre-formatted delta, e.g. "+3 vs yesterday". */
    label: string
  }
  /** Used instead of `delta` when the metric has a static subtitle. */
  subtitle?: string
}

export function MetricCard({ title, value, icon: Icon, delta, subtitle, tone }: MetricCardProps) {
  const palette = metricTones[tone]
  return (
    <div className={cn('min-w-0 rounded-2xl border p-3.5 sm:p-4', palette.surface)}>
      <div className="flex items-start justify-between gap-2">
        <p className="pt-1 text-xs leading-snug font-semibold text-foreground sm:text-sm">{title}</p>
        <div className={cn('grid size-8 shrink-0 place-items-center rounded-xl sm:size-9', palette.icon)}>
          <Icon className="size-4" />
        </div>
      </div>
      <p className="mt-3 text-3xl leading-none font-semibold tracking-tight tabular-nums text-foreground sm:text-4xl">
        {value}
      </p>
      {delta ? <DeltaRow sign={delta.sign} label={delta.label} /> : subtitle ? (
        <p className="mt-2 text-xs text-muted-foreground sm:text-sm">{subtitle}</p>
      ) : null}
    </div>
  )
}

function DeltaRow({ sign, label }: { sign: number; label: string }) {
  const tone =
    sign > 0
      ? 'text-primary'
      : sign < 0
      ? 'text-red-700 [html[data-mode=dark]_&]:text-red-300'
      : 'text-muted-foreground'
  const Arrow = sign > 0 ? ArrowUp : sign < 0 ? ArrowDown : Minus
  return (
    <div className={cn('mt-2 flex items-start gap-1 text-xs sm:text-sm', tone)}>
      <Arrow className="size-4 shrink-0" aria-hidden />
      <span className="tabular-nums">{label}</span>
    </div>
  )
}
