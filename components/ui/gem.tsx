// A cut gemstone drawn with the current text color.
export function Gem({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 90" className={className} fill="currentColor" aria-hidden="true">
      <path d="M22 4h56l20 26H2z" opacity=".55" />
      <path d="M2 30h30l18 58z" opacity=".75" />
      <path d="M32 30h36L50 88z" />
      <path d="M68 30h30L50 88z" opacity=".65" />
      <path d="M22 4 32 30 50 4zm28 0 18 26L78 4z" opacity=".9" />
    </svg>
  );
}
