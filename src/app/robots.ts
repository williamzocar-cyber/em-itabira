import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

export const dynamic = "force-static";

// Account and tool pages are also marked noindex in their own metadata.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/*/login",
        "/*/profile",
        "/*/moderation",
        "/*/admin",
        "/*/add",
        "/*/auth/",
      ],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
