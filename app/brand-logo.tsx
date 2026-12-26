import {brandName} from "../lib/brand";

export function BrandLogo() {
  return <span className="brand-name">{brandName}<svg className="crease-mark" viewBox="0 0 22 26" width="18" height="24" aria-hidden="true"><path d="M4 5v19M11 5v19M18 5v19M2 2h8M12 2h8" stroke="currentColor" strokeWidth="3" /></svg></span>;
}
