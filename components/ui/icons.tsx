// Simple line icons. They take the colour of the text around them.
const paths = {
  home: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  auctions: "m14 4 6 6M11 7l6 6M15.5 5.5l-6 6M18.5 8.5l-6 6M11 13l-7 7M13 21h8",
  live: "M3 6h12v12H3zM15 10l6-4v12l-6-4",
  products: "M6 4h12l3 5-9 11L3 9zM3 9h18M9 9l3 11 3-11",
  attendees: "M6 4h6v7H6zM2 21v-4l3-2h8l3 2v4M16 4h3v7h-3M19 15l3 2v4",
  analytics: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  notifications: "M6 17V8l3-4h6l3 4v9M4 17h16M10 21h4",
  settings: "M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4",
  menu: "M4 6h16M4 12h16M4 18h16",
  language: "M3 5h11M8.5 3v2M11 5c-1 4-4 7-8 9M5.5 9c1.5 2.500 3.500 4 6 5M12.5 21l4.250-10L21 21M14 17.500h5.500",
  share: "M18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M18 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6M8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  down: "m6 9 6 6 6-6",
  check: "m5 12 5 5 9-10",
  view: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  edit: "M4 20h4L20 8l-4-4L4 16zM13 7l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  print: "M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z",
  sheet: "M4 3h16v18H4zM4 9h16M4 15h16M10 9v12",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 21 21",
  bulk: "m3 7 2 2 3-4M3 17l2 2 3-4M12 6h9M12 12h9M12 18h9",
  power: "M12 3v9M6.5 6.5a8 8 0 1 0 11 0",
  ban: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M5.6 5.6l12.8 12.8",
  key: "M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8M11 12l9-9M17 6l3 3",
};

export type IconName = keyof typeof paths;

export function PasswordEye({ show, label, toggle }: { show: boolean; label: string; toggle: () => void }) {
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} className="absolute inset-y-0 right-0 px-3 text-muted hover:text-primary-strong">
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d={paths.view} />
        {show && <path d="M4 4l16 16" />}
      </svg>
    </button>
  );
}
export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}
