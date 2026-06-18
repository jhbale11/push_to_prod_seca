/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly CLAUDE_API_KEY?: string;
  readonly VITE_CLAUDE_API_KEY?: string;
  readonly VITE_CLAUDE_MODEL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.json" {
  const value: any;
  export default value;
}
