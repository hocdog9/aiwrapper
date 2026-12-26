import type { MetadataRoute } from "next";
import { BUSINESS_DETAILS } from "@/lib/legal";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BUSINESS_DETAILS.brand,
    short_name: BUSINESS_DETAILS.brand,
    description: `An AI answer comparison tool created and operated by ${BUSINESS_DETAILS.legalOperator}.`,
    start_url: "/",
    display: "standalone",
    background_color: "#2b001f",
    theme_color: "#2b001f",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
