export default function PulseMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 60 60" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="30" cy="30" r="26" stroke="#2563EB" strokeWidth="2.5" />
      <ellipse cx="30" cy="30" rx="25" ry="10" stroke="#2563EB" strokeWidth="2.5" transform="rotate(-25 30 30)" />
      <ellipse cx="30" cy="30" rx="25" ry="10" stroke="#2563EB" strokeWidth="2.5" transform="rotate(25 30 30)" />
      <path
        d="M30 19 L33.5 26.5 L41 30 L33.5 33.5 L30 41 L26.5 33.5 L19 30 L26.5 26.5 Z"
        fill="#1D4ED8"
      />
      <circle cx="30" cy="30" r="2.5" fill="#FFFFFF" />
      <circle cx="30" cy="4" r="3.5" fill="#1D4ED8" />
      <circle cx="51" cy="42" r="3.5" fill="#1D4ED8" />
      <circle cx="9" cy="42" r="3.5" fill="#1D4ED8" />
    </svg>
  );
}