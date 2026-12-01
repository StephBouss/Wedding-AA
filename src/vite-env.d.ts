/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_SITE_URL?: string;
}
/** URL publique du site, injectée par vite.config.ts */
declare const __SITE_URL__: string;

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
