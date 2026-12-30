export default function FoodIllustration() {
  return <svg className="food-art" viewBox="0 0 360 240" aria-hidden="true">
    <defs>
      <linearGradient id="plate" x2="0" y2="1"><stop stopColor="#fff0ca" /><stop offset="1" stopColor="#d69945" /></linearGradient>
      <linearGradient id="jaggery" x2=".8" y2="1"><stop stopColor="#e8a34c" /><stop offset="1" stopColor="#9c4c23" /></linearGradient>
      <pattern id="grain" width="11" height="9" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1" fill="#ffdc8a" opacity=".55" /><circle cx="8" cy="7" r=".8" fill="#783916" opacity=".4" />
      </pattern>
    </defs>
    <ellipse cx="180" cy="202" rx="143" ry="16" fill="#431e12" opacity=".24" />
    <ellipse cx="180" cy="172" rx="147" ry="39" fill="url(#plate)" />
    <ellipse cx="180" cy="165" rx="137" ry="32" fill="#f8d893" stroke="#bd7c35" strokeWidth="2" />
    <ellipse cx="180" cy="164" rx="118" ry="25" fill="#efc77d" stroke="#d49b50" />
    {[[95,103,1],[170,90,1.04],[130,132,1.05],[211,122,.92]].map(([x,y,s],i) =>
      <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
        <path d="M0 14 L39 1 L71 14 L32 29Z" fill="#f2b85f" stroke="#b76e2b" strokeWidth="1.5" />
        <path d="M0 14 L32 29 L32 54 L0 39Z" fill="url(#jaggery)" stroke="#99501f" strokeWidth="1.5" />
        <path d="M32 29 L71 14 L71 38 L32 54Z" fill="#a95623" stroke="#88431b" strokeWidth="1.5" />
        <path d="M0 14 L39 1 L71 14 L71 38 L32 54 L0 39Z" fill="url(#grain)" />
      </g>)}
    {[[72,162,20],[92,178,-20],[250,171,12],[278,155,-30],[230,189,35]].map(([x,y,r],i) =>
      <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
        <ellipse rx="9" ry="4" fill="#d48b42" stroke="#a6602d" />
        <path d="M-5 0 Q0 -2 5 0" stroke="#f6bc71" fill="none" />
      </g>)}
    <path d="M67 146 Q47 129 53 113 Q73 121 75 141 M74 144 Q71 120 87 110 Q94 130 74 144" fill="#87944a" />
  </svg>
}
