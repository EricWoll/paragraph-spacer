// Vite replaces `process.env.NODE_ENV` at build time. The Nodara kit reads it for dev-only warnings.
declare const process: { env: { NODE_ENV: string } };
