import { useId } from "react";

export function ThanksArtwork() {
  const gold = useId();
  const coin = useId();

  return (
    <>
      <svg className="thanks-waves" viewBox="0 0 750 50" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 37C200 55 365 31 482 17S645 6 750 15V50H0Z" fill="currentColor" opacity=".28" />
        <path d="M0 29C123 35 302 53 468 24S618 37 750 5V50H0Z" fill="currentColor" opacity=".46" />
        <path d="M0 35C149 46 314 34 473 30S653 46 750 23V51H0Z" fill="var(--card)" />
      </svg>
      <svg className="thanks-art" viewBox="0 0 240 112" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id={gold} x2=".58" y2="1">
            <stop stopColor="#fff8ab" />
            <stop offset=".48" stopColor="#ffdc47" />
            <stop offset="1" stopColor="#ffad13" />
          </linearGradient>
          <g id={coin}>
            <path d="M-13 0v5a13 5 0 0 0 26 0V0" fill="#ffb119" stroke="#e38a0b" />
            <path d="M-9 4v4m4-3.5V9M0 5v4m5-4.5V9m4-5v4" stroke="#e38a0b" strokeWidth="1.2" />
            <ellipse rx="13" ry="5" fill={`url(#${gold})`} stroke="#ed9810" />
            <ellipse rx="9" ry="3" stroke="#fff6a2" strokeWidth="1.5" />
          </g>
        </defs>
        <ellipse cx="122" cy="96" rx="74" ry="7" fill="#348ec6" opacity=".14" />
        <ellipse cx="118" cy="96" rx="38" ry="4" fill="#216eac" opacity=".2" />
        <path d="M59 91q-19 2-19 5t28 5m121-10q17 2 17 5t-30 5" stroke="#58c6e9" strokeWidth="1.6" strokeLinecap="round" />
        <image href="/CubingProMiniIcon.png" x="65" y="-2" width="106" height="106" />
        <g transform="translate(53 65) rotate(-24)">
          <ellipse cx="2" cy="2" rx="11" ry="13" fill="#e3870c" />
          <ellipse rx="11" ry="13" fill={`url(#${gold})`} stroke="#ed9810" />
          <ellipse rx="8.3" ry="10.2" stroke="#fff3a1" strokeWidth="1.6" />
          <path d="m0-7 2 4.4 4.5.6-3.3 3.6.8 5L0 4l-4 2.6.8-5L-6.5-2l4.5-.6Z" fill="#e8910e" />
        </g>
        <use href={`#${coin}`} x="178" y="85" />
        <use href={`#${coin}`} x="181" y="78" />
        <g transform="translate(174 27) rotate(15)">
          <path d="M10 18C6 15 0 11 0 6a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 5-6 9-10 12" fill="#ff7083" />
          <path d="M3 6q0-3 3-3" stroke="#ffcbce" strokeWidth="2" strokeLinecap="round" />
        </g>
        <path d="M37 26q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9m162 30q1 6 6 7-5 1-6 7-1-6-6-7 5-1 6-7" fill="#ffb21c" />
        <path d="M68 15q1 5 5 6-4 1-5 6-1-5-5-6 4-1 5-6m149 21 1.5 4.5L223 42l-4.5 1.5L217 48l-1.5-4.5L211 42l4.5-1.5Z" fill="#3694e7" />
        <circle cx="23" cy="76" r="2.6" fill="#6bd2e7" />
        <circle cx="196" cy="16" r="2.3" fill="#65cbe7" />
        <circle cx="166" cy="56" r="2" fill="#ffb21c" />
      </svg>
    </>
  );
}
