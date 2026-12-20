import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Arena previews are proxied through https://{port}-{sandboxId}.e2b.app.
  allowedDevOrigins: ["*.e2b.app", "localhost", "127.0.0.1"],
  images: {
    unoptimized: true,
  },
  outputFileTracingIncludes: {
    "/api/projects/runtime-source": ["./src/runtime/*.ts"],
    "/monaco/[...asset]": ["./node_modules/monaco-editor/min/**/*"],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
  },
};

export default nextConfig;
