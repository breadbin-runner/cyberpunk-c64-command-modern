// Each instance gets local gradients so hover color stays on the active button.
function UtilityMetal({face}) {
  return (
    <defs>
      <linearGradient id={face} x1="25%" y1="0%" x2="75%" y2="100%">
        <stop stopColor="var(--text)"/>
        <stop offset=".32" stopColor="currentColor"/>
        <stop offset=".54" stopColor="color-mix(in srgb, currentColor 68%, var(--panel-dark))"/>
        <stop offset=".8" stopColor="currentColor"/>
        <stop offset="1" stopColor="color-mix(in srgb, currentColor 78%, var(--panel-dark))"/>
      </linearGradient>
      <linearGradient id={face+'-rim'} href={'#'+face} gradientTransform="rotate(180 .5 .5)"/>
    </defs>
  );
}

function IconInfo({size = 20}) {
  const face = React.useId().replace(/:/g, '') + '-info';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <UtilityMetal face={face}/>
      <circle cx="12" cy="12" r="10.1" fill="none" stroke={`url(#${face}) currentColor`} strokeWidth="2.45"/>
      <circle cx="12" cy="12" r="8.68" fill="none" stroke={`url(#${face}-rim) currentColor`} strokeWidth=".58"/>
      <circle cx="12" cy="6.95" r="1.63" fill="currentColor"/>
      <path fill="currentColor" d="M9.3 10H13.4V16.35H15.1V18.1H8.9V16.35H10.85V11.8H9.3Z"/>
    </svg>
  );
}

// Keep the bore transparent so the surface shows through on hover and in every theme.
function IconSettings({size = 20}) {
  const face = React.useId().replace(/:/g, '') + '-gear';
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <UtilityMetal face={face}/>
      <path fill={`url(#${face}) currentColor`} fillRule="evenodd" d="M10.68 .6
        L13.32 0.6 Q13.7 0.6 13.78 1.02 L14.16 3.78 Q14.22 4.16 14.6 4.3 A8.13 8.13 0 0 1 15.61 4.72 Q15.97 4.89 16.29 4.66 L18.51 2.98 Q18.86 2.74 19.13 3.01
        L20.99 4.87 Q21.26 5.14 21.02 5.49 L19.34 7.71 Q19.11 8.03 19.28 8.39 A8.13 8.13 0 0 1 19.7 9.4 Q19.84 9.78 20.22 9.84 L22.98 10.22 Q23.4 10.3 23.4 10.68
        L23.4 13.32 Q23.4 13.7 22.98 13.78 L20.22 14.16 Q19.84 14.22 19.7 14.6 A8.13 8.13 0 0 1 19.28 15.61 Q19.11 15.97 19.34 16.29 L21.02 18.51 Q21.26 18.86 20.99 19.13
        L19.13 20.99 Q18.86 21.26 18.51 21.02 L16.29 19.34 Q15.97 19.11 15.61 19.28 A8.13 8.13 0 0 1 14.6 19.7 Q14.22 19.84 14.16 20.22 L13.78 22.98 Q13.7 23.4 13.32 23.4
        L10.68 23.4 Q10.3 23.4 10.22 22.98 L9.84 20.22 Q9.78 19.84 9.4 19.7 A8.13 8.13 0 0 1 8.39 19.28 Q8.03 19.11 7.71 19.34 L5.49 21.02 Q5.14 21.26 4.87 20.99
        L3.01 19.13 Q2.74 18.86 2.98 18.51 L4.66 16.29 Q4.89 15.97 4.72 15.61 A8.13 8.13 0 0 1 4.3 14.6 Q4.16 14.22 3.78 14.16 L1.02 13.78 Q0.6 13.7 0.6 13.32
        L0.6 10.68 Q0.6 10.3 1.02 10.22 L3.78 9.84 Q4.16 9.78 4.3 9.4 A8.13 8.13 0 0 1 4.72 8.39 Q4.89 8.03 4.66 7.71 L2.98 5.49 Q2.74 5.14 3.01 4.87
        L4.87 3.01 Q5.14 2.74 5.49 2.98 L7.71 4.66 Q8.03 4.89 8.39 4.72 A8.13 8.13 0 0 1 9.4 4.3 Q9.78 4.16 9.84 3.78 L10.22 1.02 Q10.3 0.6 10.68 0.6 Z
        M8.25 12a3.75 3.75 0 1 0 7.5 0a3.75 3.75 0 1 0-7.5 0Z"/>
      <circle cx="12" cy="12" r="5.6" fill="none" stroke="var(--panel-dark)" strokeOpacity=".64" strokeWidth="1.1"/>
      <circle cx="12" cy="12" r="4.45" fill="none" stroke={`url(#${face}-rim) currentColor`} strokeWidth="1.4"/>
    </svg>
  );
}
