import { StorageProvider } from './StorageProvider.js';
import { AppLogger } from '../utils/AppLogger.js';

export class IndexedDBProvider extends StorageProvider {
    constructor(dbName = 'CoachProcrastinationDB', version = 1) {
        super();
        this.dbName = dbName;
        this.version = version;
        this.db = null;
        this._syncQueue = Promise.resolve();
        this._serverAvailable = false;
        this.initPromise = this._init();
    }

    _canSyncLocalServer() {
        try {
            if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
            if (window.Capacitor) return false;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
            if (!window.location) return false;
            const proto = String(window.location.protocol || '').toLowerCase();
            const host = String(window.location.hostname || '').toLowerCase();
            return proto === 'http:' && (host === '127.0.0.1' || host === 'localhost');
        } catch (_) {
            return false;
        }
    }

    _getSyncTs(key) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                return Number(window.localStorage.getItem('idb_sync_ts_' + key) || 0) || 0;
            }
        } catch (_) { }
        return 0;
    }

    _setSyncTs(key, ts) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem('idb_sync_ts_' + key, String(ts || Date.now()));
            }
        } catch (_) { }
    }

    async _init() {
        await this.initDB();
        if (this._canSyncLocalServer()) {
            await this._syncWithLocalServer();
        }
        return this.db;
    }

    initDB() {
        if (typeof indexedDB === 'undefined') {
            AppLogger.warn("IndexedDB non disponible dans cet environnement, utilisation du stockage local.");
            return Promise.resolve(null);
        }
        return new Promise((resolve) => {
            try {
                const request = indexedDB.open(this.dbName, this.version);
                request.onerror = (e) => {
                    AppLogger.error("IndexedDB error: " + (e.target?.errorCode || e.target?.error));
                    resolve(null);
                };
                request.onsuccess = (e) => {
                    this.db = e.target.result;
                    resolve(this.db);
                };
                request.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains('keyvaluepairs')) {
                        db.createObjectStore('keyvaluepairs');
                    }
                };
            } catch (err) {
                AppLogger.error("IndexedDB exception: " + err.message);
                resolve(null);
            }
        });
    }

    async _readLocalOnly(key) {
        if (this.db) {
            try {
                const idbResult = await new Promise((resolve, reject) => {
                    const transaction = this.db.transaction(['keyvaluepairs'], 'readonly');
                    const store = transaction.objectStore('keyvaluepairs');
                    const request = store.get(key);
                    request.onsuccess = () => resolve(request.result !== undefined ? request.result : null);
                    request.onerror = () => reject(request.error);
                });
                if (idbResult !== null && idbResult !== undefined) {
                    return idbResult;
                }
            } catch (e) {
                AppLogger.warn(`IndexedDB get error for ${key}: ` + e.message);
            }
        }
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                const raw = window.localStorage.getItem('idb_backup_' + key) || window.localStorage.getItem(key);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (this.db) {
                        try {
                            const tx = this.db.transaction(['keyvaluepairs'], 'readwrite');
                            tx.objectStore('keyvaluepairs').put(parsed, key);
                        } catch (_) { }
                    }
                    return parsed;
                }
            }
        } catch (_) { }
        return null;
    }

    async _writeLocalOnly(key, data, ts = null) {
        if (this.db) {
            try {
                await new Promise((resolve, reject) => {
                    const transaction = this.db.transaction(['keyvaluepairs'], 'readwrite');
                    const store = transaction.objectStore('keyvaluepairs');
                    const request = store.put(data, key);
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error);
                });
            } catch (e) {
                AppLogger.error(`IndexedDB put error for ${key}: ` + e.message);
            }
        }
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.setItem('idb_backup_' + key, JSON.stringify(data));
            }
        } catch (_) { }
        if (ts !== null) this._setSyncTs(key, ts);
    }

    async _getLocalKeysOnly() {
        const keysSet = new Set();
        if (this.db) {
            try {
                const keys = await new Promise((resolve, reject) => {
                    const transaction = this.db.transaction(['keyvaluepairs'], 'readonly');
                    const store = transaction.objectStore('keyvaluepairs');
                    const request = store.getAllKeys();
                    request.onsuccess = () => resolve(request.result || []);
                    request.onerror = () => reject(request.error);
                });
                keys.forEach(k => keysSet.add(k));
            } catch (_) { }
        }
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                for (let i = 0; i < window.localStorage.length; i++) {
                    const k = window.localStorage.key(i);
                    if (k && k.startsWith('idb_backup_')) {
                        keysSet.add(k.replace('idb_backup_', ''));
                    }
                }
            }
        } catch (_) { }
        return Array.from(keysSet);
    }

    _shouldHydrateFromServer(key, serverEntry, localVal, localTs) {
        if (!serverEntry || serverEntry.value === null || serverEntry.value === undefined) return false;
        const sv = serverEntry.value;

        if (localVal === null || localVal === undefined) return true;
        if (Array.isArray(localVal) && localVal.length === 0 && Array.isArray(sv) && sv.length > 0) return true;

        if (key === 'events' && Array.isArray(sv) && Array.isArray(localVal)) {
            const svHasCourses = sv.some(e => e && (e.source === 'school_schedule' || e.type === 'course'));
            const lvHasCourses = localVal.some(e => e && (e.source === 'school_schedule' || e.type === 'course'));
            if (svHasCourses && !lvHasCourses) return true;
            if (lvHasCourses && !svHasCourses) return false;
        }

        if ((key === 'acad_years' || key === 'acad_subjects' || key === 'timetable_imports') && Array.isArray(sv) && Array.isArray(localVal)) {
            if (sv.length > 0 && localVal.length === 0) return true;
            if (localVal.length > 0 && sv.length === 0) return false;
        }

        if (key === 'user_profile' && sv && typeof sv === 'object' && localVal && typeof localVal === 'object') {
            const svReal = sv.name && sv.name !== 'Étudiant';
            const lvReal = localVal.name && localVal.name !== 'Étudiant';
            if (svReal && !lvReal) return true;
            if (lvReal && !svReal) return false;
        }

        const serverTs = Number(serverEntry.updatedAt) || 0;
        if (key === 'chat_history' && Array.isArray(sv) && Array.isArray(localVal)) {
            if (sv.length > 0 && localVal.length === 0) return true;
            if (localVal.length > 0 && localTs === 0) {
                const maxTime = (arr) => Math.max(0, ...arr.map(m => Date.parse(m?.createdAt || 0) || 0));
                if (maxTime(localVal) >= maxTime(sv) && localVal.length >= sv.length) return false;
            }
        }

        if (localTs === 0 && !Array.isArray(localVal) && typeof localVal === 'object' && localVal !== null) {
            if (Object.keys(localVal).length > 0 && typeof sv === 'object' && Object.keys(sv).length === 0) {
                return false;
            }
        }

        if (serverTs > localTs) {
            if (key === 'events' && Array.isArray(sv) && sv.length === 0 && localVal.length > 0 && localTs === 0) {
                return false;
            }
            return true;
        }
        return false;
    }

    async _syncWithLocalServer() {
        try {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
            const res = await fetch('/api/local-state', {
                method: 'GET',
                cache: 'no-store',
                signal: ctrl ? ctrl.signal : undefined
            });
            if (timer) clearTimeout(timer);
            if (!res || !res.ok) return;
            const ct = res.headers && typeof res.headers.get === 'function'
                ? String(res.headers.get('content-type') || '').toLowerCase()
                : 'application/json';
            if (ct && !ct.includes('application/json')) return;

            const payload = await res.json();
            if (!payload || typeof payload !== 'object' || !('items' in payload)) return;
            this._serverAvailable = true;
            const serverItems = (payload.items && typeof payload.items === 'object') ? payload.items : {};

            const localKeys = await this._getLocalKeysOnly();
            const allKeys = new Set([...localKeys, ...Object.keys(serverItems)]);
            const toUpload = {};

            for (const key of allKeys) {
                if (!key) continue;
                const serverEntry = serverItems[key] || null;
                const localVal = await this._readLocalOnly(key);
                const localTs = this._getSyncTs(key);

                if (this._shouldHydrateFromServer(key, serverEntry, localVal, localTs)) {
                    if (key === 'chat_history' && Array.isArray(localVal) && localVal.length > 0 && Array.isArray(serverEntry.value)) {
                        const byId = new Map();
                        [...localVal, ...serverEntry.value].forEach(m => { if (m && m.id) byId.set(m.id, m); });
                        const merged = Array.from(byId.values()).sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
                        await this._writeLocalOnly(key, merged, Date.now());
                        toUpload[key] = { value: merged, updatedAt: Date.now() };
                    } else {
                        await this._writeLocalOnly(key, serverEntry.value, Number(serverEntry.updatedAt) || Date.now());
                    }
                } else if (localVal !== null && localVal !== undefined) {
                    const effectiveTs = localTs || Date.now();
                    const serverTs = serverEntry ? (Number(serverEntry.updatedAt) || 0) : 0;
                    const serverMissing = !serverEntry || serverEntry.value === null || serverEntry.value === undefined;
                    const serverEmptyArr = serverEntry && Array.isArray(serverEntry.value) && serverEntry.value.length === 0 && Array.isArray(localVal) && localVal.length > 0;
                    const localRicherCourses = key === 'events' && Array.isArray(localVal) && localVal.some(e => e && (e.source === 'school_schedule' || e.type === 'course'))
                        && !(serverEntry && Array.isArray(serverEntry.value) && serverEntry.value.some(e => e && (e.source === 'school_schedule' || e.type === 'course')));

                    if (serverMissing || serverEmptyArr || localRicherCourses || effectiveTs > serverTs) {
                        toUpload[key] = { value: localVal, updatedAt: effectiveTs };
                        if (!localTs) this._setSyncTs(key, effectiveTs);
                    }
                }
            }

            if (Object.keys(toUpload).length > 0) {
                await this._enqueueServerOp({ op: 'merge', items: toUpload });
            }
        } catch (e) {
            AppLogger.warn('Synchro locale au démarrage ignorée: ' + e.message);
        }
    }

    _enqueueServerOp(bodyObj) {
        if (!this._canSyncLocalServer() || !this._serverAvailable) return Promise.resolve();
        const run = async () => {
            try {
                await fetch('/api/local-state', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(bodyObj)
                });
            } catch (e) {
                AppLogger.warn('Synchro disque locale échouée: ' + e.message);
            }
        };
        this._syncQueue = this._syncQueue.then(run, run);
        return this._syncQueue;
    }

    async loadData(key) {
        await this.initPromise;
        return await this._readLocalOnly(key);
    }

    async saveData(key, data) {
        await this.initPromise;
        const ts = Date.now();
        await this._writeLocalOnly(key, data, ts);
        await this._enqueueServerOp({ op: 'set', key, value: data, updatedAt: ts });
    }

    async getAllKeys() {
        await this.initPromise;
        return await this._getLocalKeysOnly();
    }

    async clearData(key) {
        await this.initPromise;
        if (this.db) {
            try {
                await new Promise((resolve, reject) => {
                    const transaction = this.db.transaction(['keyvaluepairs'], 'readwrite');
                    const store = transaction.objectStore('keyvaluepairs');
                    const request = store.delete(key);
                    request.onsuccess = () => resolve();
                    request.onerror = () => reject(request.error);
                });
            } catch (_) { }
        }
        try {
            if (typeof window !== 'undefined' && window.localStorage) {
                window.localStorage.removeItem('idb_backup_' + key);
                window.localStorage.removeItem(key);
                window.localStorage.removeItem('idb_sync_ts_' + key);
            }
        } catch (_) { }
        await this._enqueueServerOp({ op: 'delete', key });
    }
}
