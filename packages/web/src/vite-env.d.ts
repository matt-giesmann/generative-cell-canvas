/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_AGENT?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
