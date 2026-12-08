import { escapeHtml } from '../utils/html.js';
import { Motion } from './motion.js';

/**
 * Modale de connexion et synchronisation Cloud (Firebase Authentication + Firestore).
 * Permet à chaque utilisteur d'avoir son propre compte isolé et de retrouver son planning partout.
 */
export class CloudAccountModal {
    constructor(app) {
        this.app = app;
        this.modalId = 'cloud-account-modal';
        this.feedback = '';
        this.feedbackType = 'info'; // 'info' | 'success' | 'error'
        this.mode = 'signin'; // 'signin' | 'signup'
        this.showConfigEditor = false;
    }

    _ensureOverlay() {
        if (typeof document === 'undefined') return null;
        let el = document.getElementById(this.modalId);
        if (!el) {
            el = document.createElement('div');
            el.id = this.modalId;
            el.className = 'academic-modal-overlay hidden';
            document.body.appendChild(el);
            el.addEventListener('click', (e) => {
                if (e.target === el) this.close();
            });
        }
        return el;
    }

    open() {
        const el = this._ensureOverlay();
        if (!el) return;
        this.feedback = '';
        this.render();
        el.hidden = false;
        el.style.display = '';
        el.classList.remove('hidden');
        Motion.modalOpen(el);
    }

    close() {
        if (typeof document === 'undefined') return;
        const el = document.getElementById(this.modalId);
        if (!el) return;
        el.classList.add('hidden');
        el.hidden = true;
    }

    _setFeedback(msg, type = 'info') {
        this.feedback = msg || '';
        this.feedbackType = type;
        this.render();
    }

    render() {
        const el = this._ensureOverlay();
        if (!el) return;
        const status = this.app && typeof this.app.getCloudStatus === 'function'
            ? this.app.getCloudStatus()
            : { configured: false, signedIn: false, email: '', projectId: '' };

        const cfg = (this.app && this.app.firebaseAuth && this.app.firebaseAuth.getConfig()) || { projectId: '', apiKey: '' };
        const needsConfig = !status.configured || this.showConfigEditor;

        const feedbackColor = this.feedbackType === 'error'
            ? '#ef4444'
            : (this.feedbackType === 'success' ? '#10b981' : 'var(--text-secondary)');

        const syncText = status.lastSyncAt
            ? `Dernière synchro : ${new Date(status.lastSyncAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
            : 'Synchronisation prête';

        let bodyHtml = '';

        if (status.signedIn) {
            bodyHtml = `
                <div style="padding:0.9rem; border-radius:10px; background:rgba(16,185,129,0.12); border:1px solid rgba(16,185,129,0.35); margin-bottom:1rem;">
                    <div style="display:flex; align-items:center; gap:0.5rem; font-weight:700; color:#10b981;">
                        <i class="bi bi-cloud-check-fill"></i> Compte connecté
                    </div>
                    <div style="margin-top:0.35rem; font-size:0.9rem;">
                        <strong>${escapeHtml(status.email || 'Utilisateur')}</strong>
                    </div>
                    <div style="margin-top:0.25rem; font-size:0.8rem; color:var(--text-secondary);">
                        Projet Firebase : <code>${escapeHtml(status.projectId || '')}</code> • ${escapeHtml(syncText)}
                    </div>
                </div>
                <p style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:1rem;">
                    Tes cours, emplois du temps, notes, projets et échanges avec le Coach sont enregistrés dans ta base Cloud Firestore et synchronisés sur tous tes navigateurs et appareils.
                </p>
                <div style="display:flex; flex-direction:column; gap:0.65rem;">
                    <button type="button" id="btn-cloud-sync-now" class="btn btn-primary">
                        <i class="bi bi-arrow-repeat"></i> Synchroniser maintenant
                    </button>
                    <label style="display:flex; align-items:center; gap:0.5rem; font-size:0.82rem; color:var(--text-secondary); cursor:pointer;">
                        <input type="checkbox" id="chk-cloud-wipe-local">
                        Effacer aussi la copie locale de cet appareil après déconnexion (utile sur un PC partagé)
                    </label>
                    <button type="button" id="btn-cloud-signout" class="btn btn-outline" style="color:#ef4444; border-color:rgba(239,68,68,0.4);">
                        <i class="bi bi-box-arrow-right"></i> Se déconnecter
                    </button>
                </div>
            `;
        } else {
            const tabStyle = (active) => `flex:1; padding:0.45rem; border-radius:8px; border:1px solid ${active ? 'var(--accent-primary, #0ea5e9)' : 'var(--border-subtle, #cbd5e1)'}; background:${active ? 'rgba(14,165,233,0.12)' : 'transparent'}; font-weight:600; cursor:pointer; color:var(--text-primary);`;

            bodyHtml = `
                <p style="font-size:0.86rem; color:var(--text-secondary); margin-top:0; margin-bottom:0.85rem;">
                    Connecte ton compte pour sauvegarder ton emploi du temps et tes données dans <strong>Firebase Firestore</strong> (comme Notion : plus rien ne disparaît entre appareils ou profils Chrome).
                </p>
                ${needsConfig ? `
                    <div style="padding:0.85rem; border-radius:10px; background:rgba(14,165,233,0.08); border:1px solid rgba(14,165,233,0.28); margin-bottom:1rem;">
                        <div style="font-weight:700; font-size:0.88rem; margin-bottom:0.4rem;">
                            <i class="bi bi-gear"></i> Configuration Firebase du projet
                        </div>
                        <p style="font-size:0.78rem; color:var(--text-secondary); margin:0 0 0.65rem 0;">
                            Dans la console Firebase (Authentication E-mail/Mot de passe + Firestore activés), copie <code>projectId</code> et <code>apiKey</code> (Web App) ou place-les dans <code>firebase_config.json</code>.
                        </p>
                        <div style="display:flex; flex-direction:column; gap:0.5rem;">
                            <input type="text" id="cloud-cfg-project-id" class="form-input" placeholder="Firebase Project ID (ex: mon-learning-os)" value="${escapeHtml(cfg.projectId || '')}">
                            <input type="text" id="cloud-cfg-api-key" class="form-input" placeholder="Firebase Web API Key (AIza...)" value="${escapeHtml(cfg.apiKey || '')}">
                            <button type="button" id="btn-cloud-save-config" class="btn btn-secondary btn-sm">
                                Enregistrer la config Firebase
                            </button>
                        </div>
                    </div>
                ` : `
                    <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.85rem;">
                        <span>Projet actif : <code>${escapeHtml(cfg.projectId || '')}</code></span>
                        <button type="button" id="btn-cloud-edit-config" style="background:none; border:none; color:var(--accent-primary, #0ea5e9); cursor:pointer; font-size:0.8rem; text-decoration:underline;">Modifier config</button>
                    </div>
                `}

                <div style="display:flex; gap:0.5rem; margin-bottom:0.85rem;">
                    <button type="button" id="tab-cloud-signin" style="${tabStyle(this.mode === 'signin')}">Se connecter</button>
                    <button type="button" id="tab-cloud-signup" style="${tabStyle(this.mode === 'signup')}">Créer un compte</button>
                </div>

                <form id="cloud-auth-form" style="display:flex; flex-direction:column; gap:0.65rem;">
                    ${this.mode === 'signup' ? `<input type="text" id="cloud-auth-name" class="form-input" placeholder="Ton prénom (ex: Emmanuela)">` : ''}
                    <input type="email" id="cloud-auth-email" class="form-input" placeholder="Adresse e-mail" required>
                    <input type="password" id="cloud-auth-password" class="form-input" placeholder="Mot de passe (min. 6 caractères)" minlength="6" required>
                    <button type="submit" id="btn-cloud-submit" class="btn btn-primary" ${!status.configured ? 'disabled title="Configure d\'abord Project ID et API Key"' : ''}>
                        ${this.mode === 'signup' ? 'Créer mon compte & synchroniser' : 'Me connecter & charger mes données'}
                    </button>
                </form>
                ${this.mode === 'signin' && status.configured ? `
                    <div style="margin-top:0.55rem; text-align:right;">
                        <button type="button" id="btn-cloud-reset-pw" style="background:none; border:none; color:var(--text-secondary); font-size:0.78rem; cursor:pointer; text-decoration:underline;">Mot de passe oublié ?</button>
                    </div>
                ` : ''}
            `;
        }

        el.innerHTML = `
            <div class="academic-modal-window bureau-backup-modal-window" style="max-width:480px;">
                <div class="academic-modal-header">
                    <h3 class="academic-modal-title"><i class="bi bi-cloud-check"></i> <span>Compte & Base Cloud (Firebase)</span></h3>
                    <button type="button" id="cloud-modal-close" class="academic-modal-close-btn" aria-label="Fermer">&times;</button>
                </div>
                <div class="academic-modal-body">
                    ${bodyHtml}
                    ${this.feedback ? `<div style="margin-top:0.85rem; font-size:0.84rem; font-weight:600; color:${feedbackColor};">${escapeHtml(this.feedback)}</div>` : ''}
                </div>
            </div>
        `;

        this._bindEvents(el);
    }

    _bindEvents(el) {
        const closeBtn = el.querySelector('#cloud-modal-close');
        if (closeBtn) closeBtn.addEventListener('click', () => this.close());

        const btnEditCfg = el.querySelector('#btn-cloud-edit-config');
        if (btnEditCfg) {
            btnEditCfg.addEventListener('click', () => {
                this.showConfigEditor = !this.showConfigEditor;
                this.render();
            });
        }

        const btnSaveCfg = el.querySelector('#btn-cloud-save-config');
        if (btnSaveCfg) {
            btnSaveCfg.addEventListener('click', () => {
                const pid = (el.querySelector('#cloud-cfg-project-id')?.value || '').trim();
                const key = (el.querySelector('#cloud-cfg-api-key')?.value || '').trim();
                if (!pid || !key) {
                    return this._setFeedback("Renseigne le Project ID et la Web API Key Firebase.", 'error');
                }
                this.app.setFirebaseConfig({ projectId: pid, apiKey: key });
                this.showConfigEditor = false;
                this._setFeedback("Configuration Firebase enregistrée ! Tu peux maintenant te connecter ou créer un compte.", 'success');
            });
        }

        const tabIn = el.querySelector('#tab-cloud-signin');
        const tabUp = el.querySelector('#tab-cloud-signup');
        if (tabIn) tabIn.addEventListener('click', () => { this.mode = 'signin'; this.feedback = ''; this.render(); });
        if (tabUp) tabUp.addEventListener('click', () => { this.mode = 'signup'; this.feedback = ''; this.render(); });

        const form = el.querySelector('#cloud-auth-form');
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = (el.querySelector('#cloud-auth-email')?.value || '').trim();
                const password = el.querySelector('#cloud-auth-password')?.value || '';
                const name = (el.querySelector('#cloud-auth-name')?.value || '').trim();
                const submitBtn = el.querySelector('#btn-cloud-submit');
                if (submitBtn) submitBtn.disabled = true;
                try {
                    if (this.mode === 'signup') {
                        await this.app.signUpCloud(email, password, name);
                        this._setFeedback("Compte créé et données synchronisées dans Firestore !", 'success');
                    } else {
                        const res = await this.app.signInCloud(email, password);
                        this._setFeedback(`Connecté ! ${res?.downloaded || 0} élément(s) restauré(s) depuis Firestore.`, 'success');
                    }
                    setTimeout(() => this.close(), 900);
                } catch (err) {
                    this._setFeedback(err.message || "Échec de connexion.", 'error');
                } finally {
                    if (submitBtn) submitBtn.disabled = false;
                }
            });
        }

        const btnReset = el.querySelector('#btn-cloud-reset-pw');
        if (btnReset) {
            btnReset.addEventListener('click', async () => {
                const email = (el.querySelector('#cloud-auth-email')?.value || '').trim();
                if (!email) return this._setFeedback("Saisis ton e-mail ci-dessus puis clique sur Mot de passe oublié.", 'error');
                try {
                    await this.app.firebaseAuth.sendPasswordReset(email);
                    this._setFeedback("E-mail de réinitialisation envoyé ! Vérifie ta boîte mail.", 'success');
                } catch (err) {
                    this._setFeedback(err.message, 'error');
                }
            });
        }

        const btnSync = el.querySelector('#btn-cloud-sync-now');
        if (btnSync) {
            btnSync.addEventListener('click', async () => {
                btnSync.disabled = true;
                try {
                    const res = await this.app.syncCloudNow();
                    this._setFeedback(`Synchro terminée (${res.downloaded || 0} reçu(s), ${res.uploaded || 0} envoyé(s)).`, 'success');
                } catch (err) {
                    this._setFeedback("Erreur de synchro : " + err.message, 'error');
                } finally {
                    btnSync.disabled = false;
                }
            });
        }

        const btnSignOut = el.querySelector('#btn-cloud-signout');
        if (btnSignOut) {
            btnSignOut.addEventListener('click', async () => {
                const wipeLocal = Boolean(el.querySelector('#chk-cloud-wipe-local')?.checked);
                await this.app.signOutCloud({ clearLocal: wipeLocal });
                this._setFeedback("Déconnecté.", 'info');
            });
        }
    }
}
