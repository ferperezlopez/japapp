const STATUS = {
  draft: { label: "Borrador", className: "bg-amber-soft text-amber-ink" },
  open: { label: "Abierta", className: "bg-brand-soft text-brand-ink" },
  closed: { label: "Cerrada", className: "bg-surface-border text-foreground/60" },
  awarded: { label: "Premiada", className: "bg-amber text-[#4d3900]" },
} as const;

export function StatusBadge({ status }: { status: keyof typeof STATUS }) {
  const { label, className } = STATUS[status];
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>
      {label}
    </span>
  );
}
