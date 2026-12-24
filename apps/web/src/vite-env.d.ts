/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" when Google OAuth is configured on the API Worker. */
  readonly VITE_GOOGLE_AUTH?: string;
}
