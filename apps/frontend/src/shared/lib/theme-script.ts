export const THEME_STORAGE_KEY = 'qore-theme';

/**
 * Runs before the first paint, so server-rendered pages open in the right theme without a flash.
 * Must pick the theme the same way as `useTheme`.
 */
export const THEME_SCRIPT = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var d=s==='dark'||(s!=='light'&&!matchMedia('(prefers-color-scheme: light)').matches);document.documentElement.classList.toggle('dark',d)}catch(e){document.documentElement.classList.add('dark')}})()`;
