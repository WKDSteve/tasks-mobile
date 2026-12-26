// Ambient types of the build: the Svelte and Vite client types and the two constants the Vite config defines.

/// <reference types="svelte" />
/// <reference types="vite/client" />

/** True in the build `--mode fake` only (vite.config.ts). */
declare const __FAKE__: boolean;
/** True in the build `--mode shell` only: the page inside the Tauri shell. */
declare const __SHELL__: boolean;
declare const __VERSION__: string;
