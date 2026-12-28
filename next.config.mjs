/** Images stay local, so opening a ticket or a README never calls out to another server. */
const policy = "img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";

/** @type {import('next').NextConfig} */
const config = {
  headers: async () => [{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: policy }, { key: "X-Content-Type-Options", value: "nosniff" }] }],
};

export default config;
