import type { MetadataRoute } from "next";

/** The installed app: the group's name and emblem, whatever area the user works in. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Grupo Imperio",
    short_name: "Grupo Imperio",
    description:
      "Plataforma interna de Comercializadora El Imperio para gestionar transporte, enturnamientos, caja, pagos y personal en un solo lugar.",
    lang: "es-CO",
    start_url: "/",
    display: "standalone",
    background_color: "#113d7c",
    theme_color: "#113d7c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
