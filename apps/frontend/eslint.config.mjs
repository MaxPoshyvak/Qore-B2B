import { readdirSync } from 'node:fs';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const features = readdirSync(new URL('./src/features', import.meta.url), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

// AGENTS.md: a feature never imports from another feature.
const featureBoundaries = features.map((feature) => ({
    files: [`src/features/${feature}/**/*.{ts,tsx}`],
    rules: {
        'no-restricted-imports': [
            'error',
            {
                patterns: [
                    {
                        group: ['@/features/*', `!@/features/${feature}`],
                        message: 'Features must not import from each other. Move shared code to src/shared.',
                    },
                    { group: ['@/app/*'], message: 'Features must not import from the app layer.' },
                ],
            },
        ],
    },
}));

const config = [
    { ignores: ['.next/**', 'next-env.d.ts', '*.config.{js,mjs}'] },
    ...nextVitals,
    ...nextTypescript,
    ...featureBoundaries,
    {
        files: ['src/shared/**/*.{ts,tsx}'],
        rules: {
            'no-restricted-imports': [
                'error',
                { patterns: [{ group: ['@/features/*', '@/app/*'], message: 'src/shared must not import from upper layers.' }] },
            ],
        },
    },
];

export default config;
