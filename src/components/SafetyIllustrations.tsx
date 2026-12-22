export function AbhayaShieldIllustration({ className = 'w-24 h-24' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <circle cx="60" cy="60" r="52" stroke="url(#illRing)" strokeWidth="1.5" strokeDasharray="4 6" />
      <circle cx="60" cy="60" r="38" fill="rgba(139,92,246,0.08)" stroke="rgba(167,139,250,0.25)" />
      <path
        d="M60 24L33 35.5V56.8C33 74 44.5 87.2 60 92.5C75.5 87.2 87 74 87 56.8V35.5L60 24Z"
        fill="#131C31"
        stroke="url(#illShield)"
        strokeWidth="2.5"
      />
      <path
        d="M60 40C54.6 48.2 49 54.6 49 62C49 68.1 53.9 73 60 73C66.1 73 71 68.1 71 62C71 54.6 65.4 48.2 60 40Z"
        fill="url(#illFlame)"
      />
      <circle cx="60" cy="62.5" r="5" fill="#0B1120" />
      <defs>
        <linearGradient id="illRing" x1="8" y1="8" x2="112" y2="112" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#EF4444" />
        </linearGradient>
        <linearGradient id="illShield" x1="33" y1="24" x2="87" y2="92" gradientUnits="userSpaceOnUse">
          <stop stopColor="#C4B5FD" />
          <stop offset="1" stopColor="#EF4444" />
        </linearGradient>
        <linearGradient id="illFlame" x1="60" y1="40" x2="60" y2="73" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#A78BFA" />
        </linearGradient>
      </defs>
    </svg>
  );
}
