import { describe, expect, it } from 'bun:test';
import {
    DEFAULT_THEME_CONFIG,
    isCssColor,
    sanitizeThemePalette,
    THEME_PRESETS,
    themeConfigSchema,
} from '@my-app/types';

const ATTACK = 'red;}</style><script>alert(1)</script>';

describe('theme colors', () => {
    it('accepts every built-in theme', () => {
        for (const preset of Object.values(THEME_PRESETS)) {
            expect(themeConfigSchema.safeParse(preset).success).toBe(true);
        }
    });

    it.each(['#fff', '#2563EB', '#2563EB80', 'rgba(0, 0, 0, 0.08)', 'rgb(0 0 0 / 50%)', 'hsl(210, 50%, 40%)'])(
        'accepts %s',
        (color) => expect(isCssColor(color)).toBe(true),
    );

    it.each([ATTACK, '#fff;}', 'url(https://evil.test)', 'rgb(0,0,0);x:y', 'var(--x)', '#fff\n}', '', null])(
        'rejects %p',
        (color) => expect(isCssColor(color)).toBe(false),
    );

    it('rejects a theme that carries markup', () => {
        const theme = { ...DEFAULT_THEME_CONFIG, light: { ...DEFAULT_THEME_CONFIG.light, bg: ATTACK } };
        expect(themeConfigSchema.safeParse(theme).success).toBe(false);
    });

    it('replaces unsafe colors of an already saved theme', () => {
        const fallback = DEFAULT_THEME_CONFIG.light;
        const palette = sanitizeThemePalette({ ...fallback, primary: '#123456', bg: ATTACK }, fallback);

        expect(palette.primary).toBe('#123456');
        expect(palette.bg).toBe(fallback.bg);
    });
});
