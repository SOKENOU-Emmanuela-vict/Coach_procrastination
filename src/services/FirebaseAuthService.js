const CONFIG_STORAGE_KEY = 'learning_os_firebase_config';
const SESSION_STORAGE_KEY = 'learning_os_firebase_session';

const AUTH_ERRORS_FR = {
    EMAIL_EXISTS: "Un compte existe déjà avec cette adresse e-mail.",
    OPERATION_NOT_ALLOWED: "La connexion par e-mail/mot de passe n'est pas encore activée dans Firebase Authentication.",
    TOO_MANY_ATTEMPTS_TRY_LATER: "Trop de tentatives. Réessaie dans quelques minutes.",
    EMAIL_NOT_FOUND: "Aucun compte trouvé pour cette adresse e-mail.",
    INVALID_PASSWORD: "Mot de passe incorrect.",
    INVALID_LOGIN_CREDENTIALS: "E-mail ou mot de passe incorrect.",
    USER_DISABLED: "Ce compte a été désactivé.",
    INVALID_EMAIL: "Adresse e-mail invalide.",
    WEAK_PASSWORD: "Le mot de passe doit contenir au moins 6 caractères."
};

export function translateFirebaseAuthError(rawCode = '') {
    const clean = String(rawCode || '').split(':')[0].trim();
    if (AUTH_ERRORS_FR[clean]) return AUTH_ERRORS_FR[clean];
    for (const [k, msg] of Object.entries(AUTH_ERRORS_FR)) {
        if (String(rawCode || '').includes(k)) return msg;
    }
    return rawCode || "Erreur d'authentification Firebase.";
}

/**
 * Client léger Firebase Authentication (API REST officielle Identity Toolkit / Secure Token).
 * Fonctionne sans bundler sur serveur local, Firebase Hosting et Capacitor Android.
 */
export class FirebaseAuthService {
    constructor(options = {}) {
        this.fetchFn = options.fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
        this.config = options.config || this._loadStoredConfig();
        this.session = options.session || this._loadStoredSession();
        this._refreshPromise = null;
    }

    _storage() {
        try {
            return (typeof window !== 'undefined' && window.localStorage) ? window.localStorage : null;
        } catch (_) {
            return null;
        }
    }

    _loadStoredConfig() {
        const ls = this._storage();
        if (!ls) return null;
        try {
            const raw = ls.getItem(CONFIG_STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.apiKey && parsed.projectId) {
                return { apiKey: String(parsed.apiKey).trim(), projectId: String(parsed.projectId).trim() };
            }
        } catch (_) {}
        return null;
    }

    _loadStoredSession() {
        const ls = this._storage();
        if (!ls) return null;
        try {
            const raw = ls.getItem(SESSION_STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && parsed.uid && (parsed.idToken || parsed.refreshToken)) {
                return parsed;
            }
        } catch (_) {}
        return null;
    }

    _saveSession(session) {
        this.session = session;
        const ls = this._storage();
        if (!ls) return;
        try {
            if (session) ls.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
            else ls.removeItem(SESSION_STORAGE_KEY);
        } catch (_) {}
    }

    setConfig(config) {
        if (config && config.apiKey && config.projectId) {
            this.config = {
                apiKey: String(config.apiKey).trim(),
                projectId: String(config.projectId).trim()
            };
        } else {
            this.config = null;
        }
        const ls = this._storage();
        if (ls) {
            try {
                if (this.config) ls.setItem(CONFIG_STORAGE_KEY, JSON.stringify(this.config));
                else ls.removeItem(CONFIG_STORAGE_KEY);
            } catch (_) {}
        }
        return this.config;
    }

    getConfig() {
        return this.config;
    }

    isConfigured() {
        return Boolean(this.config && this.config.apiKey && this.config.projectId);
    }

    getUser() {
        if (!this.session || !this.session.uid) return null;
        return {
            uid: this.session.uid,
            email: this.session.email || '',
            displayName: this.session.displayName || ''
        };
    }

    isSignedIn() {
        return Boolean(this.session && this.session.uid && (this.session.idToken || this.session.refreshToken));
    }

    /**
     * Charge la config Firebase locale depuis /api/config/firebase si présente sur serveur local (sans toucher HTTPS/Capacitor).
     */
    async syncConfigFromLocalServer() {
        if (this.isConfigured()) return true;
        try {
            if (typeof window === 'undefined' || !this.fetchFn) return false;
            if (window.Capacitor) return false;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
            if (!window.location) return false;
            const proto = String(window.location.protocol || '').toLowerCase();
            const host = String(window.location.hostname || '').toLowerCase();
            if (proto !== 'http:' || (host !== '127.0.0.1' && host !== 'localhost')) return false;

            const res = await this.fetchFn('/api/config/firebase', { cache: 'no-store' });
            if (!res || !res.ok) return false;
            const ct = res.headers && typeof res.headers.get === 'function'
                ? String(res.headers.get('content-type') || '').toLowerCase()
                : 'application/json';
            if (ct && !ct.includes('application/json')) return false;

            const data = await res.json();
            if (data && data.apiKey && data.projectId) {
                this.setConfig({ apiKey: data.apiKey, projectId: data.projectId });
                return true;
            }
        } catch (_) {}
        return false;
    }

    async _authPost(endpoint, payload) {
        if (!this.isConfigured()) {
            throw new Error("Configuration Firebase manquante (Project ID et API Key requis).");
        }
        if (!this.fetchFn) {
            throw new Error("API réseau indisponible.");
        }
        const url = `https://identitytoolkit.googleapis.com/v1/${endpoint}?key=${encodeURIComponent(this.config.apiKey)}`;
        const res = await this.fetchFn(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            const rawErr = data?.error?.message || `HTTP ${res.status}`;
            const err = new Error(translateFirebaseAuthError(rawErr));
            err.code = rawErr;
            throw err;
        }
        return data;
    }

    _buildSessionFromAuth(data, fallbackEmail = '') {
        const expiresInSec = Math.max(60, parseInt(data.expiresIn || '3600', 10) || 3600);
        return {
            uid: data.localId || data.user_id,
            email: data.email || fallbackEmail || this.session?.email || '',
            displayName: data.displayName || this.session?.displayName || '',
            idToken: data.idToken || data.id_token,
            refreshToken: data.refreshToken || data.refresh_token || this.session?.refreshToken || '',
            expiresAt: Date.now() + expiresInSec * 1000
        };
    }

    async signUp(email, password, displayName = '') {
        const cleanEmail = String(email || '').trim();
        if (!cleanEmail || !password) throw new Error("E-mail et mot de passe requis.");
        const data = await this._authPost('accounts:signUp', {
            email: cleanEmail,
            password: String(password),
            returnSecureToken: true
        });
        const sess = this._buildSessionFromAuth(data, cleanEmail);
        if (displayName && String(displayName).trim()) {
            sess.displayName = String(displayName).trim();
            try {
                await this._authPost('accounts:update', {
                    idToken: sess.idToken,
                    displayName: sess.displayName,
                    returnSecureToken: false
                });
            } catch (_) {}
        }
        this._saveSession(sess);
        return this.getUser();
    }

    async signIn(email, password) {
        const cleanEmail = String(email || '').trim();
        if (!cleanEmail || !password) throw new Error("E-mail et mot de passe requis.");
        const data = await this._authPost('accounts:signInWithPassword', {
            email: cleanEmail,
            password: String(password),
            returnSecureToken: true
        });
        const sess = this._buildSessionFromAuth(data, cleanEmail);
        this._saveSession(sess);
        return this.getUser();
    }

    async sendPasswordReset(email) {
        const cleanEmail = String(email || '').trim();
        if (!cleanEmail) throw new Error("Adresse e-mail requise.");
        await this._authPost('accounts:sendOobCode', {
            requestType: 'PASSWORD_RESET',
            email: cleanEmail
        });
        return true;
    }

    async refreshSession() {
        if (this._refreshPromise) return this._refreshPromise;
        this._refreshPromise = (async () => {
            if (!this.isConfigured() || !this.session?.refreshToken || !this.fetchFn) {
                return null;
            }
            const url = `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(this.config.apiKey)}`;
            const body = new URLSearchParams({
                grant_type: 'refresh_token',
                refresh_token: this.session.refreshToken
            }).toString();
            const res = await this.fetchFn(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.id_token) {
                throw new Error(translateFirebaseAuthError(data?.error?.message || 'Session expirée'));
            }
            const sess = this._buildSessionFromAuth(data, this.session?.email);
            this._saveSession(sess);
            return sess.idToken;
        })();
        try {
            return await this._refreshPromise;
        } finally {
            this._refreshPromise = null;
        }
    }

    async getValidIdToken() {
        if (!this.session) return null;
        const marginMs = 120 * 1000;
        if (this.session.idToken && this.session.expiresAt && Date.now() < (this.session.expiresAt - marginMs)) {
            return this.session.idToken;
        }
        return await this.refreshSession();
    }

    signOut() {
        this._saveSession(null);
    }
}
