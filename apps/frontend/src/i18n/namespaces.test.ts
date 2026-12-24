import { describe, expect, it } from 'bun:test';
import { Glob } from 'bun';

import en from '../../messages/en.json';
import { findUsedNamespaces } from './import-graph';
import { SEGMENT_NAMESPACES, type MessageSegment } from './namespaces';

/** Which segment covers a file of `app/`, by the start of its path. */
const SEGMENTS: [prefix: string, segment: MessageSegment][] = [
    ['page.tsx', 'landing'],
    ['about/', 'company'],
    ['contact/', 'company'],
    ['privacy/', 'legal'],
    ['terms/', 'legal'],
    ['login/', 'auth'],
    ['register/', 'auth'],
    ['auth/', 'auth'],
    ['kds/', 'kds'],
    ['dashboard/', 'dashboard'],
    ['[slug]/', 'venue'],
];

const files = [...new Glob('**/{page,layout,error,not-found,loading,template}.tsx').scanSync(`${import.meta.dir}/../app`)];

describe('translations sent to the browser', () => {
    it.each(files.sort())('%s has every text it uses', (file) => {
        const segment = SEGMENTS.find(([prefix]) => file.startsWith(prefix))?.[1] ?? 'shared';
        const sent: readonly string[] = SEGMENT_NAMESPACES[segment];
        const missing = [...findUsedNamespaces(`app/${file}`)].filter(([name, usedIn]) => {
            // The tour takes full keys from its steps, all of them under `dashboard.tour`.
            const needed = name === '*' && usedIn.endsWith('DashboardTourGuide.tsx') ? 'dashboard' : name;
            return !sent.includes(needed);
        });
        expect(missing).toEqual([]);
    });

    it('lists only namespaces that exist', () => {
        const names = Object.values(SEGMENT_NAMESPACES).flat();
        expect(names.filter((name) => !(name in en))).toEqual([]);
    });
});
