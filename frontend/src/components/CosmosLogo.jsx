// CosmosLogo.jsx
// Reusable SVG logo: ring + twin orbits + core + satellite nodes, matching
// the "Cosmos Prime" mark — recolored into the app's cherry-red theme.
//
// Usage:
//   <CosmosLogo size={64} />
//   <CosmosLogo size={120} animate />   // slow-spinning orbits

export default function CosmosLogo({ size = 64, animate = false, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* outer ring */}
      <circle cx="50" cy="50" r="46" stroke="#DC2626" strokeWidth="3" />

      {/* twin orbits */}
      <g className={animate ? 'animate-spin-slow' : ''} style={{ transformOrigin: '50px 50px' }}>
        <ellipse cx="50" cy="50" rx="38" ry="16" stroke="#EF4444" strokeWidth="2.5" />
        <ellipse
          cx="50" cy="50" rx="38" ry="16"
          stroke="#F87171" strokeWidth="2.5"
          transform="rotate(60 50 50)"
        />
        <ellipse
          cx="50" cy="50" rx="38" ry="16"
          stroke="#FCA5A5" strokeWidth="2"
          transform="rotate(120 50 50)"
        />
      </g>

      {/* core / lodestar (four-point star) */}
      <path
        d="M50 34 L55 50 L50 66 L45 50 Z M34 50 L50 45 L66 50 L50 55 Z"
        fill="#B91C1C"
      />
      <circle cx="50" cy="50" r="4" fill="#FEE2E2" />

      {/* satellite nodes */}
      <circle cx="50" cy="12" r="4.5" fill="#DC2626" />
      <circle cx="18" cy="68" r="4.5" fill="#DC2626" />
      <circle cx="82" cy="68" r="4.5" fill="#DC2626" />
    </svg>
  );
}