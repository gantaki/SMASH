// The URL of a file of the repo-level assets/ (served at the site's root: /sfx/x.mp3), with its version when the
// build has one: `/sfx/x.mp3?v=<hash of its bytes>`. The CDN lets a browser keep a versioned file for a year
// (vercel.json), so a returning player asks for nothing that has not changed. Every asset path the client loads goes
// through here (held by tests/assetVersions.test.ts); the versions are made by assetVersions.ts at build time.

declare const __ASSET_VERSIONS__: Readonly<Record<string, string>> | undefined;

/** Served path → version. Empty on the dev server and in tests: there the plain path is asked for. */
const VERSIONS: Readonly<Record<string, string>> = typeof __ASSET_VERSIONS__ === "object" ? __ASSET_VERSIONS__ : {};

/** `path` (`/sfx/x.mp3`) with its version, or as it is when it has none. */
export function asset(path: string): string {
  const v = VERSIONS[path];
  return v ? `${path}?v=${v}` : path;
}
