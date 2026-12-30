/** The mark and the name. Latin letters in every language. */
export function Logo() {
  return (
    <span dir="ltr" className="inline-flex items-center gap-2 text-xl font-bold text-primary">
      <svg aria-hidden viewBox="0 0 32 32" className="size-8">
        <rect width="32" height="32" rx="9" fill="currentColor" />
        <path
          d="M22 11.5a8 8 0 1 0 0 9"
          fill="none"
          stroke="white"
          strokeWidth="4"
          strokeLinecap="round"
        />
      </svg>
      Celis
    </span>
  );
}
