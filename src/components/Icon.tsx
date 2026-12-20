// The app's one icon set: 24px grid, round 1.75 strokes, inherits text color.
const PATHS = {
  today: <><circle cx="12" cy="12" r="4" /><path d="M12 3v1.5M12 19.5V21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M3 12h1.5M19.5 12H21M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" /></>,
  week: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  recipes: <><path d="M12 6.5C10.5 5 8 4.5 4 4.5v14c4 0 6.5 .5 8 2 1.500-1.500 4-2 8-2v-14c-4 0-6.5 .5-8 2zM12 6.500v14" /></>,
  grocery: <><path d="M3 4h2.200l2.300 11h10.500l2-8H6" /><circle cx="9" cy="19.500" r="1.200" /><circle cx="17" cy="19.500" r="1.200" /></>,
  vote: <path d="M12 20s-7.500-4.600-7.500-10.200A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 7.500 2.600C19.500 15.400 12 20 12 20z" />,
  left: <path d="M14.500 5.500 8 12l6.500 6.500" />,
  right: <path d="M9.500 5.500 16 12l-6.500 6.500" />,
  down: <path d="M5.500 9.500 12 16l6.500-6.500" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  check: <path d="M5 12.500 10 17.500 19 7" />,
  swap: <path d="M4 8.500h14M14.500 5 18 8.500 14.500 12M20 15.500H6M9.500 12 6 15.500 9.500 19" />,
  sparkle: <path d="M12 3.500c.8 5 2.500 7 8 8.500-5.500 1.500-7.200 3.500-8 8.500-.8-5-2.500-7-8-8.500 5.500-1.500 7.200-3.500 8-8.500z" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.300-4L4 9M4 4.500V9h4.500M4 13a8 8 0 0 0 14.300 4l1.700-2M20 19.500V15h-4.500" />,
  more: <><circle cx="5.500" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18.500" cy="12" r="1" /></>,
  moon: <path d="M20 13.500A8 8 0 1 1 10.500 4a6.500 6.500 0 0 0 9.500 9.500z" />,
  signout: <path d="M9.500 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3.500M15.500 16.500 20 12l-4.500-4.500M20 12H9.500" />,
  search: <><circle cx="11" cy="11" r="6.500" /><path d="m16 16 4.500 4.500" /></>,
  chat: <path d="M4 6.500A2.500 2.500 0 0 1 6.500 4h11A2.500 2.500 0 0 1 20 6.500v7a2.500 2.500 0 0 1-2.500 2.500H11l-4.500 4v-4A2.500 2.500 0 0 1 4 13.500z" />,
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {PATHS[name]}
    </svg>
  );
}
