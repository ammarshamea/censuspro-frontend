/**
 * CensusPro — Apply preferences early (before paint) to avoid theme flash
 */
(function () {
    const THEME_KEY = 'censuspro-theme';
    const LOCALE_KEY = 'censuspro-locale';

    const theme = localStorage.getItem(THEME_KEY) || 'light';
    const locale = localStorage.getItem(LOCALE_KEY) || 'ar';
    const dir = locale === 'ar' ? 'rtl' : 'ltr';

    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.setAttribute('lang', locale);
    root.setAttribute('dir', dir);

    window.CensusProPrefs = { THEME_KEY, LOCALE_KEY, theme, locale, dir };
})();
