/* Retrato abstracto de demostración. No es una foto ni un resultado real. */
export function DemoPortrait({ className }: { readonly className?: string }) {
  return (
    <svg
      viewBox="0 0 320 400"
      role="img"
      aria-label="Ilustración abstracta de un retrato para la demostración"
      className={className}
    >
      <defs>
        <linearGradient id="demo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c6f24e" />
          <stop offset="1" stopColor="#5eead4" />
        </linearGradient>
        <linearGradient id="demo-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0f14" />
          <stop offset="1" stopColor="#2a3442" />
        </linearGradient>
      </defs>
      <rect width="320" height="400" fill="url(#demo-bg)" />
      <circle cx="268" cy="58" r="34" fill="#f7f8f6" opacity="0.35" />
      <circle cx="52" cy="332" r="58" fill="#0b0f14" opacity="0.12" />
      <path
        d="M160 92c40 0 66 28 66 70 0 27-11 50-28 64l10 34h-96l10-34c-17-14-28-37-28-64 0-42 26-70 66-70Z"
        fill="url(#demo-body)"
      />
      <path
        d="M160 118c24 0 42 18 42 44 0 25-18 45-42 45s-42-20-42-45c0-26 18-44 42-44Z"
        fill="#c7d2d9"
        opacity="0.5"
      />
      <path d="M70 400c8-66 44-104 90-104s82 38 90 104H70Z" fill="url(#demo-body)" />
      <path
        d="M232 168c14 34 10 78-12 104"
        stroke="#f7f8f6"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.4"
        fill="none"
      />
    </svg>
  );
}
