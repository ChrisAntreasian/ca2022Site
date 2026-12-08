// Single source of truth for the running app's version: package.json, read at build time.
// SvelteKit bundles this module wherever it is imported, so a deployed build carries the
// version its own package.json declared - no env var, no generated file to keep in sync.
// The CI "Version bump PR" job in .github/workflows/ci.yml is what moves this number.
import pkg from "../../package.json";

export const APP_VERSION: string = pkg.version;
