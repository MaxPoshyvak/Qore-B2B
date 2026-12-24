import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const SRC = resolve(import.meta.dir, '..');
const IMPORT = /(?:from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
const TRANSLATIONS = /(?:useTranslations|getTranslations)\(\s*(?:['"]([^'"]+)['"])?/g;

function resolveImport(from: string, specifier: string): string | null {
    const base = specifier.startsWith('@/')
        ? join(SRC, specifier.slice(2))
        : specifier.startsWith('.')
          ? join(dirname(from), specifier)
          : null;
    if (!base) return null;
    const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')];
    return candidates.find((path) => existsSync(path) && statSync(path).isFile()) ?? null;
}

/** Top-level message namespaces used by a file and everything it imports. '*' means a call without a namespace. */
export function findUsedNamespaces(entry: string): Map<string, string> {
    const used = new Map<string, string>();
    const queue = [join(SRC, entry)];
    const seen = new Set(queue);
    for (const file of queue) {
        const code = readFileSync(file, 'utf8');
        for (const [, namespace] of code.matchAll(TRANSLATIONS)) {
            const name = namespace?.split('.')[0] ?? '*';
            if (!used.has(name)) used.set(name, file.slice(SRC.length + 1));
        }
        for (const [, specifier] of code.matchAll(IMPORT)) {
            const next = resolveImport(file, specifier);
            if (next && !seen.has(next) && /\.tsx?$/.test(next)) {
                seen.add(next);
                queue.push(next);
            }
        }
    }
    return used;
}
