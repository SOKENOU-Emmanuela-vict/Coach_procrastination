import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { IndexedDBProvider } from './src/services/IndexedDBProvider.js';

let passed = 0;
function check(cond, msg) {
    if (!cond) {
        console.error(`❌ FAIL: ${msg}`);
        process.exit(1);
    }
    passed++;
    console.log(`✅ PASS: ${msg}`);
}

function makeFakeWindow(urlStr, initialLs = {}, extra = {}) {
    const u = new URL(urlStr);
    const lsMap = new Map(Object.entries(initialLs));
    return {
        location: { protocol: u.protocol, hostname: u.hostname, port: u.port, href: urlStr },
        localStorage: {
            get length() { return lsMap.size; },
            key: (i) => Array.from(lsMap.keys())[i] || null,
            getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
            setItem: (k, v) => lsMap.set(k, String(v)),
            removeItem: (k) => lsMap.delete(k)
        },
        ...extra
    };
}

async function startTempServer(statePath) {
    const proc = spawn('node', ['server.js'], {
        cwd: process.cwd(),
        env: { ...process.env, PORT: '0', LEARNING_OS_STATE_FILE: statePath },
        stdio: ['pipe', 'pipe', 'pipe']
    });
    const port = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Server timeout')), 5000);
        proc.stdout.on('data', d => {
            const m = d.toString().match(/http:\/\/127\.0\.0\.1:(\d+)\//);
            if (m) {
                clearTimeout(timer);
                resolve(parseInt(m[1], 10));
            }
        });
        proc.stderr.on('data', d => console.error('server stderr:', d.toString()));
        proc.on('error', reject);
    });
    return { proc, port, baseUrl: `http://127.0.0.1:${port}` };
}

async function run() {
    console.log('=== TESTS PERSISTANCE DISQUE LOCALE (/api/local-state) ===\n');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'los-state-test-'));
    const stateFile = path.join(tmpDir, 'state.json');

    let server = await startTempServer(stateFile);
    const realWindow = global.window;
    const realFetch = global.fetch;

    try {
        // 1. Direct static GET sur /.learning_os_state.json refusé (403)
        const forbidden = await fetch(`${server.baseUrl}/.learning_os_state.json`);
        check(forbidden.status === 403, 'Accès direct GET /.learning_os_state.json bloqué (403)');

        // 2. Requête avec Origin externe refusée (403)
        const badOrigin = await fetch(`${server.baseUrl}/api/local-state`, {
            headers: { Origin: 'https://evil.example.com' }
        });
        check(badOrigin.status === 403, 'Requête /api/local-state depuis une origine externe bloquée (403)');

        // 3. Profil 1 sauvegarde l'emploi du temps et le profil sur disque via IndexedDBProvider
        global.window = makeFakeWindow(`${server.baseUrl}/`);
        global.fetch = (url, opts) => realFetch(url.startsWith('/') ? `${server.baseUrl}${url}` : url, opts);

        const p1 = new IndexedDBProvider();
        await p1.initPromise;
        const courses = [
            { id: 'ev_1', title: 'Assurance qualité', type: 'course', date: '2026-12-08', startTime: '08:00', endTime: '13:00', source: 'school_schedule', lockStatus: 'locked' },
            { id: 'ev_2', title: 'Statistiques', type: 'course', date: '2026-12-08', startTime: '14:00', endTime: '18:00', source: 'school_schedule', lockStatus: 'locked' }
        ];
        await p1.saveData('events', courses);
        await p1.saveData('user_profile', { name: 'Toi', currentSemesterId: 'sem_s3_26' });

        check(fs.existsSync(stateFile), 'Fichier de persistance écrit sur disque après saveData');

        // 4. Redémarrer complètement le serveur (simule nouveau jour / reboot) + nouveau navigateur vierge
        server.proc.kill();
        server = await startTempServer(stateFile);
        global.window = makeFakeWindow(`${server.baseUrl}/`); // localStorage totalement vide (nouveau profil Chrome!)
        global.fetch = (url, opts) => realFetch(url.startsWith('/') ? `${server.baseUrl}${url}` : url, opts);

        const p2 = new IndexedDBProvider();
        await p2.initPromise;
        const restoredEvents = await p2.loadData('events');
        const restoredProfile = await p2.loadData('user_profile');

        check(Array.isArray(restoredEvents) && restoredEvents.length === 2 && restoredEvents[0].title === 'Assurance qualité',
            'Emploi du temps automatiquement restauré dans un profil/navigateur vierge après redémarrage');
        check(restoredProfile && restoredProfile.name === 'Toi', 'Profil utilisateur restauré automatiquement');

        // 5. Un profil secondaire sans cours ne doit PAS écraser les cours déjà présents sur disque
        global.window = makeFakeWindow(`${server.baseUrl}/`, {
            idb_backup_events: JSON.stringify([{ id: 'ev_eng', title: 'Pratique Anglais', type: 'language', date: '2026-12-08', startTime: '18:00', endTime: '18:45' }]),
            idb_sync_ts_events: String(Date.now() + 50000)
        });
        const p3 = new IndexedDBProvider();
        await p3.initPromise;
        const p3Events = await p3.loadData('events');
        check(p3Events.some(e => e.title === 'Assurance qualité'), 'Les cours officiels sur disque hydratent un profil sans cours');

        // 5b. Un ancien chat sur disque ne doit jamais écraser un chat local plus long/récent (Profile 1 vs Default)
        await p1.saveData('chat_history', [{ id: 'm_old', role: 'user', content: 'Ancien', createdAt: '2026-11-20T10:00:00Z' }]);
        global.window = makeFakeWindow(`${server.baseUrl}/`, {
            idb_backup_chat_history: JSON.stringify([
                { id: 'm_1', role: 'user', content: 'Hier', createdAt: '2026-12-07T08:00:00Z' },
                { id: 'm_2', role: 'assistant', content: 'Réponse hier', createdAt: '2026-12-07T08:01:00Z' }
            ])
        });
        const pChat = new IndexedDBProvider();
        await pChat.initPromise;
        const pChatHist = await pChat.loadData('chat_history');
        check(Array.isArray(pChatHist) && pChatHist.some(m => m.id === 'm_2'), 'Un historique de chat plus récent n\'est jamais écrasé par un ancien profil');

        // 6. En HTTPS ou Capacitor, aucune requête réseau /api/local-state n'est émise
        let netCount = 0;
        global.fetch = async () => { netCount++; throw new Error('Should not fetch'); };
        global.window = makeFakeWindow('https://learning-os-demo.web.app/');
        const pHttps = new IndexedDBProvider();
        await pHttps.initPromise;
        await pHttps.saveData('events', []);
        check(netCount === 0, 'En HTTPS distant, /api/local-state n\'est jamais appelé');

        global.window = makeFakeWindow('http://127.0.0.1:8125/', {}, { Capacitor: {} });
        const pCap = new IndexedDBProvider();
        await pCap.initPromise;
        check(netCount === 0, 'Sous Capacitor Android, /api/local-state n\'est jamais appelé');

        console.log(`\n🎉 ${passed}/${passed} tests persistance disque réussis !`);
    } finally {
        global.window = realWindow;
        global.fetch = realFetch;
        try { server.proc.kill(); } catch (_) {}
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    }
}

run().catch(e => {
    console.error('❌ ERREUR FATALE:', e);
    process.exit(1);
});
