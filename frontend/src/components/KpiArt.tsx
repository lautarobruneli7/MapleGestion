/** Ilustraciones propias para el fondo de las tarjetas de indicadores (sin fotos externas). */
export type KpiArtKind = 'docs' | 'check' | 'orders' | 'wallet' | 'truck';

const sheet = (x: number, y: number, r: number, o: number) => (
  <g transform={`translate(${x} ${y}) rotate(${r})`} opacity={o}>
    <rect width="92" height="118" rx="8" fill="#fff" />
    <rect x="12" y="16" width="44" height="7" rx="3.5" fill="var(--tone)" opacity=".7" />
    {[34, 46, 58, 70].map((ly) => <rect key={ly} x="12" y={ly} width={ly === 70 ? 40 : 68} height="5" rx="2.5" fill="#94a3b8" opacity=".55" />)}
    <rect x="12" y="90" width="68" height="16" rx="4" fill="var(--tone)" opacity=".18" />
  </g>
);

export function KpiArt({ kind }: { kind: KpiArtKind }) {
  return (
    <svg className="kpi-art" viewBox="0 0 240 200" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <radialGradient id={`glow-${kind}`} cx="70%" cy="85%" r="70%">
          <stop offset="0" stopColor="#f472b6" stopOpacity=".6" />
          <stop offset=".55" stopColor="var(--tone)" stopOpacity=".55" />
          <stop offset="1" stopColor="transparent" />
        </radialGradient>
      </defs>
      <rect width="240" height="200" fill={`url(#glow-${kind})`} />
      <g className="art-move">
        {kind === 'docs' && <>{sheet(70, 92, -14, .35)}{sheet(104, 84, 8, .55)}{sheet(86, 96, -2, .95)}</>}
        {kind === 'check' && (
          <g transform="translate(160 150)">
            {[78, 58, 38].map((r, i) => <circle key={r} r={r} fill="none" stroke="#fff" strokeOpacity={.12 + i * .1} strokeWidth="10" />)}
            <circle r="26" fill="#fff" opacity=".95" />
            <path d="M-11 1 l8 8 l15 -17" fill="none" stroke="var(--tone)" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        )}
        {kind === 'orders' && (
          <g transform="translate(70 96)">
            {[0, 1, 2].map((i) => (
              <g key={i} transform={`translate(${i * 34} ${-i * 18})`} opacity={.45 + i * .25}>
                <path d="M0 40 L50 20 L100 40 L50 60 Z" fill="#fff" opacity=".9" />
                <path d="M0 40 L50 60 L50 112 L0 92 Z" fill="#fff" opacity=".55" />
                <path d="M100 40 L50 60 L50 112 L100 92 Z" fill="#fff" opacity=".35" />
              </g>
            ))}
          </g>
        )}
        {kind === 'wallet' && (
          <g transform="translate(92 206) scale(.85)">
            {[46, 72, 58, 98, 124].map((h, i) => <rect key={i} x={i * 30} y={-h} width="20" height={h} rx="5" fill="#fff" opacity={.3 + i * .14} />)}
            <path d="M10 -60 L40 -88 L70 -74 L100 -112 L130 -136" fill="none" stroke="#f9a8d4" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="130" cy="-136" r="7" fill="#fff" />
          </g>
        )}
        {kind === 'truck' && (
          <g transform="translate(56 118)">
            <path d="M-60 72 L240 72" stroke="#fff" strokeOpacity=".25" strokeWidth="3" strokeDasharray="14 10" />
            <rect x="0" y="0" width="96" height="58" rx="8" fill="#fff" opacity=".9" />
            <path d="M100 14 h34 l26 24 v20 h-60 Z" fill="#fff" opacity=".7" />
            <rect x="112" y="20" width="22" height="16" rx="3" fill="var(--tone)" opacity=".55" />
            {[26, 132].map((cx) => <g key={cx}><circle cx={cx} cy="62" r="15" fill="#0b0f19" /><circle cx={cx} cy="62" r="6" fill="#fff" opacity=".8" /></g>)}
          </g>
        )}
      </g>
    </svg>
  );
}
