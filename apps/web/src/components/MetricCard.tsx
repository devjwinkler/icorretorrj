import Icon, { type IconName } from "./Icon";

export interface DashboardMetric {
  label: string;
  value: string;
  note: string;
  icon: IconName;
  tone: "gold" | "blue" | "slate" | "green";
}

interface MetricCardProps {
  metric: DashboardMetric;
}

const toneStyles = {
  gold: "bg-highlight-soft text-highlight-strong ring-highlight-border",
  blue: "bg-primary-soft text-primary ring-primary/15",
  slate: "bg-surface-muted text-foreground ring-border",
  green: "bg-success-soft text-success-strong ring-success-border",
} satisfies Record<DashboardMetric["tone"], string>;

export default function MetricCard({ metric }: MetricCardProps) {
  return (
    <article className="rounded-2xl border border-border/80 bg-surface p-5 shadow-sm shadow-border/40 transition duration-200 hover:-translate-y-0.5 hover:shadow-md hover:shadow-border/60 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{metric.label}</p>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-tight text-slate-900">
            {metric.value}
          </p>
        </div>
        <span
          className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${toneStyles[metric.tone]}`}
        >
          <Icon name={metric.icon} className="size-[19px]" />
        </span>
      </div>
      <div className="mt-5">
        <span className="truncate text-xs text-slate-400">{metric.note}</span>
      </div>
    </article>
  );
}
