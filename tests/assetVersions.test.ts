// Every file of assets/ the client loads is asked for with its version (apps/client/assetVersions.ts, src/asset.ts), so
// that vercel.json can let browsers keep it for a year: a path that skipped `asset()` would be asked about on every visit.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { VERSIONED_DIRS, assetVersions, assetVersionsPlugin, versionLiterals } from "../apps/client/assetVersions.ts";

const ROOT = join(import.meta.dirname, "..");
const CLIENT = join(ROOT, "apps/client/src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(e.name) && !e.name.endsWith(".test.ts") ? [path] : [];
  });
}

const versions = assetVersions(join(ROOT, "assets"));
const LITERAL = new RegExp(`(["'\`])/(?:${VERSIONED_DIRS.join("|")})/`, "g");

describe("asset versions", () => {
  it("every file of the served folders has one, and only they do", () => {
    expect(versions["/sfx/blade_hit.mp3"]).toMatch(/^[0-9a-f]{10}$/);
    expect(Object.keys(versions).length).toBeGreaterThan(500);
    for (const path of Object.keys(versions)) {
      expect(VERSIONED_DIRS.some((d) => path.startsWith(`/${d}/`)), path).toBe(true);
      expect(path.endsWith(".md"), path).toBe(false);
    }
  });

  it("a path written in a stylesheet or the page gets its version; an unknown one and a versioned one are left", () => {
    const v = { "/art/ui/a.webp": "abc", "/fonts/f.woff2": "def" };
    expect(versionLiterals(`url("/art/ui/a.webp") url(/fonts/f.woff2) href="/art/ui/a.webp"`, v)).toBe(
      `url("/art/ui/a.webp?v=abc") url(/fonts/f.woff2?v=def) href="/art/ui/a.webp?v=abc"`,
    );
    expect(versionLiterals(`url("/art/ui/missing.webp") url("/art/ui/a.webp?v=old") "/other/a.webp"`, v)).toBe(
      `url("/art/ui/missing.webp") url("/art/ui/a.webp?v=old") "/other/a.webp"`,
    );
  });

  it("a stylesheet is versioned as its source is read, before Vite names the file by its content", () => {
    // Done after the naming, a new font would leave the stylesheet's name, and a browser its year-old copy, as they were.
    const [sheets] = assetVersionsPlugin(join(ROOT, "assets"));
    expect(sheets!.enforce).toBe("pre");
    (sheets!.config as (c: object, e: { command: string }) => unknown)({}, { command: "build" });
    const transform = sheets!.transform as (code: string, id: string) => { code: string } | undefined;
    const font = "/fonts/title-cyrillic.woff2";
    expect(transform(`src: url("${font}")`, "/src/styles.css")?.code).toBe(`src: url("${font}?v=${versions[font]}")`);
    expect(transform(`"${font}"`, "/src/main.ts")).toBeUndefined();
  });

  it("every asset path in the client's code goes through asset()", () => {
    const bare: string[] = [];
    for (const file of sourceFiles(CLIENT)) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
          for (const m of line.matchAll(LITERAL)) {
            if (!line.slice(0, m.index).endsWith("asset(")) bare.push(`${relative(ROOT, file)}:${i + 1}`);
          }
        });
    }
    expect(bare, "wrap these in asset() (apps/client/src/asset.ts)").toEqual([]);
  });

  it("every asset path in the page and the stylesheets names a file, so the build versions it", () => {
    for (const file of ["apps/client/index.html", "apps/client/src/styles.css"]) {
      const text = readFileSync(join(ROOT, file), "utf8");
      const paths = [...text.matchAll(new RegExp(`["'(](/(?:${VERSIONED_DIRS.join("|")})/[^"'()?#\\s]+)`, "g"))].map((m) => m[1]!);
      expect(paths.length, file).toBeGreaterThan(0);
      for (const path of paths) expect(versions[path], `${file}: ${path}`).toBeDefined();
      expect(versionLiterals(text, versions)).not.toMatch(new RegExp(`["'(]/(?:${VERSIONED_DIRS.join("|")})/[^"'()?#\\s]+["')]`));
    }
  });

  it("vercel.json lets browsers keep a versioned file of every served folder, and only a versioned one", () => {
    const config = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8")) as {
      headers: { source: string; has?: { type: string; key: string }[]; headers: { key: string; value: string }[] }[];
    };
    const rule = config.headers.find((h) => VERSIONED_DIRS.every((d) => h.source.includes(d)));
    expect(rule, "a header rule naming every folder of VERSIONED_DIRS").toBeDefined();
    expect(rule!.has).toEqual([{ type: "query", key: "v" }]);
    expect(rule!.headers).toContainEqual({ key: "Cache-Control", value: "public, max-age=31536000, immutable" });
  });
});
