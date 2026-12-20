export function LogoMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" />
      <rect x="9.25" y="2" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" opacity="0.65" />
      <rect x="16.5" y="2" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" opacity="0.28" />
      <rect x="2" y="9.25" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" opacity="0.8" />
      <rect x="9.25" y="9.25" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" />
      <rect x="16.5" y="9.25" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" opacity="0.65" />
      <rect x="2" y="16.5" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" />
      <rect x="9.25" y="16.5" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" opacity="0.8" />
      <rect x="16.5" y="16.5" width="5.5" height="5.5" rx="1.2" fill="var(--primary)" />
    </svg>
  );
}
