/** Clearpath mark: two peaks with a trail winding up to the pass. Takes the text color. */
export function LogoMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M1 20.5 L8 7 L12 13 L15.5 8.5 L23 20.5 L15.4 20.5 C10.6 18.8 16.6 16.6 12.3 13.1 L11.7 13.1 C15 16.6 7 18.8 11.6 20.5 Z" />
    </svg>
  );
}
