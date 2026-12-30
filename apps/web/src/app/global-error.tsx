'use client';

/** When even the layout fails: without styles and translations, which may be the cause. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="so">
      <body style={{ fontFamily: 'system-ui', padding: '3rem' }}>
        <title>Celis</title>
        <h1>Wax baa khaldamay</h1>
        <p>Something went wrong · حدث خطأ ما</p>
        <button
          type="button"
          onClick={() => {
            retry();
          }}
        >
          Mar kale isku day · Try again · حاول مرة أخرى
        </button>
      </body>
    </html>
  );
}
