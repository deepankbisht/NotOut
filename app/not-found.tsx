import Link from "next/link";
import {BrandLogo} from "./brand-logo";

export const metadata = {title: "Page not found"};

export default function NotFound() {
  return <main className="shell content-page">
    <section className="panel completed">
      <span className="eyebrow"><BrandLogo /> · 404</span>
      <h1>Page not found</h1>
      <p>Check the link or find a season, squad or scorecard in the archive.</p>
      <Link className="primary" href="/squads">Browse IPL archive</Link>
      <Link className="quiet" href="/">Return home</Link>
    </section>
  </main>;
}
