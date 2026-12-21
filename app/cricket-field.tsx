const fielders = [
  [154, 158], [165, 59], [81, 108], [188, 167], [214, 125], [242, 59],
  [115, 146], [76, 46], [89, 173], [181, 21], [121, 87],
];

// The lineup supplies its own ordered, interactive slots over the same ground.
export function CricketField({lineup = false}: {lineup?: boolean}) {
  return <svg className="cricket-field" viewBox="0 0 308 210" preserveAspectRatio={lineup ? "none" : "xMidYMid meet"}
    role={lineup ? undefined : "img"} aria-hidden={lineup || undefined}
    aria-label={lineup ? undefined : "Cricket field with eleven fielders"}
    fill="none" stroke="currentColor" strokeWidth="1.1">
    <ellipse cx="154" cy="105" rx="142" ry="100" strokeWidth=".7" opacity=".5" />
    <ellipse cx="154" cy="105" rx="136" ry="94" fill="currentColor" fillOpacity=".045" />
    <path d="M92 85a62 58 0 0 1 124 0v40a62 58 0 0 1-124 0Z" strokeDasharray="3 4" opacity=".62" />
    <path d="M140 69h28v72h-28z" fill="currentColor" fillOpacity=".07" strokeWidth=".8" />
    <path d="M134 78h40m-40 54h40m-26-59h12m-12 64h12M142 73v5m24-5v5m-24 54v5m24-5v5" />
    {!lineup && <>
      <g opacity=".38" strokeWidth=".75">
        <path d="M154 0v57m0 96v57M10 105h105m78 0h105" strokeDasharray="2 3" />
        <path d="M154 132 51 72m103 60 41-90m-41 90 100-78M154 132l87 38" />
      </g>
      <path d="m154 132 119-31" stroke="var(--ball)" strokeWidth="1.6" />
      <circle cx="273" cy="101" r="4" fill="var(--ball)" stroke="var(--ball)" />
      <g className="fielders" fill="currentColor" stroke="var(--field)" strokeWidth="1.8">
        {fielders.map(([x, y]) => <circle key={x} cx={x} cy={y} r="5.6" />)}
      </g>
    </>}
  </svg>;
}
