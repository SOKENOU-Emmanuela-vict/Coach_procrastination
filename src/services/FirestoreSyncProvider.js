import { StorageProvider } from './StorageProvider.js';
import { IndexedDBProvider } from './IndexedDBProvider.js';
import { AppLogger } from '../utils/AppLogger.js';

const PENDING_QUEUE_KEY = 'learning_os_cloud_pending_ops';
const CLOUD_TS_PREFIX = 'cloud_sync_ts_';

function encodeKeyToDocId(key) {
    return encodeURIComponent(String(key || '')).replace(/\./g, '%2E');
}

function parseFirestoreDoc(doc) {
    if (!doc || !doc.fields || !doc.fields.payload) return null;
    const rawJson = doc.fields.payload.stringValue;
    const key = doc.fields.key?.stringValue || decodeURIComponent(String(doc.name || '').split('/').pop() || '');
    const updatedAt = Number(doc.fields.updatedAt?.integerValue || 0) || 0;
    if (typeof rawJson !== 'string' || !key) return null;
    try {
        return { key, value: JSON.parse(rawJson), updatedAt };
    } catch (_) {
        return null;
    }
}

/**
 * StorageProvider hybride :
 *  - Cache local rapide hors-ligne (IndexedDBProvider)
 *  - Synchronisation temps réel & multi-appareils vers Cloud Firestore (users/{uid}/kv/{key})
 *    dès qu'un compte Firebase est connecté.
 */
export class FirestoreSyncProvider extends StorageProvider {
    constructor(authService, localProvider = null, options = {}) {
        super();
        this.authService = authService;
        this.local = localProvider || new IndexedDBProvider();
        this.fetchFn = options.fetchFn || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
        this.lastSyncAt = null;
        this.lastSyncError = null;
        this.initPromise = this._init();
    }

    _ls() {
        try {
            return (typeof window !== 'undefined' && window.localStorage) ? window.localStorage : null;
        } catch (_) {
            return null;
        }
    }

    _getCloudTs(key) {
        const ls = this._ls();
        if (!ls) return 0;
        return Number(ls.getItem(CLOUD_TS_PREFIX + key) || 0) || 0;
    }

    _setCloudTs(key, ts) {
        const ls = this._ls();
        if (!ls) return;
        try {
            ls.setItem(CLOUD_TS_PREFIX + key, String(ts || Date.now()));
        } catch (_) {}
    }

    _loadPendingOps() {
        const ls = this._ls();
        if (!ls) return {};
        try {
            const raw = ls.getItem(PENDING_QUEUE_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch (_) {
            return {};
        }
    }

    _savePendingOps(ops) {
        const ls = this._ls();
        if (!ls) return;
        try {
            if (ops && Object.keys(ops).length > 0) {
                ls.setItem(PENDING_QUEUE_KEY, JSON.stringify(ops));
            } else {
                ls.removeItem(PENDING_QUEUE_KEY);
            }
        } catch (_) {}
    }

    _queuePending(key, op, value = null, updatedAt = Date.now()) {
        const ops = this._loadPendingOps();
        ops[key] = { op, value, updatedAt };
        this._savePendingOps(ops);
    }

    _canSyncCloud() {
        if (!this.authService || !this.authService.isConfigured() || !this.authService.isSignedIn()) return false;
        if (!this.fetchFn) return false;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
        return true;
    }

    async _init() {
        await this.local.initPromise;
        if (this.authService && typeof this.authService.syncConfigFromLocalServer === 'function') {
            await this.authService.syncConfigFromLocalServer();
        }
        if (this._canSyncCloud()) {
            await this.syncAll({ timeoutMs: 3500 });
        }
    }

    _collectionUrl() {
        const cfg = this.authService.getConfig();
        const user = this.authService.getUser();
        return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/(default)/documents/users/${encodeURIComponent(user.uid)}/kv`;
    }

    async _authorizedFetch(url, options = {}) {
        let token = await this.authService.getValidIdToken();
        if (!token) throw new Error('Jeton Firebase indisponible.');
        const doReq = (tok) => this.fetchFn(url, {
            ...options,
            headers: {
                ...(options.headers || {}),
                Authorization: `Bearer ${tok}`
            }
        });
        let res = await doReq(token);
        if (res.status === 401) {
            token = await this.authService.refreshSession();
            if (token) res = await doReq(token);
        }
        return res;
    }

    async _writeRemoteKey(key, value, updatedAt) {
        const docUrl = `${this._collectionUrl()}/${encodeKeyToDocId(key)}`;
        const body = JSON.stringify({
            fields: {
                key: { stringValue: String(key) },
                payload: { stringValue: JSON.stringify(value === undefined ? null : value) },
                updatedAt: { integerValue: String(Math.round(updatedAt || Date.now())) }
            }
        });
        const res = await this._authorizedFetch(docUrl, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body
        });
        if (!res.ok) {
            const errTxt = await res.text().catch(() => '');
            throw new Error(`Firestore PATCH ${key} (${res.status}): ${errTxt.slice(0, 140)}`);
        }
        this._setCloudTs(key, updatedAt);
    }

    async _deleteRemoteKey(key) {
        const docUrl = `${this._collectionUrl()}/${encodeKeyToDocId(key)}`;
        const res = await this._authorizedFetch(docUrl, { method: 'DELETE' });
        if (!res.ok && res.status !== 404) {
            throw new Error(`Firestore DELETE ${key} (${res.status})`);
        }
        const ls = this._ls();
        if (ls) {
            try { ls.removeItem(CLOUD_TS_PREFIX + key); } catch (_) {}
        }
    }

    async _listAllRemoteDocs() {
        const docs = new Map();
        let pageToken = '';
        do {
            const url = `${this._collectionUrl()}?pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
            const res = await this._authorizedFetch(url, { method: 'GET' });
            if (res.status === 404) break;
            if (!res.ok) {
                throw new Error(`Firestore LIST (${res.status})`);
            }
            const data = await res.json().catch(() => ({}));
            for (const rawDoc of (data.documents || [])) {
                const parsed = parseFirestoreDoc(rawDoc);
                if (parsed) docs.set(parsed.key, parsed);
            }
            pageToken = data.nextPageToken || '';
        } while (pageToken);
        return docs;
    }

    _shouldHydrateCloudOverLocal(key, remoteEntry, localVal, localTs) {
        if (!remoteEntry || remoteEntry.value === null || remoteEntry.value === undefined) return false;
        const rv = remoteEntry.value;
        if (localVal === null || localVal === undefined) return true;
        if (Array.isArray(localVal) && localVal.length === 0 && Array.isArray(rv) && rv.length > 0) return true;

        if (key === 'events' && Array.isArray(rv) && Array.isArray(localVal)) {
            const rvHasCourses = rv.some(e => e && (e.source === 'school_schedule' || e.type === 'course'));
            const lvHasCourses = localVal.some(e => e && (e.source === 'school_schedule' || e.type === 'course'));
            if (rvHasCourses && !lvHasCourses) return true;
            if (lvHasCourses && !rvHasCourses) return false;
        }

        if ((key === 'acad_years' || key === 'acad_subjects' || key === 'timetable_imports') && Array.isArray(rv) && Array.isArray(localVal)) {
            if (rv.length > 0 && localVal.length === 0) return true;
            if (localVal.length > 0 && rv.length === 0) return false;
        }

        return Number(remoteEntry.updatedAt || 0) > localTs;
    }

    /**
     * Synchronisation bidirectionnelle sûre :
     * 1. Vide les écritures locales en attente (mode hors-ligne)
     * 2. Récupère les documents Firestore de l'utilisateur
     * 3. Hydrate localement les données cloud plus récentes / plus complètes, et pousse les clés locales absentes du cloud.
     */
    async syncAll({ timeoutMs = 8000 } = {}) {
        if (!this._canSyncCloud()) {
            return { synced: false, uploaded: 0, downloaded: 0 };
        }
        try {
            const pending = this._loadPendingOps();
            const remainingPending = { ...pending };
            for (const [k, item] of Object.entries(pending)) {
                try {
                    if (item.op === 'delete') await this._deleteRemoteKey(k);
                    else await this._writeRemoteKey(k, item.value, item.updatedAt);
                    delete remainingPending[k];
                } catch (err) {
                    AppLogger.warn(`Cloud pending flush différé pour ${k}: ${err.message}`);
                }
            }
            this._savePendingOps(remainingPending);

            const work = async () => {
                const remoteDocs = await this._listAllRemoteDocs();
                const localKeys = await this.local.getAllKeys();
                const allKeys = new Set([...localKeys, ...remoteDocs.keys()]);
                let downloaded = 0;
                let uploaded = 0;

                for (const key of allKeys) {
                    if (!key) continue;
                    const remoteEntry = remoteDocs.get(key) || null;
                    const localVal = await this.local.loadData(key);
                    const localTs = this._getCloudTs(key);

                    if (this._shouldHydrateCloudOverLocal(key, remoteEntry, localVal, localTs)) {
                        await this.local.saveData(key, remoteEntry.value);
                        this._setCloudTs(key, remoteEntry.updatedAt);
                        downloaded++;
                    } else if (localVal !== null && localVal !== undefined) {
                        const remoteMissing = !remoteEntry;
                        const remoteEmptyArr = remoteEntry && Array.isArray(remoteEntry.value) && remoteEntry.value.length === 0 && Array.isArray(localVal) && localVal.length > 0;
                        const localRicherCourses = key === 'events' && Array.isArray(localVal) && localVal.some(e => e && (e.source === 'school_schedule' || e.type === 'course'))
                            && !(remoteEntry && Array.isArray(remoteEntry.value) && remoteEntry.value.some(e => e && (e.source === 'school_schedule' || e.type === 'course')));
                        const effectiveTs = localTs || Date.now();
                        if (remoteMissing || remoteEmptyArr || localRicherCourses || effectiveTs > Number(remoteEntry.updatedAt || 0)) {
                            await this._writeRemoteKey(key, localVal, effectiveTs);
                            uploaded++;
                        }
                    }
                }
                this.lastSyncAt = Date.now();
                this.lastSyncError = null;
                return { synced: true, uploaded, downloaded };
            };

            if (timeoutMs > 0) {
                return await Promise.race([
                    work(),
                    new Promise((resolve) => setTimeout(() => resolve({ synced: false, timeout: true, uploaded: 0, downloaded: 0 }), timeoutMs))
                ]);
            }
            return await work();
        } catch (e) {
            this.lastSyncError = e.message;
            AppLogger.warn('Synchro Cloud Firestore différée: ' + e.message);
            return { synced: false, error: e.message, uploaded: 0, downloaded: 0 };
        }
    }

    async loadData(key) {
        await this.initPromise;
        return await this.local.loadData(key);
    }

    async saveData(key, data) {
        await this.initPromise;
        const ts = Date.now();
        await this.local.saveData(key, data);
        if (this._canSyncCloud()) {
            try {
                await this._writeRemoteKey(key, data, ts);
            } catch (e) {
                this.lastSyncError = e.message;
                this._queuePending(key, 'set', data, ts);
            }
        } else if (this.authService && this.authService.isSignedIn()) {
            this._queuePending(key, 'set', data, ts);
        }
    }

    async getAllKeys() {
        await this.initPromise;
        return await this.local.getAllKeys();
    }

    async clearData(key) {
        await this.initPromise;
        await this.local.clearData(key);
        if (this._canSyncCloud()) {
            try {
                await this._deleteRemoteKey(key);
            } catch (e) {
                this.lastSyncError = e.message;
                this._queuePending(key, 'delete', null, Date.now());
            }
        } else if (this.authService && this.authService.isSignedIn()) {
            this._queuePending(key, 'delete', null, Date.now());
        }
    }
}
