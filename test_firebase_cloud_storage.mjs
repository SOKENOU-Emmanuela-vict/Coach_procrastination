import assert from 'assert';
import fs from 'fs';
import { FirebaseAuthService, translateFirebaseAuthError } from './src/services/FirebaseAuthService.js';
import { FirestoreSyncProvider } from './src/services/FirestoreSyncProvider.js';
import { MemoryProvider } from './src/services/MemoryProvider.js';

let passed = 0;
function check(cond, msg) {
    if (!cond) {
        console.error(`❌ FAIL: ${msg}`);
        process.exit(1);
    }
    passed++;
    console.log(`✅ PASS: ${msg}`);
}

function makeFakeWindow(urlStr = 'https://learning-os.web.app/') {
    const u = new URL(urlStr);
    const lsMap = new Map();
    return {
        location: { protocol: u.protocol, hostname: u.hostname, port: u.port, href: urlStr },
        localStorage: {
            get length() { return lsMap.size; },
            key: (i) => Array.from(lsMap.keys())[i] || null,
            getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
            setItem: (k, v) => lsMap.set(k, String(v)),
            removeItem: (k) => lsMap.delete(k)
        }
    };
}

/** Simulateur en mémoire des endpoints REST Firebase Auth + Cloud Firestore. */
function createMockFirebaseFetch() {
    const usersByEmail = new Map();
    const docsByUid = new Map(); // uid -> Map(docId -> docObj)
    let failWrites = false;

    const getUidStore = (uid) => {
        if (!docsByUid.has(uid)) docsByUid.set(uid, new Map());
        return docsByUid.get(uid);
    };

    const jsonResp = (status, obj) => ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => 'application/json' },
        json: async () => obj,
        text: async () => JSON.stringify(obj)
    });

    const fetchFn = async (url, opts = {}) => {
        const method = String(opts.method || 'GET').toUpperCase();
        const parsedUrl = new URL(url);

        // Firebase Auth endpoints
        if (parsedUrl.hostname === 'identitytoolkit.googleapis.com') {
            const body = JSON.parse(opts.body || '{}');
            if (parsedUrl.pathname.endsWith('accounts:signUp')) {
                if (usersByEmail.has(body.email)) {
                    return jsonResp(400, { error: { message: 'EMAIL_EXISTS' } });
                }
                const uid = `uid_${usersByEmail.size + 1}`;
                const user = { uid, email: body.email, password: body.password, displayName: '' };
                usersByEmail.set(body.email, user);
                return jsonResp(200, {
                    localId: uid,
                    email: user.email,
                    idToken: `tok_${uid}_1`,
                    refreshToken: `ref_${uid}`,
                    expiresIn: '3600'
                });
            }
            if (parsedUrl.pathname.endsWith('accounts:signInWithPassword')) {
                const user = usersByEmail.get(body.email);
                if (!user || user.password !== body.password) {
                    return jsonResp(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
                }
                return jsonResp(200, {
                    localId: user.uid,
                    email: user.email,
                    displayName: user.displayName,
                    idToken: `tok_${user.uid}_2`,
                    refreshToken: `ref_${user.uid}`,
                    expiresIn: '3600'
                });
            }
            if (parsedUrl.pathname.endsWith('accounts:update')) {
                return jsonResp(200, { localId: 'uid_1', displayName: body.displayName || '' });
            }
        }

        if (parsedUrl.hostname === 'securetoken.googleapis.com') {
            const m = String(opts.body || '').match(/refresh_token=([^&]+)/);
            const ref = m ? decodeURIComponent(m[1]) : '';
            const uid = ref.replace(/^ref_/, '');
            return jsonResp(200, {
                user_id: uid,
                id_token: `tok_${uid}_refreshed`,
                refresh_token: ref,
                expires_in: '3600'
            });
        }

        // Firestore REST API
        if (parsedUrl.hostname === 'firestore.googleapis.com') {
            const authHdr = (opts.headers && (opts.headers.Authorization || opts.headers.authorization)) || '';
            const mTok = authHdr.match(/^Bearer\s+tok_(uid_\d+)_/);
            if (!mTok) return jsonResp(401, { error: { message: 'UNAUTHENTICATED' } });
            const tokenUid = mTok[1];

            // Path: /v1/projects/{pid}/databases/(default)/documents/users/{uid}/kv(/{docId})
            const pathMatch = parsedUrl.pathname.match(/\/users\/([^/]+)\/kv(?:\/([^/]+))?$/);
            if (!pathMatch) return jsonResp(404, { error: { message: 'Not found' } });
            const targetUid = decodeURIComponent(pathMatch[1]);
            const docId = pathMatch[2] || null;
            if (targetUid !== tokenUid) return jsonResp(403, { error: { message: 'PERMISSION_DENIED' } });

            const store = getUidStore(targetUid);
            if (method === 'GET' && !docId) {
                const documents = Array.from(store.entries()).map(([id, doc]) => ({
                    name: `projects/test/databases/(default)/documents/users/${targetUid}/kv/${id}`,
                    fields: doc.fields
                }));
                return jsonResp(200, { documents });
            }
            if (method === 'PATCH' && docId) {
                if (failWrites) return jsonResp(503, { error: { message: 'Offline simulated' } });
                const body = JSON.parse(opts.body || '{}');
                store.set(docId, { fields: body.fields });
                return jsonResp(200, { name: docId, fields: body.fields });
            }
            if (method === 'DELETE' && docId) {
                if (failWrites) return jsonResp(503, { error: { message: 'Offline simulated' } });
                store.delete(docId);
                return jsonResp(200, {});
            }
        }
        return jsonResp(404, {});
    };

    return { fetchFn, setFailWrites: (v) => { failWrites = v; }, docsByUid };
}

class MemoryStorageWithKeys extends MemoryProvider {
    async getAllKeys() { return Array.from(this.store.keys()); }
}

async function run() {
    console.log('=== TESTS FIREBASE AUTH & FIRESTORE CLOUD SYNC ===\n');
    const realWindow = global.window;

    try {
        // 1. Fichiers config & règles présents
        check(fs.existsSync('./firestore.rules'), '1. Fichier firestore.rules présent');
        const rules = fs.readFileSync('./firestore.rules', 'utf8');
        check(rules.includes('request.auth != null && request.auth.uid == userId'), '2. Règles Firestore strictes par utilisateur');
        const fbJson = JSON.parse(fs.readFileSync('./firebase.json', 'utf8'));
        const csp = fbJson.hosting.headers[0].headers.find(h => h.key === 'Content-Security-Policy')?.value || '';
        check(csp.includes('identitytoolkit.googleapis.com') && csp.includes('firestore.googleapis.com'), '3. CSP Firebase autorise Auth et Firestore');

        // 2. Auth erreurs traduites en français
        check(/existe déjà/i.test(translateFirebaseAuthError('EMAIL_EXISTS')), '4. Traduction erreur Firebase Auth claire en français');

        // 3. Parcours Utilisateur A sur Appareil 1 : création compte + import EDT -> Firestore
        const mockNet = createMockFirebaseFetch();
        global.window = makeFakeWindow('https://learning-os.web.app/');

        const auth1 = new FirebaseAuthService({ fetchFn: mockNet.fetchFn });
        auth1.setConfig({ projectId: 'learning-os-prod', apiKey: 'FAKE_TEST_API_KEY' });
        const local1 = new MemoryStorageWithKeys();
        const cloud1 = new FirestoreSyncProvider(auth1, local1, { fetchFn: mockNet.fetchFn });
        await cloud1.initPromise;

        // Crée un emploi du temps localement puis crée un compte -> doit uploader dans Firestore
        await cloud1.saveData('events', [
            { id: 'ev_1', title: 'Assurance qualité', type: 'course', date: '2026-12-08', startTime: '08:00', endTime: '13:00', source: 'school_schedule' }
        ]);
        await cloud1.saveData('user_profile', { name: 'Emmanuela', currentSemesterId: 'sem_s3_26' });

        await auth1.signUp('emmanuela@example.com', 'secret123', 'Emmanuela');
        const firstSync = await cloud1.syncAll({ timeoutMs: 0 });
        check(firstSync.synced === true && firstSync.uploaded >= 2, `5. Création compte téléverse les données locales vers Firestore (uploaded=${firstSync.uploaded})`);

        // 4. Simulation panne réseau hors-ligne -> mise en file d'attente -> reconnexion -> flush
        mockNet.setFailWrites(true);
        await cloud1.saveData('acad_grades', [{ id: 'g1', score: 16, max: 20 }]);
        mockNet.setFailWrites(false);
        const flushRes = await cloud1.syncAll({ timeoutMs: 0 });
        check(flushRes.synced === true, '6. Modifications hors-ligne mises en file d\'attente et synchronisées au retour réseau');

        // 5. Rafraîchissement automatique du jeton expiré
        auth1.session.expiresAt = Date.now() - 10000;
        const freshToken = await auth1.getValidIdToken();
        check(freshToken === 'tok_uid_1_refreshed', '7. Renouvellement automatique du token expiré via refreshToken');

        // 6. Nouvel appareil / autre navigateur VIERGE pour Utilisateur A -> restaure tout depuis Firestore
        global.window = makeFakeWindow('https://learning-os.web.app/'); // navigateur totalement vierge !
        const auth2 = new FirebaseAuthService({ fetchFn: mockNet.fetchFn });
        auth2.setConfig({ projectId: 'learning-os-prod', apiKey: 'FAKE_TEST_API_KEY' });
        const local2 = new MemoryStorageWithKeys();
        const cloud2 = new FirestoreSyncProvider(auth2, local2, { fetchFn: mockNet.fetchFn });
        await cloud2.initPromise;

        await auth2.signIn('emmanuela@example.com', 'secret123');
        const resRestore = await cloud2.syncAll({ timeoutMs: 0 });
        const restoredEvents = await cloud2.loadData('events');
        const restoredGrades = await cloud2.loadData('acad_grades');
        check(resRestore.downloaded >= 3 && Array.isArray(restoredEvents) && restoredEvents[0].title === 'Assurance qualité',
            '8. Appareil vierge : emploi du temps restauré automatiquement après connexion');
        check(Array.isArray(restoredGrades) && restoredGrades[0].score === 16,
            '9. Appareil vierge : notes synchronisées hors-ligne bien présentes dans Firestore');

        // 7. Utilisateur B sur un autre compte : isolation totale (ne voit pas les données de A)
        global.window = makeFakeWindow('https://learning-os.web.app/');
        const authB = new FirebaseAuthService({ fetchFn: mockNet.fetchFn });
        authB.setConfig({ projectId: 'learning-os-prod', apiKey: 'FAKE_TEST_API_KEY' });
        const localB = new MemoryStorageWithKeys();
        const cloudB = new FirestoreSyncProvider(authB, localB, { fetchFn: mockNet.fetchFn });
        await cloudB.initPromise;
        await authB.signUp('ami@example.com', 'password456', 'Ami');
        await cloudB.syncAll({ timeoutMs: 0 });
        const eventsB = await cloudB.loadData('events');
        check(eventsB === null, '10. Compte B complètement isolé : aucune fuite des cours de A');

        console.log(`\n🎉 ${passed}/${passed} tests Firebase Auth & Firestore passés !`);
    } finally {
        global.window = realWindow;
    }
}

run().catch(e => {
    console.error('❌ ERREUR FATALE:', e);
    process.exit(1);
});
