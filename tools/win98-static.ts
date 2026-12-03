import { cpSync, createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

/** A folder from this project mounted inside the desktop's URL space, next to the upstream packages. */
export interface Overlay {
  /** Path inside the desktop, for example `packages/centaury-sentinel`. */
  mount: string;
  /** Folder in this project, for example `apps/centaury-sentinel`. */
  source: string;
  /** Paths inside the folder that are neither served nor copied (matched against the path relative to the folder). */
  exclude?: RegExp;
}

const inside = (root: string, file: string) => file === root || file.startsWith(root + sep);

/**
 * Serves the vendored Sera Workserver 2002 desktop at `/desktop/` in dev and preview, and copies it to `dist/desktop/` on build.
 * The desktop is loaded in an iframe, so its relative URLs and import map keep working without any bundling.
 * `overlays` mount this project's own application code inside the desktop (same URL layout as upstream packages),
 * so our code never has to live in `vendor/`.
 */
export function win98Static(options: { source: string; mount?: string; overlays?: Overlay[] }): Plugin {
  const mount = options.mount ?? 'desktop';
  const root = resolve(options.source);
  const prefix = `/${mount}/`;
  const overlays = (options.overlays ?? []).map((o) => ({ route: o.mount.replace(/^\/+|\/+$/g, ''), root: resolve(o.source), exclude: o.exclude }));

  /** Resolve a desktop-relative path to a file on disk, overlays first. Returns null when it escapes its root. */
  const locate = (rel: string): string | null => {
    for (const overlay of overlays) {
      if (rel === overlay.route || rel.startsWith(overlay.route + '/')) {
        const inner = rel.slice(overlay.route.length).replace(/^\/+/, '');
        if (overlay.exclude?.test(inner)) return null;
        const file = normalize(join(overlay.root, inner));
        return inside(overlay.root, file) ? file : null;
      }
    }
    const file = normalize(join(root, rel));
    return inside(root, file) ? file : null;
  };

  const middleware = (req: { url?: string }, res: any, next: () => void) => {
    const url = (req.url ?? '').split('?')[0] ?? '';
    if (!url.startsWith(prefix)) return next();
    let rel: string;
    try {
      rel = decodeURIComponent(url.slice(prefix.length)) || 'index.html';
    } catch {
      res.statusCode = 400;
      return res.end();
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = locate(rel);
    if (file === null) {
      res.statusCode = 403;
      return res.end();
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader('content-type', MIME[extname(file)] ?? 'application/octet-stream');
    res.setHeader('cache-control', 'no-cache');
    createReadStream(file).pipe(res);
  };

  let outDir = 'dist';
  let isBuild = false;
  return {
    name: 'win98-static',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      isBuild = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
    closeBundle() {
      // Vite also calls closeBundle when a dev server (or Vitest, whose outDir is a placeholder folder) shuts
      // down. Only a real build should write the desktop copy.
      if (!isBuild) return;
      cpSync(root, join(outDir, mount), {
        recursive: true,
        filter: (src) => !/[\\/](tests|scripts|\.github|node_modules)([\\/]|$)/.test(src),
      });
      for (const overlay of overlays) {
        // An optional overlay (the author's website) may not be in a fresh checkout.
        if (!existsSync(overlay.root)) continue;
        cpSync(overlay.root, join(outDir, mount, overlay.route), {
          recursive: true,
          filter: (src) => {
            if (/[\\/]node_modules([\\/]|$)/.test(src)) return false;
            const inner = src.slice(overlay.root.length).replace(/^[\\/]+/, '').replaceAll('\\', '/');
            return !(inner && overlay.exclude?.test(inner));
          },
        });
      }
    },
  };
}
