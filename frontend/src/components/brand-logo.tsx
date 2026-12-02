export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return <svg className={`dolf-logo ${compact ? 'dolf-logo-symbol' : ''}`} viewBox={compact ? '0 0 100 100' : '0 0 300 100'} role="img" aria-label="Dolf Industries" xmlns="http://www.w3.org/2000/svg">
    <title>Dolf Industries</title>
    {!compact && <g fill="currentColor" fontFamily="Arial, Helvetica, sans-serif" fontStyle="italic"><text x="2" y="57" fontSize="58" fontWeight="800" letterSpacing="-3">DOLF</text><text x="5" y="87" fontSize="24" fontWeight="500" letterSpacing="1.2">INDUSTRIES</text></g>}
    <g transform={compact ? undefined : 'translate(200 0)'} fill="currentColor">
      <path fillRule="evenodd" d="M30 8h30c30 0 44 19 36 47C88 83 69 94 40 94H3l17-58 12-6-16 54h26c23 0 37-11 43-32 6-22-5-34-27-34H35z"/>
      <path fillRule="evenodd" d="M33 25h24c22 0 32 11 26 31-5 18-18 25-39 25H23l14-47h-6zm12 11L34 71h12c14 0 23-6 27-18 3-12-3-17-18-17z"/>
      <circle cx="24" cy="20" r="10"/>
    </g>
  </svg>;
}
