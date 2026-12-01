import { CheckCircle2, CircleDashed, Clock } from 'lucide-react';

interface StatusBadgeProps {
  imageCount: number;
  max?: number;
}

export function StatusBadge({ imageCount, max = 4 }: StatusBadgeProps) {
  if (imageCount >= max) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#86EFAC] bg-[#DCFCE7] px-2.5 py-1 text-xs font-semibold text-[#14532D] tabular-nums">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Completo {imageCount}/{max}</span>
      </span>
    );
  }

  if (imageCount > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#FCD34D] bg-[#FEF3C7] px-2.5 py-1 text-xs font-semibold text-[#78350F] tabular-nums">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Parcial {imageCount}/{max}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#CBD5E1] bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold text-[#334155] tabular-nums">
      <CircleDashed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Pendiente 0/{max}</span>
    </span>
  );
}
