/** A torii gate in silhouette, standing in still water. */
export function Torii({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 300" className={className} aria-hidden>
      <defs>
        <linearGradient id="reflection" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g id="gate" fill="#070b13">
        <path d="M30 52c60 12 280 12 340 0l6 16c-60 18-292 18-352 0z" />
        <path d="M48 74h304v14H48z" />
        <path d="M66 118h268v12H66z" />
        <path d="M192 88h16v30h-16z" />
        <path d="M104 80h20l6 140h-30z" />
        <path d="M276 80h20l4 140h-30z" />
      </g>
      <g fill="url(#reflection)">
        <path d="M100 222h30l-5 62h-20z" />
        <path d="M270 222h30l-5 62h-20z" />
      </g>
      <g stroke="#eee8da" strokeOpacity="0.22">
        <path d="M60 232h90M180 240h120M30 252h70M230 258h110M120 268h60" />
      </g>
    </svg>
  );
}
