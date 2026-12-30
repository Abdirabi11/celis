'use client';

/** When even the layout fails: without styles and translations, which may be the cause. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui', padding: '3rem' }}>
        <title>Celis Admin</title>
        <h1>Something went wrong</h1>
        <button
          type="button"
          onClick={() => {
            retry();
          }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
