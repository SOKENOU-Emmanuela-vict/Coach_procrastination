import { escapeHtml } from '../utils/html.js';
import { sanitizeUrl } from '../utils/security.js';

const LS_OPEN_KEY = 'learning_os_companion_open';
const LS_SOUND_KEY = 'learning_os_companion_sound';
const LS_CHAIN_KEY = 'learning_os_companion_autochain';

export class QuickCompanion {
    constructor(app) {
        this.app = app;
        this.root = null;
        this.isOpen = false;
        this.standalone = false;
        this.soundEnabled = true;
        this.autoChain = true;

        this.items = [];
        this.selectedId = null;

        this.timerRunning = false;
        this.timerItemId = null;
        this.timerTotalSeconds = 25 * 60;
        this.remainingSeconds = 25 * 60;
        this.endTimestamp = null;
        this.startedAtTimestamp = null;

        this.clockInterval = null;
        this.lastScheduledAlertId = null;
        this.audioCtx = null;

        this._loadPrefs();
    }

    _loadPrefs() {
        try {
            if (typeof localStorage === 'undefined') return;
            const savedOpen = localStorage.getItem(LS_OPEN_KEY);
            if (savedOpen === 'true') this.isOpen = true;
            const savedSound = localStorage.getItem(LS_SOUND_KEY);
            if (savedSound === 'false') this.soundEnabled = false;
            const savedChain = localStorage.getItem(LS_CHAIN_KEY);
            if (savedChain === 'false') this.autoChain = false;
        } catch (_) { }
    }

    _savePref(key, val) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(key, String(val));
            }
        } catch (_) { }
    }

    _isStandaloneMode() {
        try {
            if (typeof window === 'undefined' || !window.location) return false;
            const params = new URLSearchParams(window.location.search || '');
            return params.get('mode') === 'companion';
        } catch (_) {
            return false;
        }
    }

    _getInlineHost() {
        if (typeof document === 'undefined' || this.standalone) return null;
        return document.getElementById('desktop-today-program-host');
    }

    _ensureAudio() {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            if (!this.audioCtx) this.audioCtx = new Ctx();
            if (this.audioCtx.state === 'suspended') {
                this.audioCtx.resume().catch(() => {});
            }
            return this.audioCtx;
        } catch (_) {
            return null;
        }
    }

    playTone(notes = [[880, 0, 0.14]]) {
        if (!this.soundEnabled) return;
        const ctx = this._ensureAudio();
        if (!ctx) return;
        try {
            notes.forEach(([freq, offset, dur]) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, ctx.currentTime + offset);
                gain.gain.setValueAtTime(0.22, ctx.currentTime + offset);
                gain.gain.exponentialRampToValueAtTime(0.005, ctx.currentTime + offset + dur);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(ctx.currentTime + offset);
                osc.stop(ctx.currentTime + offset + dur);
            });
        } catch (_) { }
    }

    playCheckChime() {
        this.playTone([
            [659.25, 0, 0.12],
            [987.77, 0.11, 0.22]
        ]);
    }

    playSlotStartChime() {
        this.playTone([
            [523.25, 0, 0.15],
            [659.25, 0.16, 0.15],
            [783.99, 0.32, 0.35]
        ]);
    }

    playTimerDoneChime() {
        this.playTone([
            [880, 0, 0.25],
            [880, 0.32, 0.25],
            [1318.5, 0.64, 0.55]
        ]);
    }

    _notify(title, body) {
        try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                const n = new Notification(title, { body });
                n.onclick = () => {
                    try { window.focus(); } catch (_) {}
                    n.close();
                };
            }
        } catch (_) { }
    }

    _requestNotifyPermission() {
        try {
            if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
            }
        } catch (_) { }
    }

    _formatTimer(totalSecs) {
        const s = Math.max(0, Math.floor(totalSecs));
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = s % 60;
        if (h > 0) {
            return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
        }
        return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    }

    _nowStrings() {
        const d = new Date();
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        const ss = String(d.getSeconds()).padStart(2, '0');
        return {
            full: `${hh}:${mm}:${ss}`,
            hm: `${hh}:${mm}`,
            dateLabel: d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' })
        };
    }

    _findActiveItem() {
        if (!this.items || this.items.length === 0) return null;
        const undone = this.items.filter(i => !i.completed);
        if (undone.length === 0) return null;

        if (this.selectedId) {
            const explicit = undone.find(i => i.id === this.selectedId);
            if (explicit) return explicit;
        }

        const { hm } = this._nowStrings();
        const currentTimed = undone.find(i => i.startTime && i.endTime && i.startTime <= hm && i.endTime > hm);
        if (currentTimed) return currentTimed;

        return undone[0];
    }

    _syncTimerToItem(item, { autoStart = false } = {}) {
        if (!item) {
            this.timerRunning = false;
            this.timerItemId = null;
            this.endTimestamp = null;
            this.startedAtTimestamp = null;
            this.timerTotalSeconds = 25 * 60;
            this.remainingSeconds = 25 * 60;
            return;
        }
        if (this.timerItemId !== item.id) {
            const mins = Math.max(5, Number(item.duration) || 25);
            this.timerItemId = item.id;
            this.timerTotalSeconds = mins * 60;
            this.remainingSeconds = this.timerTotalSeconds;
            this.timerRunning = false;
            this.endTimestamp = null;
            this.startedAtTimestamp = null;
        }
        if (autoStart) {
            this.startTimer();
        }
    }

    startTimer() {
        const active = this._findActiveItem();
        if (!active) return;
        this._syncTimerToItem(active);
        this._ensureAudio();
        this._requestNotifyPermission();
        if (!this.startedAtTimestamp) this.startedAtTimestamp = Date.now();
        this.endTimestamp = Date.now() + (this.remainingSeconds * 1000);
        this.timerRunning = true;
        this._updateLiveDom();
    }

    pauseTimer() {
        if (!this.timerRunning) return;
        if (this.endTimestamp) {
            this.remainingSeconds = Math.max(0, Math.ceil((this.endTimestamp - Date.now()) / 1000));
        }
        this.timerRunning = false;
        this.endTimestamp = null;
        this._updateLiveDom();
    }

    extendTimer(minutes = 10) {
        const extra = minutes * 60;
        this.remainingSeconds += extra;
        this.timerTotalSeconds = Math.max(this.timerTotalSeconds, this.remainingSeconds);
        if (this.timerRunning && this.endTimestamp) {
            this.endTimestamp += extra * 1000;
        }
        this._updateLiveDom();
    }

    mount({ standalone = false } = {}) {
        if (typeof document === 'undefined' || !document.body) return;
        this.standalone = standalone || this._isStandaloneMode();
        if (this.standalone) {
            this.isOpen = true;
            document.body.classList.add('companion-standalone');
        }

        let container = document.getElementById('learning-os-companion-root');
        if (!container) {
            container = document.createElement('div');
            container.id = 'learning-os-companion-root';
            document.body.appendChild(container);
        }
        this.root = container;
        this._startClockLoop();
        return this.refresh();
    }

    async refresh() {
        if (typeof document === 'undefined') return;
        if (this.app && typeof this.app.getQuickCompanionItems === 'function') {
            this.items = await this.app.getQuickCompanionItems();
        } else {
            this.items = [];
        }

        const active = this._findActiveItem();
        if (active && this.timerItemId !== active.id && !this.timerRunning) {
            this._syncTimerToItem(active);
        } else if (!active && this.timerRunning) {
            this._syncTimerToItem(null);
        }
        this.render();
    }

    _startClockLoop() {
        if (this.clockInterval) clearInterval(this.clockInterval);
        if (typeof document === 'undefined') return;
        this.clockInterval = setInterval(() => {
            this._tick();
        }, 1000);
        if (this.clockInterval && typeof this.clockInterval.unref === 'function') {
            this.clockInterval.unref();
        }
    }

    _tick() {
        if (typeof document === 'undefined') return;
        const { hm } = this._nowStrings();

        const currentTimed = this.items.find(i => !i.completed && i.startTime && i.endTime && i.startTime <= hm && i.endTime > hm);
        if (currentTimed && currentTimed.id !== this.lastScheduledAlertId) {
            if (this.lastScheduledAlertId !== null && this.soundEnabled) {
                this.playSlotStartChime();
                this._notify(`C'est l'heure : ${currentTimed.title}`, `${currentTimed.startTime} - ${currentTimed.endTime}`);
            }
            this.lastScheduledAlertId = currentTimed.id;
        }

        if (this.timerRunning && this.endTimestamp) {
            const left = Math.max(0, Math.ceil((this.endTimestamp - Date.now()) / 1000));
            this.remainingSeconds = left;
            if (left <= 0) {
                this.timerRunning = false;
                this.endTimestamp = null;
                const active = this._findActiveItem();
                this.playTimerDoneChime();
                this._notify(
                    `Temps écoulé${active ? ' : ' + active.title : ''} !`,
                    "Tu peux cocher cette tâche et passer directement à la suivante."
                );
                this._updateLiveDom();
                this._getScopes().forEach(scope => {
                    const timerEl = scope.querySelector('.qc-timer-digits');
                    if (timerEl) timerEl.classList.add('is-finished');
                });
                return;
            }
        }

        this._updateLiveDom();
    }

    _getScopes() {
        const scopes = [];
        const inlineHost = this._getInlineHost();
        if (inlineHost) scopes.push(inlineHost);
        if (this.root) scopes.push(this.root);
        return scopes;
    }

    _updateLiveDom() {
        const now = this._nowStrings();
        for (const scope of this._getScopes()) {
            const clockEl = scope.querySelector('.qc-clock');
            if (clockEl) clockEl.textContent = now.full;

            const timerEl = scope.querySelector('.qc-timer-digits');
            if (timerEl) {
                timerEl.textContent = this._formatTimer(this.remainingSeconds);
                timerEl.classList.toggle('is-running', this.timerRunning);
            }

            const fillEl = scope.querySelector('.qc-timer-progress-fill');
            if (fillEl && this.timerTotalSeconds > 0) {
                const pct = Math.min(100, Math.max(0, ((this.timerTotalSeconds - this.remainingSeconds) / this.timerTotalSeconds) * 100));
                fillEl.style.width = `${pct}%`;
            }

            const toggleBtn = scope.querySelector('.qc-btn-timer-toggle');
            if (toggleBtn) {
                toggleBtn.innerHTML = this.timerRunning
                    ? '<i class="bi bi-pause-fill"></i> Pause'
                    : '<i class="bi bi-play-fill"></i> Démarrer';
            }

            const fabTimerEl = scope.querySelector('.qc-fab-timer');
            if (fabTimerEl) {
                fabTimerEl.textContent = this.timerRunning ? `⏱ ${this._formatTimer(this.remainingSeconds)}` : '';
                fabTimerEl.hidden = !this.timerRunning;
            }
        }
    }

    async _handleToggleItem(itemId, { advanceNext = false } = {}) {
        const item = this.items.find(i => i.id === itemId);
        if (!item || !this.app || typeof this.app.toggleQuickCompanionItem !== 'function') return;

        const targetCompleted = advanceNext ? true : !item.completed;
        let actualMins = item.duration || 25;
        if (targetCompleted && this.timerItemId === item.id && this.startedAtTimestamp) {
            actualMins = Math.max(1, Math.round((Date.now() - this.startedAtTimestamp) / 60000));
        }

        await this.app.toggleQuickCompanionItem(item, {
            completed: targetCompleted,
            actualDuration: actualMins
        });

        if (targetCompleted) {
            this.playCheckChime();
        }

        this.items = await this.app.getQuickCompanionItems();

        const wasActive = (this.timerItemId === item.id) || (this.selectedId === item.id) || advanceNext;
        if (targetCompleted && wasActive) {
            this.timerRunning = false;
            this.timerItemId = null;
            this.endTimestamp = null;
            this.startedAtTimestamp = null;
            this.selectedId = null;
            const next = this._findActiveItem();
            this._syncTimerToItem(next, { autoStart: Boolean(next && advanceNext && this.autoChain) });
        } else if (!targetCompleted) {
            this.selectedId = item.id;
            this._syncTimerToItem(item);
        }

        this.render();
    }

    _buildInnerPanelHtml({ isInline = false } = {}) {
        const now = this._nowStrings();
        const totalCount = this.items.length;
        const doneCount = this.items.filter(i => i.completed).length;
        const pctDone = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

        const active = this._findActiveItem();
        if (active && this.timerItemId !== active.id && !this.timerRunning) {
            this._syncTimerToItem(active);
        }

        const kindLabels = {
            agenda: 'Cours',
            session: 'Focus',
            break: 'Pause',
            habit: 'Soir',
            personal_task: 'Tâche'
        };

        const activeTimeStr = active
            ? (active.startTime ? `${active.startTime}${active.endTime ? ' – ' + active.endTime : ''}` : 'À faire maintenant')
            : '';

        const activeLink = active && active.resourceLink ? sanitizeUrl(active.resourceLink) : '';
        const timerPct = this.timerTotalSeconds > 0
            ? Math.min(100, Math.max(0, ((this.timerTotalSeconds - this.remainingSeconds) / this.timerTotalSeconds) * 100))
            : 0;

        const activeCardHtml = active ? `
            <div class="qc-now-card">
                <div class="qc-now-meta">
                    <span class="qc-now-badge"><i class="bi bi-play-circle-fill"></i> En cours</span>
                    <span class="qc-now-time">${escapeHtml(activeTimeStr)} · ${escapeHtml(active.duration || 25)} min</span>
                </div>
                <div class="qc-now-title">${escapeHtml(active.title)}</div>
                ${activeLink && activeLink !== '#' ? `
                    <a href="${escapeHtml(activeLink)}" target="_blank" rel="noopener noreferrer" class="qc-now-link">
                        <i class="bi bi-box-arrow-up-right"></i> Ouvrir la ressource
                    </a>
                ` : ''}
                <div class="qc-timer-row">
                    <div class="qc-timer-digits ${this.timerRunning ? 'is-running' : ''}">${this._formatTimer(this.remainingSeconds)}</div>
                    <div class="qc-timer-actions">
                        <button type="button" class="qc-btn qc-btn-primary qc-btn-timer-toggle">
                            ${this.timerRunning ? '<i class="bi bi-pause-fill"></i> Pause' : '<i class="bi bi-play-fill"></i> Démarrer'}
                        </button>
                        <button type="button" class="qc-btn qc-btn-ghost qc-btn-timer-plus10" title="Ajouter 10 minutes">+10m</button>
                    </div>
                </div>
                <div class="qc-timer-progress"><div class="qc-timer-progress-fill" style="width:${timerPct}%"></div></div>
                <div class="qc-now-footer">
                    <button type="button" class="qc-btn qc-btn-done qc-btn-complete-next">
                        <i class="bi bi-check2-circle"></i> Terminer & passer à la suivante
                    </button>
                    <label class="qc-autochain-label" title="Démarrer automatiquement le chrono de la tâche suivante">
                        <input type="checkbox" class="qc-autochain-toggle" ${this.autoChain ? 'checked' : ''}>
                        <span>Enchaîner auto</span>
                    </label>
                </div>
            </div>
        ` : `
            <div class="qc-now-card qc-now-empty">
                ${totalCount > 0 ? `
                    <div class="qc-done-celebration">🎉 Tout est coché pour aujourd'hui ! (${doneCount}/${totalCount})</div>
                    <p class="qc-muted">Tu peux ajouter une nouvelle tâche rapide ci-dessous si tu veux continuer.</p>
                ` : `
                    <div class="qc-done-celebration">Aucune tâche planifiée aujourd'hui</div>
                    <p class="qc-muted">Ajoute une tâche en bas ou génère ton Programme 3h en 1 clic.</p>
                    <button type="button" class="qc-btn qc-btn-primary qc-btn-plan-3h">
                        <i class="bi bi-lightning-charge-fill"></i> Planifier mes 3h aujourd'hui
                    </button>
                `}
            </div>
        `;

        const listHtml = totalCount > 0 ? this.items.map(item => {
            const isCurrent = active && item.id === active.id;
            const isLiveSlot = !item.completed && item.startTime && item.endTime && item.startTime <= now.hm && item.endTime > now.hm;
            const timeText = item.startTime
                ? `${item.startTime}${item.endTime ? '–' + item.endTime : ''}`
                : (item.kind === 'habit' ? 'Soir' : 'Libre');
            const badge = kindLabels[item.kind] || 'Tâche';
            return `
                <li class="qc-item ${item.completed ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''} ${isLiveSlot ? 'is-live' : ''}" data-id="${escapeHtml(item.id)}">
                    <label class="qc-check-wrap" title="${item.completed ? 'Décocher' : 'Cocher comme fait'}">
                        <input type="checkbox" class="qc-item-checkbox" data-id="${escapeHtml(item.id)}" ${item.completed ? 'checked' : ''}>
                        <span class="qc-check-box"><i class="bi bi-check-lg"></i></span>
                    </label>
                    <div class="qc-item-main" data-id="${escapeHtml(item.id)}">
                        <div class="qc-item-top">
                            <span class="qc-item-time">${escapeHtml(timeText)}</span>
                            <span class="qc-item-tag qc-tag-${escapeHtml(item.kind)}">${escapeHtml(badge)}</span>
                            ${item.duration ? `<span class="qc-item-dur">${escapeHtml(item.duration)}m</span>` : ''}
                        </div>
                        <div class="qc-item-title">${escapeHtml(item.title)}</div>
                    </div>
                    ${!item.completed ? `
                        <button type="button" class="qc-item-play ${isCurrent && this.timerRunning ? 'is-active' : ''}" data-id="${escapeHtml(item.id)}" title="Lancer le chrono sur cette tâche">
                            <i class="bi ${isCurrent && this.timerRunning ? 'bi-pause-fill' : 'bi-play-fill'}"></i>
                        </button>
                    ` : ''}
                </li>
            `;
        }).join('') : '<li class="qc-list-empty">Liste vide pour aujourd\'hui.</li>';

        const headerRightBtn = isInline
            ? `<button type="button" class="qc-icon-btn qc-btn-popout" title="Ouvrir dans une petite fenêtre à côté"><i class="bi bi-box-arrow-up-right"></i></button>`
            : (!this.standalone
                ? `<button type="button" class="qc-icon-btn qc-btn-popout" title="Ouvrir dans une petite fenêtre à côté"><i class="bi bi-box-arrow-up-right"></i></button>
                   <button type="button" class="qc-icon-btn qc-btn-close" title="Fermer le panneau"><i class="bi bi-x-lg"></i></button>`
                : `<button type="button" class="qc-icon-btn qc-btn-back-full" title="Ouvrir Learning OS complet"><i class="bi bi-grid"></i></button>`);

        return `
            <header class="qc-header">
                <div class="qc-header-left">
                    <div class="qc-clock">${now.full}</div>
                    <div class="qc-date">${escapeHtml(now.dateLabel)}</div>
                </div>
                <div class="qc-header-actions">
                    <button type="button" class="qc-icon-btn qc-btn-sound ${this.soundEnabled ? 'is-on' : ''}" title="${this.soundEnabled ? 'Sonnerie activée (cliquer pour couper)' : 'Sonnerie coupée (cliquer pour activer)'}">
                        <i class="bi ${this.soundEnabled ? 'bi-bell-fill' : 'bi-bell-slash'}"></i>
                        <span>${this.soundEnabled ? 'Son ON' : 'Muet'}</span>
                    </button>
                    ${headerRightBtn}
                </div>
            </header>

            <div class="qc-day-progress">
                <div class="qc-day-progress-text">
                    <strong>Programme d'aujourd'hui</strong>
                    <span>${doneCount} / ${totalCount} cochée(s) · ${pctDone}%</span>
                </div>
                <div class="qc-day-bar"><div class="qc-day-bar-fill" style="width:${pctDone}%"></div></div>
            </div>

            ${activeCardHtml}

            <div class="qc-list-header">
                <span>À faire aujourd'hui (coche au fur et à mesure)</span>
                <button type="button" class="qc-mini-btn qc-btn-refresh" title="Actualiser la liste"><i class="bi bi-arrow-clockwise"></i></button>
            </div>

            <ul class="qc-list">${listHtml}</ul>

            <form class="qc-quick-add">
                <input type="text" class="qc-input qc-input-title qc-add-title" placeholder="+ Ajouter une tâche rapide..." required>
                <input type="time" class="qc-input qc-input-time qc-add-time" title="Heure prévue (optionnel)">
                <select class="qc-input qc-input-dur qc-add-duration" title="Durée">
                    <option value="15">15m</option>
                    <option value="25" selected>25m</option>
                    <option value="45">45m</option>
                    <option value="60">1h</option>
                </select>
                <button type="submit" class="qc-btn qc-btn-add" title="Ajouter">+</button>
            </form>
        `;
    }

    render() {
        if (typeof document === 'undefined') return;

        const inlineHost = this._getInlineHost();
        const totalCount = this.items.length;
        const doneCount = this.items.filter(i => i.completed).length;

        if (inlineHost) {
            inlineHost.innerHTML = `<section class="qc-inline-panel">${this._buildInnerPanelHtml({ isInline: true })}</section>`;
            this._bindEvents(inlineHost);
        }

        if (!this.root) return;

        if (inlineHost && !this.standalone) {
            // Sur Bureau, le Programme d'aujourd'hui est affiché directement dans la colonne de droite : pas de doublon flottant.
            this.root.innerHTML = '';
            return;
        }

        const fabHtml = this.standalone ? '' : `
            <button type="button" id="qc-fab-toggle" class="qc-fab ${this.isOpen ? 'is-hidden' : ''}" title="Ouvrir le compagnon V1 juste à côté">
                <i class="bi bi-lightning-charge-fill"></i>
                <span>Aujourd'hui (${doneCount}/${totalCount})</span>
                <span class="qc-fab-timer" ${this.timerRunning ? '' : 'hidden'}>${this.timerRunning ? `⏱ ${this._formatTimer(this.remainingSeconds)}` : ''}</span>
            </button>
        `;

        const drawerClass = this.standalone
            ? 'qc-drawer is-open is-standalone'
            : `qc-drawer ${this.isOpen ? 'is-open' : ''}`;

        this.root.innerHTML = `
            ${fabHtml}
            <aside id="quick-companion-drawer" class="${drawerClass}" aria-label="Compagnon Focus Rapide V1">
                ${this._buildInnerPanelHtml({ isInline: false })}
            </aside>
        `;

        this._bindEvents(this.root);
    }

    _bindEvents(scope) {
        if (!scope) return;

        const fab = scope.querySelector('#qc-fab-toggle');
        if (fab) {
            fab.addEventListener('click', () => {
                this.isOpen = true;
                this._savePref(LS_OPEN_KEY, true);
                this._ensureAudio();
                this.refresh();
            });
        }

        const btnClose = scope.querySelector('.qc-btn-close');
        if (btnClose) {
            btnClose.addEventListener('click', () => {
                this.isOpen = false;
                this._savePref(LS_OPEN_KEY, false);
                this.render();
            });
        }

        const btnSound = scope.querySelector('.qc-btn-sound');
        if (btnSound) {
            btnSound.addEventListener('click', () => {
                this.soundEnabled = !this.soundEnabled;
                this._savePref(LS_SOUND_KEY, this.soundEnabled);
                if (this.soundEnabled) {
                    this._ensureAudio();
                    this._requestNotifyPermission();
                    this.playCheckChime();
                }
                this.render();
            });
        }

        const btnPopout = scope.querySelector('.qc-btn-popout');
        if (btnPopout && typeof window !== 'undefined') {
            btnPopout.addEventListener('click', () => {
                const url = `${window.location.pathname}?mode=companion`;
                window.open(url, 'LearningOS_Companion', 'width=420,height=780,resizable=yes,scrollbars=yes');
            });
        }

        const btnBackFull = scope.querySelector('.qc-btn-back-full');
        if (btnBackFull && typeof window !== 'undefined') {
            btnBackFull.addEventListener('click', () => {
                window.location.href = window.location.pathname || './index.html';
            });
        }

        const btnRefresh = scope.querySelector('.qc-btn-refresh');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => this.refresh());
        }

        const btnTimerToggle = scope.querySelector('.qc-btn-timer-toggle');
        if (btnTimerToggle) {
            btnTimerToggle.addEventListener('click', () => {
                if (this.timerRunning) this.pauseTimer();
                else this.startTimer();
            });
        }

        const btnPlus10 = scope.querySelector('.qc-btn-timer-plus10');
        if (btnPlus10) {
            btnPlus10.addEventListener('click', () => this.extendTimer(10));
        }

        const btnDoneNext = scope.querySelector('.qc-btn-complete-next');
        if (btnDoneNext) {
            btnDoneNext.addEventListener('click', () => {
                const active = this._findActiveItem();
                if (active) this._handleToggleItem(active.id, { advanceNext: true });
            });
        }

        const chainToggle = scope.querySelector('.qc-autochain-toggle');
        if (chainToggle) {
            chainToggle.addEventListener('change', (e) => {
                this.autoChain = Boolean(e.target.checked);
                this._savePref(LS_CHAIN_KEY, this.autoChain);
            });
        }

        const btnPlan3h = scope.querySelector('.qc-btn-plan-3h');
        if (btnPlan3h) {
            btnPlan3h.addEventListener('click', async () => {
                if (this.app && typeof this.app.scheduleDailyProgram180 === 'function') {
                    btnPlan3h.disabled = true;
                    await this.app.scheduleDailyProgram180();
                    await this.refresh();
                }
            });
        }

        scope.querySelectorAll('.qc-item-checkbox').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                this._handleToggleItem(id, { advanceNext: false });
            });
        });

        scope.querySelectorAll('.qc-item-main').forEach(el => {
            el.addEventListener('click', (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const item = this.items.find(i => i.id === id);
                if (item && !item.completed) {
                    this.selectedId = id;
                    this.timerRunning = false;
                    this.timerItemId = null;
                    this._syncTimerToItem(item);
                    this.render();
                }
            });
        });

        scope.querySelectorAll('.qc-item-play').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = e.currentTarget.getAttribute('data-id');
                const item = this.items.find(i => i.id === id);
                if (!item || item.completed) return;
                if (this.timerItemId === id && this.timerRunning) {
                    this.pauseTimer();
                } else {
                    this.selectedId = id;
                    this.timerRunning = false;
                    this.timerItemId = null;
                    this._syncTimerToItem(item, { autoStart: true });
                    this.render();
                }
            });
        });

        const addForm = scope.querySelector('.qc-quick-add');
        if (addForm) {
            addForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const titleInput = scope.querySelector('.qc-add-title');
                const timeInput = scope.querySelector('.qc-add-time');
                const durInput = scope.querySelector('.qc-add-duration');
                const title = titleInput ? titleInput.value.trim() : '';
                if (!title) return;
                const startTime = timeInput && timeInput.value ? timeInput.value.trim() : null;
                const duration = durInput ? parseInt(durInput.value, 10) || 25 : 25;

                if (this.app && typeof this.app.addQuickCompanionTask === 'function') {
                    await this.app.addQuickCompanionTask({ title, startTime, duration });
                    this.playCheckChime();
                    await this.refresh();
                }
            });
        }
    }
}
