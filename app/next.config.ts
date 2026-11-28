import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // "Alta" se renombro a "Crear tienda": los enlaces viejos redirigen de forma permanente.
  async redirects() {
    return [
      { source: "/tienda/alta", destination: "/tienda/crear", permanent: true },
      { source: "/pagos", destination: "/demo", permanent: false },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
