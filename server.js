const http = require('http');
const fs = require('fs');
const path = require('path');

const mimeTypes = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpg',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.pdf': 'application/pdf',
    '.zip': 'application/zip',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

const ROOT_DIR = path.resolve(__dirname);
const STATE_FILE = process.env.LEARNING_OS_STATE_FILE
    ? path.resolve(process.env.LEARNING_OS_STATE_FILE)
    : path.join(ROOT_DIR, '.learning_os_state.json');
const STATE_BACKUP_FILE = `${STATE_FILE}.bak.json`;
const MAX_STATE_BODY_BYTES = 25 * 1024 * 1024;

function isLocalApiRequest(request) {
    const hostHeader = String(request.headers['host'] || '').trim();
    const hostHostname = (hostHeader.split(':')[0] || '').toLowerCase();
    if (hostHostname !== '127.0.0.1' && hostHostname !== 'localhost') return false;

    const originHeader = request.headers['origin'];
    if (originHeader) {
        try {
            const parsedOrigin = new URL(originHeader);
            const originHostname = parsedOrigin.hostname.toLowerCase();
            if (originHostname !== '127.0.0.1' && originHostname !== 'localhost') return false;
        } catch (_) {
            return false;
        }
    }
    return true;
}

function readStateStore() {
    for (const file of [STATE_FILE, STATE_BACKUP_FILE]) {
        if (fs.existsSync(file)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
                if (parsed && typeof parsed === 'object' && parsed.items && typeof parsed.items === 'object') {
                    return parsed;
                }
            } catch (_) {}
        }
    }
    return { version: 1, items: {} };
}

function writeStateStore(store) {
    const payload = JSON.stringify({ version: 1, items: store.items || {} });
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, payload, 'utf8');
    if (fs.existsSync(STATE_FILE)) {
        try { fs.copyFileSync(STATE_FILE, STATE_BACKUP_FILE); } catch (_) {}
    }
    fs.renameSync(tmpFile, STATE_FILE);
}

const SECURITY_HEADERS = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https: blob:; connect-src 'self' https://generativelanguage.googleapis.com https://aiplatform.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com; frame-ancestors 'none';"
};

const server = http.createServer((request, response) => {
    // 1. Extraction et décodage du chemin sans query string
    const rawUrl = request.url || '/';
    const rawPath = rawUrl.split('?')[0];
    let decodedPath = '';
    try {
        decodedPath = decodeURIComponent(rawPath);
    } catch (e) {
        response.writeHead(400, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
        response.end('400 Bad Request: URL malformée', 'utf-8');
        return;
    }

    // 2. Détection précoce de Path Traversal avec '..'
    if (rawPath.includes('..') || decodedPath.includes('..')) {
        response.writeHead(403, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
        response.end('403 Forbidden: Accès non autorisé', 'utf-8');
        return;
    }

    // 2.5 Endpoint de configuration locale (clé API lue depuis api_key.txt, .env ou GEMINI_API_KEY)
    if (decodedPath === '/api/config/key') {
        if (!isLocalApiRequest(request)) {
            response.writeHead(403, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
            response.end('403 Forbidden: Accès non autorisé', 'utf-8');
            return;
        }

        let apiKey = null;
        if (process.env.GEMINI_API_KEY) {
            apiKey = process.env.GEMINI_API_KEY.trim();
        } else {
            const keyFilePath = path.join(ROOT_DIR, 'api_key.txt');
            const envFilePath = path.join(ROOT_DIR, '.env');
            if (fs.existsSync(keyFilePath)) {
                try {
                    const txt = fs.readFileSync(keyFilePath, 'utf8').trim();
                    if (txt) apiKey = txt;
                } catch (_) {}
            } else if (fs.existsSync(envFilePath)) {
                try {
                    const envTxt = fs.readFileSync(envFilePath, 'utf8');
                    const match = envTxt.match(/GEMINI_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?/);
                    if (match) apiKey = match[1].trim();
                } catch (_) {}
            }
        }

        response.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS
        });
        response.end(JSON.stringify({ apiKey: apiKey || null }), 'utf-8');
        return;
    }

    // 2.55 Endpoint local pour la configuration Firebase (firebase_config.json ou .env)
    if (decodedPath === '/api/config/firebase') {
        if (!isLocalApiRequest(request)) {
            response.writeHead(403, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
            response.end('403 Forbidden: Accès non autorisé', 'utf-8');
            return;
        }
        let fbCfg = null;
        const cfgFile = path.join(ROOT_DIR, 'firebase_config.json');
        if (fs.existsSync(cfgFile)) {
            try {
                const parsed = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
                if (parsed && parsed.apiKey && parsed.projectId) {
                    fbCfg = { apiKey: String(parsed.apiKey).trim(), projectId: String(parsed.projectId).trim() };
                }
            } catch (_) {}
        }
        if (!fbCfg && process.env.FIREBASE_API_KEY && process.env.FIREBASE_PROJECT_ID) {
            fbCfg = { apiKey: process.env.FIREBASE_API_KEY.trim(), projectId: process.env.FIREBASE_PROJECT_ID.trim() };
        }
        if (!fbCfg) {
            const envFilePath = path.join(ROOT_DIR, '.env');
            if (fs.existsSync(envFilePath)) {
                try {
                    const envTxt = fs.readFileSync(envFilePath, 'utf8');
                    const k = envTxt.match(/FIREBASE_API_KEY\s*=\s*["']?([^"'\r\n]+)["']?/);
                    const p = envTxt.match(/FIREBASE_PROJECT_ID\s*=\s*["']?([^"'\r\n]+)["']?/);
                    if (k && p) fbCfg = { apiKey: k[1].trim(), projectId: p[1].trim() };
                } catch (_) {}
            }
        }
        response.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            ...SECURITY_HEADERS
        });
        response.end(JSON.stringify(fbCfg || { apiKey: null, projectId: null }), 'utf-8');
        return;
    }

    // 2.6 Persistance locale sur disque (empêche la perte de données entre profils Chrome, redémarrages ou vides de cache)
    if (decodedPath === '/api/local-state') {
        if (!isLocalApiRequest(request)) {
            response.writeHead(403, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
            response.end('403 Forbidden: Accès non autorisé', 'utf-8');
            return;
        }

        if (request.method === 'GET') {
            const store = readStateStore();
            response.writeHead(200, {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-store',
                ...SECURITY_HEADERS
            });
            response.end(JSON.stringify(store), 'utf-8');
            return;
        }

        if (request.method === 'POST') {
            let body = '';
            let size = 0;
            let aborted = false;
            request.on('data', (chunk) => {
                if (aborted) return;
                size += chunk.length;
                if (size > MAX_STATE_BODY_BYTES) {
                    aborted = true;
                    response.writeHead(413, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
                    response.end(JSON.stringify({ error: 'Payload too large' }), 'utf-8');
                    return;
                }
                body += chunk.toString('utf8');
            });
            request.on('end', () => {
                if (aborted) return;
                try {
                    const msg = JSON.parse(body || '{}');
                    const store = readStateStore();
                    if (!store.items || typeof store.items !== 'object') store.items = {};

                    if (msg.op === 'set' && typeof msg.key === 'string' && msg.key) {
                        store.items[msg.key] = {
                            value: msg.value === undefined ? null : msg.value,
                            updatedAt: Number(msg.updatedAt) || Date.now()
                        };
                    } else if (msg.op === 'delete' && typeof msg.key === 'string' && msg.key) {
                        delete store.items[msg.key];
                    } else if (msg.op === 'merge' && msg.items && typeof msg.items === 'object') {
                        for (const [k, entry] of Object.entries(msg.items)) {
                            if (!k || !entry || typeof entry !== 'object') continue;
                            const existing = store.items[k];
                            const existingIsNonEmptyArr = existing && Array.isArray(existing.value) && existing.value.length > 0;
                            const incomingIsEmptyArr = Array.isArray(entry.value) && entry.value.length === 0;
                            if (existingIsNonEmptyArr && incomingIsEmptyArr) continue;
                            if (!existing || (Number(entry.updatedAt) || 0) >= (Number(existing.updatedAt) || 0)) {
                                store.items[k] = {
                                    value: entry.value === undefined ? null : entry.value,
                                    updatedAt: Number(entry.updatedAt) || Date.now()
                                };
                            }
                        }
                    } else {
                        response.writeHead(400, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
                        response.end(JSON.stringify({ error: 'Invalid operation' }), 'utf-8');
                        return;
                    }

                    writeStateStore(store);
                    response.writeHead(200, {
                        'Content-Type': 'application/json',
                        'Cache-Control': 'no-store',
                        ...SECURITY_HEADERS
                    });
                    response.end(JSON.stringify({ ok: true }), 'utf-8');
                } catch (e) {
                    response.writeHead(400, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
                    response.end(JSON.stringify({ error: e.message }), 'utf-8');
                }
            });
            return;
        }

        response.writeHead(405, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
        response.end('405 Method Not Allowed', 'utf-8');
        return;
    }

    if (decodedPath === '/' || decodedPath === '') {
        decodedPath = '/index.html';
    }

    // 3. Résolution sécurisée du chemin canonique
    const safePath = path.resolve(ROOT_DIR, '.' + decodedPath);

    // 4. Prévention stricte de sortie du dossier racine
    const rel = path.relative(ROOT_DIR, safePath);
    if (rel.startsWith('..') || path.isAbsolute(rel) || !safePath.startsWith(ROOT_DIR)) {
        response.writeHead(403, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
        response.end('403 Forbidden: Accès non autorisé', 'utf-8');
        return;
    }

    // 5. Blocage strict des dossiers et fichiers sensibles ou protégés
    const relNorm = rel.replace(/\\/g, '/').toLowerCase();
    const isForbidden =
        relNorm === '.git' || relNorm.startsWith('.git/') ||
        relNorm === 'node_modules' || relNorm.startsWith('node_modules/') ||
        relNorm === 'tests' || relNorm.startsWith('tests/') ||
        relNorm === 'scripts' || relNorm.startsWith('scripts/') ||
        relNorm === 'docs' || relNorm.startsWith('docs/') ||
        relNorm === 'server.js' ||
        relNorm === 'agents.md' ||
        relNorm === 'api_key.txt' || relNorm === 'firebase_config.json' || relNorm.endsWith('.key') || relNorm.includes('.env') ||
        (relNorm.startsWith('test_') && relNorm.endsWith('.mjs')) ||
        (relNorm.startsWith('package') && relNorm.endsWith('.json')) ||
        relNorm.split('/').some(segment => segment.startsWith('.'));

    if (isForbidden) {
        response.writeHead(403, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
        response.end('403 Forbidden: Accès non autorisé', 'utf-8');
        return;
    }

    const extname = String(path.extname(safePath)).toLowerCase();
    const contentType = mimeTypes[extname] || 'application/octet-stream';

    fs.readFile(safePath, (error, content) => {
        if (error) {
            if (error.code === 'ENOENT' || error.code === 'EISDIR') {
                response.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
                response.end('404 Not Found', 'utf-8');
            } else {
                response.writeHead(500, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
                response.end('500 Internal Server Error: ' + error.code, 'utf-8');
            }
        } else {
            response.writeHead(200, {
                'Content-Type': contentType,
                'Cache-Control': 'no-cache',
                ...SECURITY_HEADERS
            });
            response.end(content, 'utf-8');
        }
    });
});

const PORT = process.env.PORT !== undefined ? parseInt(process.env.PORT, 10) : 8125;
server.listen(PORT, '127.0.0.1', () => {
    const actualPort = server.address().port;
    console.log(`Server running at http://127.0.0.1:${actualPort}/`);
});

module.exports = server;
