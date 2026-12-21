import type {MetadataRoute} from "next";
import {siteOrigin} from "../lib/site-metadata";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  if (!origin) return {rules: {userAgent: "*", disallow: "/"}};
  return {rules: {userAgent: "*", allow: "/"}, sitemap: origin + "/sitemap.xml"};
}
