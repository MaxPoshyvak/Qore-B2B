import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
    { ignores: ['dist/**', 'eslint.config.mjs'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        rules: {
            '@typescript-eslint/no-unused-vars': [
                'error',
                { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
            ],
            // AGENTS.md: validation lives in Zod schemas in @my-app/types.
            'no-restricted-imports': [
                'error',
                {
                    paths: ['class-validator', 'class-transformer'].map((name) => ({
                        name,
                        message: 'Use a Zod schema from @my-app/types with createZodDto.',
                    })),
                },
            ],
        },
    },
);
