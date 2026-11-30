export interface Bindings {
  DB: D1Database;
  ASSETS?: Fetcher;
  GOOGLE_CLIENT_ID: string;
  ADMIN_EMAIL: string;
  SESSION_SECRET: string;
  enableLoginBypass?: string;
}
