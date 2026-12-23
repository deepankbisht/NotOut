"use client";

import Link from "next/link";
import {RefreshCw} from "lucide-react";
import {brandName} from "../lib/brand";

export default function ErrorPage({retry}: {retry: () => void}) {
  return <main className="shell content-page">
    <section className="panel completed" role="alert">
      <h1>Page unavailable</h1>
      <p>{brandName} couldn’t load this page. Try again or return home to choose a draft.</p>
      <button className="primary" onClick={retry}><RefreshCw size={16} /> Try again</button>
      <Link className="quiet" href="/">Return home</Link>
    </section>
  </main>;
}
