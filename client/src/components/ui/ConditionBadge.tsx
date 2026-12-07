interface ConditionBadgeProps {
  value: string;
  kind: 'estado' | 'situacion';
}

const ESTADO_MAP: Record<string, { label: string; classes: string }> = {
  N: {
    label: 'Nuevo (N)',
    classes: 'border-[#93C5FD] bg-[#EFF6FF] text-[#1E3A5F]',
  },
  B: {
    label: 'Bueno (B)',
    classes: 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]',
  },
  R: {
    label: 'Regular (R)',
    classes: 'border-[#FCD34D] bg-[#FEF3C7] text-[#78350F]',
  },
  M: {
    label: 'Malo (M)',
    classes: 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B]',
  },
};

const SITUACION_MAP: Record<string, { label: string; classes: string }> = {
  U: {
    label: 'En uso (U)',
    classes: 'border-[#86EFAC] bg-[#DCFCE7] text-[#14532D]',
  },
  D: {
    label: 'En desuso (D)',
    classes: 'border-[#CBD5E1] bg-[#F1F5F9] text-[#334155]',
  },
};

export function ConditionBadge({ value, kind }: ConditionBadgeProps) {
  const normalized = value.trim().toUpperCase();
  if (!normalized) {
    return (
      <span className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
        Sin registrar
      </span>
    );
  }

  const lookup = kind === 'estado' ? ESTADO_MAP : SITUACION_MAP;
  const matched =
    lookup[normalized] ??
    lookup[normalized.charAt(0)];

  if (!matched) {
    return (
      <span className="inline-flex items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
        {value.trim()}
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${matched.classes}`}
    >
      {matched.label}
    </span>
  );
}
