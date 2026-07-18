/**
 * CensusPro — Frontend configuration
 * API_BASE_URL resolution order:
 * 1) window.__CP_CONFIG__.apiBase (set before loading this file)
 * 2) <meta name="cp-api-base" content="https://api.example.com/api/v1">
 * 3) localhost default for local development
 *
 * Production example:
 * <script>window.__CP_CONFIG__ = { apiBase: 'https://api.example.com/api/v1' };</script>
 */
const runtimeApiBase = window.__CP_CONFIG__?.apiBase;
const metaApiBase = document
    .querySelector('meta[name="cp-api-base"], meta[name="api-base"], meta[name="env-api-base"]')
    ?.getAttribute('content');
const API_BASE_URL = (runtimeApiBase || metaApiBase || 'http://127.0.0.1:8000/api/v1').replace(/\/+$/, '');
const FAMILY_TREE_URL = (window.__CP_CONFIG__?.familyTreeUrl || 'http://127.0.0.1:5050').replace(/\/+$/, '');

/** Local image assets — always from frontend/images/ */
const IMAGES_BASE = (() => {
    const path = window.location.pathname.replace(/\\/g, '/');
    return /\/pages\//.test(path) ? '../images' : 'images';
})();

const CP_IMAGES = {
    favicon: `${IMAGES_BASE}/favicon.ico`,
    logo: `${IMAGES_BASE}/logo.png`,
    logoIcon: `${IMAGES_BASE}/logo-icon.png`,
    defaultAvatar: `${IMAGES_BASE}/default-avatar.png`,
    authHero: `${IMAGES_BASE}/auth-hero.png`,
    publicHero: `${IMAGES_BASE}/public-hero.png`,
    error404: `${IMAGES_BASE}/error-404.png`,
    ogImage: `${IMAGES_BASE}/og-image.png`,
    reportLogo: `${IMAGES_BASE}/report-logo.png`,
};

const STORAGE_KEYS = {
    token: 'censuspro_token',
    user: 'censuspro_user',
    permissions: 'censuspro_permissions',
    originalToken: 'censuspro_original_token',
    originalUser: 'censuspro_original_user',
    originalPermissions: 'censuspro_original_permissions',
};
