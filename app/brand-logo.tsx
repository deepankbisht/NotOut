import {brandName} from "../lib/brand";

export function BrandLogo() {
  return <>
    <svg className="brand-icon" viewBox="0 0 40 40" width="30" height="30" aria-hidden="true">
      <g transform="rotate(33 20 20)">
        <circle cx="20" cy="20" r="18.5" fill="currentColor" />
        <path d="M18 1.6Q8 20 18 38.4M22 1.6Q12 20 22 38.4" stroke="var(--bg)"
          strokeWidth="1.6" fill="none" strokeDasharray="2.5 1.7" />
      </g>
    </svg>
    <span>{brandName}</span>
  </>;
}
