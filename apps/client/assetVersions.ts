// Cache-busting for the files of the repo-level assets/ (Vite's publicDir, served at the site's root: /sfx/x.mp3).
// Their names carry no hash, so without a version every visit would have to ask the CDN about every one of them again
// (`max-age=0`): several hundred requests a visit. At build time each file gets a version, a hash of its bytes; the client
// asks for `/sfx/x.mp3?v=<hash>` (`asset()` in src/asset.ts), and vercel.json lets a browser keep a versioned file for a
// year without asking. A file that changes gets a new version, so a new deploy is never read from an old cache.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Plugin } from "vite";

/** The folders of assets/ the client loads from; every file under them gets a version. */
export const VERSIONED_DIRS = ["art", "characters", "fonts", "music", "props", "sfx", "vfx", "voice"] as const;

/** Characters of the hash kept as a version: enough that two versions of one file never meet. */
const VERSION_LENGTH = 10;

/** Served path (`/sfx/x.mp3`) → its version: the first characters of the SHA-256 of its bytes. */
export function assetVersions(root: string): Record<string, string> {
  const versions: Record<string, string> = {};
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (!entry.name.endsWith(".md")) {
        const served = `/${relative(root, path).split(sep).join("/")}`;
        versions[served] = createHash("sha256").update(readFileSync(path)).digest("hex").slice(0, VERSION_LENGTH);
      }
    }
  };
  for (const dir of VERSIONED_DIRS) walk(join(root, dir));
  return versions;
}

/** An asset path written in a stylesheet or in the page: in quotes or parentheses, without a query yet. */
const LITERAL_PATH = new RegExp(`(["'(])(/(?:${VERSIONED_DIRS.join("|")})/[^"'()?#\\s]+)(?=["')])`, "g");

/** Adds its version to every asset path written in `text` (a stylesheet, the page). A path with no file is left as it is. */
export function versionLiterals(text: string, versions: Readonly<Record<string, string>>): string {
  return text.replace(LITERAL_PATH, (whole, open: string, path: string) => {
    const v = versions[path];
    return v ? `${open}${path}?v=${v}` : whole;
  });
}

/**
 * At build time: hands the versions to the client (`__ASSET_VERSIONS__`, read by src/asset.ts) and versions the paths
 * written in the stylesheets and the page. The dev server has none: there `asset()` returns the plain path.
 *
 * Two plugins, because the two are written at different moments. A stylesheet is versioned as its source is read,
 * before Vite names the emitted file by a hash of its content: that file is kept for a year (vercel.json), so a new
 * font must give it a new name too. The page is not hashed, and its inline styles are only put in as it is written
 * out, so it is versioned last.
 */
export function assetVersionsPlugin(root: string): Plugin[] {
  let versions: Record<string, string> = {};
  return [
    {
      name: "smash-asset-versions",
      enforce: "pre",
      config(_, { command }) {
        if (command !== "build") return;
        versions = assetVersions(root);
        return { define: { __ASSET_VERSIONS__: JSON.stringify(versions) } };
      },
      transform(code, id) {
        if (/\.css(\?|$)/.test(id)) return { code: versionLiterals(code, versions), map: null };
      },
    },
    {
      name: "smash-asset-versions-page",
      enforce: "post",
      generateBundle(_, bundle) {
        for (const out of Object.values(bundle)) {
          if (out.type === "asset" && out.fileName.endsWith(".html") && typeof out.source === "string") {
            out.source = versionLiterals(out.source, versions);
          }
        }
      },
    },
  ];
}
