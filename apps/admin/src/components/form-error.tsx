/** Always there, so that screen readers announce the text when it appears. */
export function FormError({ text }: { text: string | null }) {
  return (
    <p role="alert" className="text-sm text-destructive empty:hidden">
      {text}
    </p>
  );
}
