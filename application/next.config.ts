import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Le décodeur HEIC charge son propre WebAssembly : il reste hors du paquet construit.
  serverExternalPackages: ["heic-decode", "libheif-js"],
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          // Le lien personnel est un secret : il ne part jamais vers un autre site.
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default config;
