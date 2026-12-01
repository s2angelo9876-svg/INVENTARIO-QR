export function InstitutionalMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="6" fill="#1E3A5F" />
      <rect x="8" y="8" width="6.5" height="20" rx="1" fill="#B91C1C" />
      <rect x="14.75" y="8" width="6.5" height="20" fill="#FFFFFF" />
      <rect x="21.5" y="8" width="6.5" height="20" rx="1" fill="#B91C1C" />
      <rect x="7.5" y="7.5" width="21" height="21" rx="1.5" stroke="#E2E8F0" strokeOpacity="0.4" />
    </svg>
  );
}
