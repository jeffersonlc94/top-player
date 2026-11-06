const names: Record<string, string> = {
  "◉": "tv",
  "▣": "movie",
  "▤": "series",
  "☆": "star",
  "⌕": "search",
  "⚙": "settings",
  "⌂": "home",
};
export function Icon({ name }: { name: string }) {
  const kind = names[name] || name;
  return (
    <svg
      className="app-icon"
      width="1.4em"
      height="1.4em"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "tv" ? (
        <>
          <rect x="3" y="5" width="18" height="13" rx="2" />
          <path d="M8 22h8M12 18v4M8 1l4 4 4-4" />
        </>
      ) : kind === "movie" ? (
        <>
          <rect x="3" y="8" width="18" height="13" rx="2" />
          <path d="M3 8l-1-4 18-3 1 4-18 3M7 3l3 4M14 2l3 4M9 12l6 3-6 3z" />
        </>
      ) : kind === "series" ? (
        <>
          <rect x="3" y="9" width="18" height="12" rx="2" />
          <path d="M5 5h14M7 1h10M10 12l5 3-5 3z" />
        </>
      ) : kind === "star" ? (
        <path d="M12 2l3.1 6.3 7 .9-5 4.9 1.2 6.9-6.3-3.3L5.7 21 7 14.1 2 9.2l7-.9z" />
      ) : kind === "search" ? (
        <>
          <circle cx="10" cy="10" r="7" />
          <path d="M15 15l7 7" />
        </>
      ) : kind === "settings" ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 1v4M12 19v4M1 12h4M19 12h4M4 4l3 3M17 17l3 3M4 20l3-3M17 7l3-3" />
          <circle cx="12" cy="12" r="8" />
        </>
      ) : kind === "home" ? (
        <>
          <path d="M2 10l10-8 10 8M5 8v13h14V8M10 21v-7h4v7" />
        </>
      ) : (
        <>
          <path d="M7 5h14M7 12h14M7 19h14M2 5h1M2 12h1M2 19h1" />
        </>
      )}
    </svg>
  );
}
