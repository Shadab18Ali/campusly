// Illustration used in the homepage sample post. Replace with real campus photography when available.
export default function FestArt() {
  const person = (x: number, pose: number) => {
    const arms = [
      [[-34, -34], [34, -30]],
      [[-30, 8], [36, -38]],
      [[-36, -30], [30, 10]],
      [[-26, -40], [26, -40]],
    ][pose];
    return (
      <g key={x} stroke="#171915" strokeWidth="13" strokeLinecap="round" fill="none">
        <circle cx={x} cy="196" r="15" fill="#171915" stroke="none" />
        <path d={`M${x} 216 V272`} />
        <path d={`M${x} 232 l${arms[0][0]} ${arms[0][1]}`} />
        <path d={`M${x} 232 l${arms[1][0]} ${arms[1][1]}`} />
        <path d={`M${x} 272 l${pose % 2 ? -22 : -14} 52`} />
        <path d={`M${x} 272 l${pose % 2 ? 24 : 18} 52`} />
      </g>
    );
  };
  return (
    <svg viewBox="0 0 640 400" role="img" aria-label="Illustration: students rehearsing a dance on a stage under spotlights" className="festart">
      <defs>
        <linearGradient id="fa-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#10267a" /><stop offset="1" stopColor="#2f55d6" /></linearGradient>
        <linearGradient id="fa-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#fa-sky)" />
      <polygon points="150,0 190,0 330,330 40,330" fill="url(#fa-beam)" opacity=".55" />
      <polygon points="470,0 510,0 620,330 330,330" fill="url(#fa-beam)" opacity=".45" />
      <rect x="0" y="0" width="64" height="330" fill="#0b1a55" /><rect x="576" y="0" width="64" height="330" fill="#0b1a55" />
      <rect x="150" y="38" width="340" height="50" fill="#d7f36a" />
      <text x="320" y="72" textAnchor="middle" fontFamily="Arial Black, Arial, sans-serif" fontWeight="900" fontSize="26" fill="#171915" letterSpacing="2">FEST REHEARSAL</text>
      <rect y="320" width="640" height="80" fill="#c98f5b" />
      <rect y="320" width="640" height="6" fill="#171915" opacity=".25" />
      <ellipse cx="220" cy="350" rx="110" ry="14" fill="#d7f36a" opacity=".45" />
      <ellipse cx="430" cy="352" rx="120" ry="14" fill="#d7f36a" opacity=".35" />
      {person(190, 0)}{person(280, 1)}{person(390, 2)}{person(470, 3)}
    </svg>
  );
}
