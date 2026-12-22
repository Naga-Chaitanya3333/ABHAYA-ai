export function AbhayaLogo({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M18 3L5.5 8.2V17.4C5.5 25.1 10.8 31.1 18 33.5C25.2 31.1 30.5 25.1 30.5 17.4V8.2L18 3Z"
        fill="#131C31"
        stroke="url(#abhayaShieldGrad)"
        strokeWidth="2"
      />
      <path
        d="M18 10.2C15.8 13.7 13.4 16.5 13.4 19.6C13.4 22.2 15.5 24.3 18 24.3C20.5 24.3 22.6 22.2 22.6 19.6C22.6 16.5 20.2 13.7 18 10.2Z"
        fill="url(#abhayaCoreGrad)"
      />
      <circle cx="18" cy="19.8" r="2.2" fill="#0B1120" />
      <defs>
        <linearGradient id="abhayaShieldGrad" x1="6" y1="4" x2="30" y2="33" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A78BFA" />
          <stop offset="1" stopColor="#EF4444" />
        </linearGradient>
        <linearGradient id="abhayaCoreGrad" x1="18" y1="10" x2="18" y2="24.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F8FAFC" />
          <stop offset="1" stopColor="#C4B5FD" />
        </linearGradient>
      </defs>
    </svg>
  );
}
