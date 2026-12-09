import { escapeHtml } from '../utils/html.js';
import { Motion } from './motion.js';
import { ProgramEngine } from '../engines/ProgramEngine.js';

function addMonthsYmd(ymd, months) {
    const [y, m, d] = String(ymd || new Date().toISOString().slice(0, 10)).split('-').map(Number);
    const dt = new Date(y, (m - 1) + months, d);
    const pad = n => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

export class ProgramModals {
    constructor(app) {
        this.app = app;
    }

    _ensureHost(id) {
        if (typeof document === 'undefined') return null;
        let el = document.getElementById(id);
        if (el) el.remove();
        el = document.createElement('div');
        el.id = id;
        el.className = 'academic-modal-overlay';
        document.body.appendChild(el);
        return el;
    }

    openEditor(programToEdit = null) {
        const host = this._ensureHost('program-editor-modal');
        if (!host) return;

        const isEdit = Boolean(programToEdit && programToEdit.id);
        const pedaStr = this.app.getPedagogicalDate ? this.app.getPedagogicalDate() : new Date().toISOString().slice(0, 10);
        const defaultEnd = addMonthsYmd(pedaStr, 1);

        const sections = ProgramEngine.getSectionsCatalog();
        const initialObjectives = isEdit && Array.isArray(programToEdit.objectives)
            ? programToEdit.objectives.map(o => ({ ...o }))
            : [{
                id: '',
                title: '',
                section: 'academic_project',
                dailyMinutes: 30,
                deadline: defaultEnd,
                description: ''
            }];

        let rowsState = initialObjectives.map(o => ({ ...o }));

        const renderRows = () => {
            const listEl = host.querySelector('#prog-objectives-list');
            const summaryEl = host.querySelector('#prog-editor-summary');
            if (!listEl) return;

            if (rowsState.length === 0) {
                listEl.innerHTML = `<div class="prog-empty-rows">Aucun objectif pour l'instant. Clique sur « + Ajouter un objectif » ci-dessous.</div>`;
            } else {
                listEl.innerHTML = rowsState.map((row, idx) => `
                    <div class="prog-obj-row" data-row-index="${idx}">
                        <div class="prog-obj-row-head">
                            <span class="prog-obj-row-num">Objectif ${idx + 1}</span>
                            <button type="button" class="prog-obj-remove-btn" data-remove-idx="${idx}" title="Retirer cet objectif">&times;</button>
                        </div>
                        <div class="prog-obj-grid">
                            <div class="prog-field prog-field-wide">
                                <label>Titre de l'objectif *</label>
                                <input type="text" class="prog-input prog-obj-title" data-idx="${idx}" value="${escapeHtml(row.title || '')}" placeholder="Ex : Certification Python, Lire Clean Code, Espagnol A2...">
                            </div>
                            <div class="prog-field">
                                <label>Section cible (routage auto)</label>
                                <select class="prog-input prog-obj-section" data-idx="${idx}">
                                    ${sections.map(s => `<option value="${s.key}" ${row.section === s.key ? 'selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
                                </select>
                            </div>
                            <div class="prog-field">
                                <label>Min / jour (0 = jalon seul)</label>
                                <input type="number" min="0" max="480" step="5" class="prog-input prog-obj-minutes" data-idx="${idx}" value="${Number(row.dailyMinutes) || 0}">
                            </div>
                            <div class="prog-field">
                                <label>Échéance (optionnel)</label>
                                <input type="date" class="prog-input prog-obj-deadline" data-idx="${idx}" value="${escapeHtml(row.deadline || '')}">
                            </div>
                            <div class="prog-field prog-field-wide">
                                <label>Description ou jalons (optionnel)</label>
                                <input type="text" class="prog-input prog-obj-desc" data-idx="${idx}" value="${escapeHtml(row.description || '')}" placeholder="Ex : Terminer les 5 modules, pratiquer 3x/semaine...">
                            </div>
                        </div>
                    </div>
                `).join('');
            }

            if (summaryEl) {
                const totalMin = rowsState.reduce((acc, r) => acc + (Math.max(0, Number(r.dailyMinutes) || 0)), 0);
                const hrs = Math.floor(totalMin / 60);
                const rem = totalMin % 60;
                const durTxt = totalMin > 0 ? `${hrs > 0 ? `${hrs}h` : ''}${rem > 0 ? `${rem}m` : ''}/jour (${totalMin} min)` : 'Suivi par jalons / échéances';
                summaryEl.textContent = `${rowsState.length} objectif(s) • ${durTxt}`;
            }

            listEl.querySelectorAll('.prog-obj-title').forEach(inp => {
                inp.addEventListener('input', (e) => {
                    rowsState[Number(e.target.dataset.idx)].title = e.target.value;
                });
            });
            listEl.querySelectorAll('.prog-obj-section').forEach(sel => {
                sel.addEventListener('change', (e) => {
                    rowsState[Number(e.target.dataset.idx)].section = e.target.value;
                });
            });
            listEl.querySelectorAll('.prog-obj-minutes').forEach(inp => {
                inp.addEventListener('input', (e) => {
                    rowsState[Number(e.target.dataset.idx)].dailyMinutes = Math.max(0, Number(e.target.value) || 0);
                    const totalMin = rowsState.reduce((acc, r) => acc + (Number(r.dailyMinutes) || 0), 0);
                    const hrs = Math.floor(totalMin / 60);
                    const rem = totalMin % 60;
                    const durTxt = totalMin > 0 ? `${hrs > 0 ? `${hrs}h` : ''}${rem > 0 ? `${rem}m` : ''}/jour (${totalMin} min)` : 'Suivi par jalons / échéances';
                    if (summaryEl) summaryEl.textContent = `${rowsState.length} objectif(s) • ${durTxt}`;
                });
            });
            listEl.querySelectorAll('.prog-obj-deadline').forEach(inp => {
                inp.addEventListener('change', (e) => {
                    rowsState[Number(e.target.dataset.idx)].deadline = e.target.value || null;
                });
            });
            listEl.querySelectorAll('.prog-obj-desc').forEach(inp => {
                inp.addEventListener('input', (e) => {
                    rowsState[Number(e.target.dataset.idx)].description = e.target.value;
                });
            });
            listEl.querySelectorAll('.prog-obj-remove-btn').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    const idx = Number(e.currentTarget.dataset.removeIdx);
                    rowsState.splice(idx, 1);
                    renderRows();
                });
            });
        };

        host.innerHTML = `
            <div class="academic-modal-window prog-modal-window">
                <div class="academic-modal-header">
                    <h3 class="academic-modal-title">
                        <i class="bi bi-compass"></i>
                        <span>${isEdit ? 'Modifier le programme' : 'Créer un nouveau programme'}</span>
                    </h3>
                    <button type="button" id="prog-modal-close" class="academic-modal-close-btn" aria-label="Fermer">&times;</button>
                </div>
                <div class="academic-modal-body prog-modal-body">
                    <div class="prog-meta-grid">
                        <div class="prog-field prog-field-wide">
                            <label for="prog-title-input">Nom du programme *</label>
                            <input type="text" id="prog-title-input" class="prog-input" value="${escapeHtml(isEdit ? programToEdit.title : '')}" placeholder="Ex : Programme Janvier – Février 2027">
                        </div>
                        <div class="prog-field">
                            <label for="prog-start-input">Date de début</label>
                            <input type="date" id="prog-start-input" class="prog-input" value="${escapeHtml(isEdit ? programToEdit.startDate : pedaStr)}">
                        </div>
                        <div class="prog-field">
                            <label for="prog-end-input">Date de fin</label>
                            <input type="date" id="prog-end-input" class="prog-input" value="${escapeHtml(isEdit ? programToEdit.endDate : defaultEnd)}">
                        </div>
                        <div class="prog-field prog-field-wide">
                            <label for="prog-desc-input">Cap / description (optionnel)</label>
                            <input type="text" id="prog-desc-input" class="prog-input" value="${escapeHtml(isEdit ? (programToEdit.description || '') : '')}" placeholder="Ex : Consolidation L2 + portfolio + langue">
                        </div>
                    </div>

                    ${!isEdit ? `
                        <label class="prog-archive-prev-check">
                            <input type="checkbox" id="prog-archive-prev" checked>
                            <span>Archiver automatiquement le programme actif actuel (il restera consultable dans Archives)</span>
                        </label>
                    ` : ''}

                    <div class="prog-section-divider">
                        <span>Objectifs du programme (synchronisés avec École, Langues et Vie)</span>
                        <button type="button" id="prog-add-obj-btn" class="btn btn-outline btn-sm">
                            <i class="bi bi-plus-lg"></i> Ajouter un objectif
                        </button>
                    </div>

                    <div id="prog-objectives-list" class="prog-objectives-list"></div>
                </div>
                <div class="prog-modal-footer">
                    <span id="prog-editor-summary" class="prog-editor-summary"></span>
                    <div class="prog-footer-actions">
                        <button type="button" id="prog-cancel-btn" class="btn btn-outline">Annuler</button>
                        <button type="button" id="prog-save-btn" class="btn btn-primary">
                            <i class="bi bi-check2-circle"></i> Enregistrer & répartir
                        </button>
                    </div>
                </div>
            </div>
        `;

        Motion.modalOpen(host);
        renderRows();

        const closeModal = () => host.remove();
        host.querySelector('#prog-modal-close')?.addEventListener('click', closeModal);
        host.querySelector('#prog-cancel-btn')?.addEventListener('click', closeModal);
        host.addEventListener('click', (e) => {
            if (e.target === host) closeModal();
        });

        host.querySelector('#prog-add-obj-btn')?.addEventListener('click', () => {
            const endVal = host.querySelector('#prog-end-input')?.value || defaultEnd;
            rowsState.push({
                id: '',
                title: '',
                section: 'academic_project',
                dailyMinutes: 0,
                deadline: endVal,
                description: ''
            });
            renderRows();
        });

        host.querySelector('#prog-save-btn')?.addEventListener('click', async () => {
            const title = (host.querySelector('#prog-title-input')?.value || '').trim();
            const startDate = host.querySelector('#prog-start-input')?.value || pedaStr;
            const endDate = host.querySelector('#prog-end-input')?.value || startDate;
            const description = (host.querySelector('#prog-desc-input')?.value || '').trim();
            const archivePrev = !isEdit && Boolean(host.querySelector('#prog-archive-prev')?.checked);

            if (!title) {
                alert('Merci de donner un nom à ton programme.');
                return;
            }
            const cleanObjectives = rowsState
                .map(r => ({
                    ...r,
                    title: String(r.title || '').trim(),
                    dailyMinutes: Math.max(0, Number(r.dailyMinutes) || 0),
                    deadline: r.deadline || endDate
                }))
                .filter(r => r.title.length > 0);

            if (cleanObjectives.length === 0) {
                alert('Ajoute au moins un objectif avec un titre.');
                return;
            }

            const payload = {
                ...(isEdit ? { id: programToEdit.id, status: programToEdit.status } : {}),
                title,
                startDate,
                endDate,
                description,
                isDefaultSeed: isEdit ? Boolean(programToEdit.isDefaultSeed) : false,
                objectives: cleanObjectives
            };

            const saveBtn = host.querySelector('#prog-save-btn');
            if (saveBtn) saveBtn.disabled = true;
            try {
                await this.app.saveDynamicProgram(payload, { archivePrevious: archivePrev });
                closeModal();
            } catch (err) {
                if (saveBtn) saveBtn.disabled = false;
                alert('Erreur lors de la sauvegarde : ' + err.message);
            }
        });
    }

    openArchivesModal() {
        const host = this._ensureHost('program-archives-modal');
        if (!host) return;

        const state = this.app.state || {};
        const active = state.activeProgram || null;
        const archived = Array.isArray(state.archivedPrograms) ? state.archivedPrograms : [];

        const renderProgramCard = (prog, isActive) => {
            const objsHtml = (prog.objectives || []).map(o => `
                <div class="prog-arch-obj-item">
                    <span><i class="bi ${escapeHtml(o.icon || 'bi-bullseye')}"></i> <strong>${escapeHtml(o.title)}</strong> <small>(${escapeHtml(o.sectionShortLabel || o.routeLabel)})</small></span>
                    <span class="prog-arch-obj-badge">${escapeHtml(o.countLabel || `${o.progressPercent || 0}%`)}${o.dailyMinutes > 0 ? ` · ${o.dailyMinutes}m/j` : ''}</span>
                </div>
            `).join('');

            return `
                <div class="prog-arch-card ${isActive ? 'is-active' : ''}">
                    <div class="prog-arch-card-head">
                        <div>
                            <span class="prog-arch-status-pill ${isActive ? 'active' : 'archived'}">${isActive ? 'Actif' : 'Archivé'}</span>
                            <h4 class="prog-arch-title">${escapeHtml(prog.title)}</h4>
                            <p class="prog-arch-dates">${escapeHtml(prog.startDateLabel || prog.startDate)} → ${escapeHtml(prog.endDateLabel || prog.endDate)} · ${prog.totalDays || 0} jours · Progression moyenne : ${prog.avgCompletionPercent || 0}%</p>
                        </div>
                        <div class="prog-arch-actions">
                            ${isActive ? `
                                <button type="button" class="btn btn-outline btn-sm prog-btn-edit-active"><i class="bi bi-pencil"></i> Modifier</button>
                                <button type="button" class="btn btn-outline btn-sm prog-btn-archive-one" data-prog-id="${escapeHtml(prog.id)}"><i class="bi bi-archive"></i> Archiver</button>
                            ` : `
                                <button type="button" class="btn btn-primary btn-sm prog-btn-activate-one" data-prog-id="${escapeHtml(prog.id)}"><i class="bi bi-arrow-counterclockwise"></i> Réactiver</button>
                                <button type="button" class="btn btn-outline btn-sm prog-btn-dup-one" data-prog-id="${escapeHtml(prog.id)}"><i class="bi bi-copy"></i> Dupliquer</button>
                            `}
                        </div>
                    </div>
                    <div class="prog-arch-obj-list">${objsHtml || '<em>Aucun objectif</em>'}</div>
                </div>
            `;
        };

        host.innerHTML = `
            <div class="academic-modal-window prog-modal-window">
                <div class="academic-modal-header">
                    <h3 class="academic-modal-title"><i class="bi bi-archive"></i> <span>Programmes & Archives (${archived.length})</span></h3>
                    <button type="button" id="prog-arch-close" class="academic-modal-close-btn" aria-label="Fermer">&times;</button>
                </div>
                <div class="academic-modal-body prog-modal-body">
                    ${active ? renderProgramCard(active, true) : '<p class="prog-empty-rows">Aucun programme actif actuellement.</p>'}
                    <div class="prog-section-divider"><span>Programmes archivés (${archived.length})</span></div>
                    ${archived.length > 0
                        ? archived.map(p => renderProgramCard(p, false)).join('')
                        : '<p class="prog-empty-rows">Aucun programme archivé pour le moment. Lorsque tu créeras un nouveau programme, l’ancien sera conservé ici.</p>'}
                </div>
                <div class="prog-modal-footer">
                    <span></span>
                    <div class="prog-footer-actions">
                        <button type="button" id="prog-arch-new-btn" class="btn btn-primary"><i class="bi bi-plus-lg"></i> Nouveau programme</button>
                        <button type="button" id="prog-arch-done-btn" class="btn btn-outline">Fermer</button>
                    </div>
                </div>
            </div>
        `;

        Motion.modalOpen(host);
        const closeModal = () => host.remove();
        host.querySelector('#prog-arch-close')?.addEventListener('click', closeModal);
        host.querySelector('#prog-arch-done-btn')?.addEventListener('click', closeModal);
        host.addEventListener('click', (e) => {
            if (e.target === host) closeModal();
        });

        host.querySelector('#prog-arch-new-btn')?.addEventListener('click', () => {
            closeModal();
            this.openEditor(null);
        });

        host.querySelector('.prog-btn-edit-active')?.addEventListener('click', () => {
            closeModal();
            if (active) this.openEditor(active);
        });

        host.querySelectorAll('.prog-btn-archive-one').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.dataset.progId;
                await this.app.archiveProgramById(id);
                closeModal();
            });
        });

        host.querySelectorAll('.prog-btn-activate-one').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.dataset.progId;
                await this.app.activateProgramById(id);
                closeModal();
            });
        });

        host.querySelectorAll('.prog-btn-dup-one').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.currentTarget.dataset.progId;
                const found = archived.find(p => p.id === id);
                closeModal();
                if (found) {
                    const pedaStr = this.app.getPedagogicalDate ? this.app.getPedagogicalDate() : new Date().toISOString().slice(0, 10);
                    this.openEditor({
                        title: `${found.title} (suite)`,
                        startDate: pedaStr,
                        endDate: addMonthsYmd(pedaStr, 1),
                        description: found.description || '',
                        objectives: (found.objectives || []).map(o => ({
                            title: o.title,
                            section: o.section,
                            dailyMinutes: o.dailyMinutes,
                            deadline: addMonthsYmd(pedaStr, 1),
                            description: o.description
                        }))
                    });
                }
            });
        });
    }
}
