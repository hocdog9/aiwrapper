import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Merune",
    short_name: "Merune",
    description: "Three-model consensus assistant with transparent agreement and disagreement",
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
