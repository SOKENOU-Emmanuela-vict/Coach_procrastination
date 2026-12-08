import { escapeHtml } from '../utils/html.js';
import { sanitizeUrl } from '../utils/security.js';
import { DocumentsModal } from './DocumentsModal.js';
import { Project } from '../models/Project.js';
import { Motion } from './motion.js';

export class AcademicView {
    constructor(containerId, app) {
        this.container = typeof containerId === 'string' && typeof document !== 'undefined'
            ? document.getElementById(containerId)
            : (containerId || (typeof document !== 'undefined' ? document.getElementById('view-container') : null));
        this.app = app;
        this.selectedBlock = 0;
        try {
            if (typeof localStorage !== 'undefined') {
                const saved = localStorage.getItem('academic_selected_block');
                if (saved !== null && saved !== undefined) {
                    this.selectedBlock = parseInt(saved, 10) || 0;
                }
            }
        } catch (_) {}
    }
    
    render(state) {
        if (!this.container) return;
        if (typeof document !== 'undefined' && document.body && typeof document.body.setAttribute === 'function') {
            document.body.setAttribute('data-univers', 'ecole');
        }

        const blocks = [
            { id: 0, title: "L2 IA 2026-2027", icon: '<i class="bi bi-mortarboard"></i>' },
            { id: 1, title: "Projets & Stages", icon: '<i class="bi bi-briefcase"></i>' },
            { id: 2, title: "Certifications & Formations", icon: '<i class="bi bi-patch-check"></i>' }
        ];

        const allSubjects = state.academicSubjects || [];
        const allSemesters = state.academicSemesters || [];
        const allAssessments = state.academicAssessments || [];
        const allGrades = state.academicGrades || [];
        const allProjects = state.projects || [];
        const allCertifications = state.certifications || [];

        // Build list of semesters to display
        let semestersToDisplay = [];
        if (allSemesters.length > 0) {
            semestersToDisplay = allSemesters.map(s => ({
                id: s.id,
                name: s.name || s.id,
                subjects: allSubjects.filter(sub => sub.semesterId === s.id)
            }));
            // Catch any subject not in defined semesters
            const knownSemIds = new Set(allSemesters.map(s => s.id));
            const orphanSubjects = allSubjects.filter(sub => !knownSemIds.has(sub.semesterId));
            if (orphanSubjects.length > 0) {
                semestersToDisplay.push({
                    id: 'sem_other',
                    name: 'Autres Matières',
                    subjects: orphanSubjects
                });
            }
        } else if (allSubjects.length > 0) {
            // Group by distinct semesterId
            const uniqueSemIds = [...new Set(allSubjects.map(s => s.semesterId || 'sem_default'))];
            semestersToDisplay = uniqueSemIds.map(semId => {
                let semName = semId;
                if (semId === 'sem_s3_26') semName = 'Semestre 3 (S3)';
                else if (semId === 'sem_s4_27') semName = 'Semestre 4 (S4)';
                else if (semId === 'sem_default') semName = 'Matières générales';
                return {
                    id: semId,
                    name: semName,
                    subjects: allSubjects.filter(s => (s.semesterId || 'sem_default') === semId)
                };
            });
        }

        const renderSubjectCard = (sub) => {
            const subAssessments = allAssessments.filter(a => a.subjectId === sub.id);
            const hasGrade = sub.grade !== null && sub.grade !== undefined;
            return `
            <article class="academic-subject-card">
                <!-- Edit & Delete buttons -->
                <div class="academic-card-tools">
                    <button class="academic-btn-icon btn-edit-item" data-id="${sub.id}" data-type="subject" title="Modifier la matière">
                        <i class="bi bi-pencil-square"></i>
                    </button>
                    <button class="academic-btn-icon danger btn-delete-item" data-id="${sub.id}" data-type="subject" title="Supprimer la matière">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
                
                <div>
                    <span class="academic-subject-meta">${escapeHtml(sub.code || '')} • ${sub.cect || 0} CECT</span>
                    <h4 class="academic-subject-title">${escapeHtml(sub.name || '')}</h4>
                </div>
                
                <!-- Central Grade / ADD / EDIT / DELETE NOTE -->
                <div class="academic-grade-area">
                    ${hasGrade ? `
                        <div class="academic-grade-display">
                            <span class="academic-grade-value">${sub.grade} <span class="academic-semester-cect">/ 20</span></span>
                            <button class="academic-btn-icon btn-edit-grade" data-subject-id="${sub.id}" data-grade="${sub.grade}" title="Modifier la note">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button class="academic-btn-icon danger btn-delete-grade" data-subject-id="${sub.id}" title="Supprimer la note">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    ` : `
                        <button class="btn btn-primary btn-sm btn-add-grade" data-id="${sub.id}">
                            <i class="bi bi-plus-circle"></i> + NOTE
                        </button>
                    `}
                </div>
                
                <!-- Action Buttons Grid -->
                <div class="academic-subject-actions">
                    <button class="academic-action-btn btn-action-subject" data-action="documents" data-id="${sub.id}" title="Documents de cette matière">
                        <i class="bi bi-file-earmark-text"></i>
                        <span>Documents</span>
                    </button>
                    <button class="academic-action-btn btn-action-subject" data-action="notebook" data-id="${sub.id}">
                        <i class="bi bi-robot"></i>
                        <span>Notebook LM</span>
                    </button>
                    <button class="academic-action-btn btn-action-subject" data-action="epreuves" data-id="${sub.id}">
                        <i class="bi bi-ui-checks"></i>
                        <span>Épreuves (${subAssessments.length})</span>
                    </button>
                </div>
            </article>
            `;
        };

        const renderEmptyState = () => `
            <div id="academic-empty-state" class="academic-empty-container">
                <div class="academic-empty-icon"><i class="bi bi-mortarboard"></i></div>
                <h3 class="academic-empty-title">Ton cursus est vide</h3>
                <p class="academic-empty-desc">
                    Commence par ajouter tes matières et semestres, ou charge le programme officiel à titre d'exemple.
                </p>
                <div class="academic-empty-actions">
                    <button id="btn-empty-add-subject" class="btn btn-primary btn-open-modal" data-type="subject">
                        <i class="bi bi-plus-circle"></i> Ajouter ta première matière
                    </button>
                    <button id="btn-empty-import-example" class="btn btn-outline">
                        <i class="bi bi-download"></i> Exemple
                    </button>
                </div>
            </div>
        `;

        const renderSemestersList = () => {
            if (semestersToDisplay.length === 0) {
                return renderEmptyState();
            }
            return semestersToDisplay.map(sem => {
                const totalCect = sem.subjects.reduce((acc, sub) => acc + (sub.cect || 0), 0);
                return `
                <section class="academic-semester-section">
                    <header class="academic-semester-header">
                        <h3 class="academic-semester-title">
                            <span>${escapeHtml(sem.name)}</span>
                            <span class="academic-semester-cect">— ${totalCect} CECT</span>
                        </h3>
                        <div class="academic-header-actions">
                            <button class="btn btn-sm btn-outline btn-add-subject-to-sem" data-semester-id="${sem.id}" title="Ajouter une matière dans ce semestre">
                                + Matière
                            </button>
                            <button class="academic-btn-icon btn-edit-semester" data-id="${sem.id}" data-name="${escapeHtml(sem.name)}" title="Modifier le semestre">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button class="academic-btn-icon danger btn-delete-semester" data-id="${sem.id}" title="Supprimer le semestre">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </header>
                    <div class="academic-subjects-grid">
                        ${sem.subjects.length > 0 ? sem.subjects.map(renderSubjectCard).join('') : '<p class="academic-empty-desc">Aucune matière dans ce semestre.</p>'}
                    </div>
                </section>
                `;
            }).join('');
        };

        const renderProjectsAndStages = () => {
            if (allProjects.length === 0) {
                return `
                <div id="projects-empty-state" class="academic-empty-container">
                    <div class="academic-empty-icon"><i class="bi bi-folder2-open"></i></div>
                    <h3 class="academic-empty-title">Aucun projet ou stage</h3>
                    <p class="academic-empty-desc">
                        Crée un projet personnel ou ajoute un stage pour suivre tes étapes, durées et objectifs en toute autonomie.
                    </p>
                    <div class="academic-empty-actions">
                        <button id="btn-empty-add-project" class="btn btn-primary btn-sm">
                            <i class="bi bi-plus-circle"></i> + Nouveau Projet
                        </button>
                        <button id="btn-empty-add-stage" class="btn btn-secondary btn-sm">
                            <i class="bi bi-briefcase"></i> + Nouveau Stage
                        </button>
                    </div>
                </div>
                `;
            }

            return `
            <div class="academic-subjects-grid">
                ${allProjects.map(p => {
                    const isStage = p.type === 'stage' || (p.location && p.location.trim().length > 0);
                    const typeLabel = isStage ? 'Stage' : 'Projet';
                    const typeIcon = isStage ? 'bi-briefcase' : 'bi-kanban';
                    const statusLabel = p.status === 'completed' ? 'Terminé' : (p.status === 'paused' ? 'En pause' : 'En cours');
                    const tasks = p.tasks || p.steps || [];
                    const doneTasksCount = tasks.filter(t => t.status === 'done' || t.completed === true).length;
                    const progress = tasks.length > 0 ? Math.round((doneTasksCount / tasks.length) * 100) : (p.progress || 0);

                    return `
                    <article class="academic-subject-card project-card" data-project-id="${p.id}">
                        <div class="academic-card-tools">
                            <button class="academic-btn-icon btn-edit-project" data-id="${p.id}" title="Modifier">
                                <i class="bi bi-pencil-square"></i>
                            </button>
                            <button class="academic-btn-icon danger btn-delete-project" data-id="${p.id}" title="Supprimer">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>

                        <div>
                            <span class="academic-subject-meta">
                                <i class="bi ${typeIcon}"></i> ${typeLabel} • <span class="academic-assessment-badge">${statusLabel}</span>
                            </span>
                            <h4 class="academic-subject-title">${escapeHtml(p.title || 'Sans titre')}</h4>
                            ${(() => {
                                const chosen = (p.ideationStudies || []).find(i => i.chosen);
                                if (chosen) {
                                    return `
                                    <div class="project-chosen-idea-banner" style="margin-top:0.5rem; margin-bottom:0.5rem; padding:0.45rem 0.75rem; background:rgba(16, 185, 129, 0.12); border-left:4px solid #10b981; border-radius:6px; font-size:0.82rem; color:#047857; font-weight:600; display:flex; align-items:center; gap:8px;">
                                        <i class="bi bi-check-circle-fill" style="color:#10b981; font-size:1rem;"></i>
                                        <span>Projet validé : ${escapeHtml(chosen.title)}</span>
                                    </div>
                                    `;
                                }
                                return '';
                            })()}
                        </div>

                        <!-- Métadonnées autonomes : Dates, Durée, Lieu -->
                        <div class="project-autonomous-meta">
                            ${(p.startDate || p.endDate || p.targetDate) ? `
                                <div class="project-meta-row">
                                    <i class="bi bi-calendar-event"></i>
                                    <span>${p.startDate ? escapeHtml(p.startDate) : 'Début'} → ${escapeHtml(p.endDate || p.targetDate || 'Non fixée')}</span>
                                </div>
                            ` : ''}
                            ${p.duration ? `
                                <div class="project-meta-row">
                                    <i class="bi bi-clock-history"></i>
                                    <span>${escapeHtml(p.duration)}</span>
                                </div>
                            ` : ''}
                            ${p.location ? `
                                <div class="project-meta-row">
                                    <i class="bi bi-geo-alt"></i>
                                    <span>${escapeHtml(p.location)}</span>
                                </div>
                            ` : ''}
                        </div>

                        <!-- Notes libres -->
                        ${(p.notes || p.description) ? `
                            <div class="project-free-notes">
                                <p>${escapeHtml(p.notes || p.description)}</p>
                            </div>
                        ` : ''}
                        ${p.resourceUrl && sanitizeUrl(p.resourceUrl) ? `
                            <div style="margin:0.5rem 0 0.75rem 0;">
                                <a href="${escapeHtml(sanitizeUrl(p.resourceUrl))}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" style="display:inline-flex; align-items:center; gap:0.4rem; text-decoration:none;">
                                    <i class="bi bi-cpu"></i> Ouvrir l'atelier interactif Arduino 3D (IoT)
                                </a>
                            </div>
                        ` : ''}

                        <!-- Section Étapes autonomes -->
                        <div class="project-steps-section">
                            <div class="project-steps-header">
                                <span class="academic-subject-meta">Étapes (${doneTasksCount}/${tasks.length}) • ${progress}%</span>
                            </div>
                            <div class="project-progress-bar-bg">
                                <div class="project-progress-bar-fill" style="width: ${progress}%;"></div>
                            </div>
                            <div class="project-steps-list">
                                ${tasks.map(t => {
                                    const isDone = t.status === 'done' || t.completed === true;
                                    return `
                                    <div class="project-step-item ${isDone ? 'done' : ''}">
                                        <label class="project-step-label">
                                            <input type="checkbox" class="step-toggle-checkbox" data-project-id="${p.id}" data-step-id="${t.id}" ${isDone ? 'checked' : ''}>
                                            <span class="project-step-text">${escapeHtml(t.title || '')}</span>
                                        </label>
                                        <button class="academic-btn-icon danger btn-delete-step" data-project-id="${p.id}" data-step-id="${t.id}" title="Supprimer l'étape">
                                            <i class="bi bi-x"></i>
                                        </button>
                                    </div>
                                    `;
                                }).join('')}
                            </div>
                            <form class="form-add-step" data-project-id="${p.id}">
                                <input type="text" class="input-step-title form-input" placeholder="+ Ajouter une étape..." required>
                                <button type="submit" class="btn btn-outline btn-sm">Ajouter</button>
                            </form>
                        </div>

                        <!-- Phase 1 : Étude comparative des 3 problèmes (18-21 nov) -->
                        ${(p.ideationStudies && p.ideationStudies.length > 0) ? `
                        <div class="project-ideation-section" style="margin-top:1rem; padding-top:1rem; border-top:1px solid var(--border-color, #e5e7eb);">
                            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.5rem;">
                                <h5 style="font-size:0.9rem; font-weight:700; color:var(--text-primary); margin:0;">
                                    <i class="bi bi-lightbulb-fill" style="color:#f59e0b;"></i> Phase 1 : Comparatif des 3 Problèmes (18–21 nov)
                                </h5>
                                <span class="badge badge-info" style="font-size:0.75rem;">1 Idée à choisir</span>
                            </div>
                            <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.75rem;">
                                Analyse rigoureuse de 3 problèmes réels au Bénin / Afrique avant sélection et spécification de l'architecture.
                            </p>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:0.75rem;">
                                ${p.ideationStudies.map(idea => `
                                    <div class="ideation-card p-3" style="background:var(--bg-surface-alt, #f8f9fa); border-radius:8px; border:2px solid ${idea.chosen ? '#10b981' : 'var(--border-color, #e5e7eb)'}; padding:0.85rem;">
                                        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:0.5rem;">
                                            <strong style="font-size:0.85rem; color:var(--text-primary);">${escapeHtml(idea.title)}</strong>
                                            ${idea.chosen ? '<span class="badge badge-success" style="font-size:0.7rem;">✓ Retenu</span>' : ''}
                                        </div>
                                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.4rem;">
                                            <strong>Problème :</strong> ${escapeHtml(idea.problem)}
                                        </div>
                                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.4rem;">
                                            <strong>Solutions existantes :</strong> ${escapeHtml(idea.existingSolutions)}
                                        </div>
                                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.4rem;">
                                            <strong>Innovation réelle :</strong> ${escapeHtml(idea.innovation)}
                                        </div>
                                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.4rem;">
                                            <strong>Coût & Faisabilité :</strong> ${escapeHtml(idea.feasibilityCost)}
                                        </div>
                                        <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.5rem;">
                                            <strong>Cible :</strong> ${escapeHtml(idea.targetUsers)}
                                        </div>
                                        <button type="button" class="btn btn-sm ${idea.chosen ? 'btn-success' : 'btn-outline'} btn-select-idea w-100" data-project-id="${p.id}" data-idea-id="${idea.id}" style="width:100%; font-size:0.75rem;">
                                            ${idea.chosen ? '✓ Idée choisie pour le prototype' : 'Sélectionner cette idée'}
                                        </button>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                        ` : ''}
                    </article>
                    `;
                }).join('')}
            </div>
            `;
        };

        const renderCertifications = () => {
            const certs = state.certifications || allCertifications;
            return `
            <div class="academic-certifications-wrapper">
                <div class="d-flex justify-between align-center mb-3" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1rem;">
                    <div>
                        <p style="font-size:0.9rem; color:var(--text-secondary); margin:0;">
                            Suivi des formations obligatoires et complémentaires du programme intensif (50 min/jour).
                        </p>
                        <a href="https://learn-arduino-red.vercel.app/fr/#board" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:0.35rem; margin-top:0.35rem; font-size:0.82rem; font-weight:600; color:var(--accent-primary); text-decoration:none;">
                            <i class="bi bi-cpu"></i> Pratique IoT sans matériel : Simulateur & Leçons Arduino 3D &rarr;
                        </a>
                    </div>
                    <button type="button" id="btn-add-certification" class="btn btn-primary btn-sm">
                        <i class="bi bi-plus-lg"></i> Ajouter une formation
                    </button>
                </div>
                <div class="academic-subjects-grid">
                    ${certs.map(c => {
                        const isDone = c.status === 'completed' || c.status === 'verified';
                        const statusBadge = isDone 
                            ? '<span class="badge badge-success">Validé</span>' 
                            : (c.progress > 0 ? '<span class="badge badge-warning">En cours</span>' : (c.status === 'optional' ? '<span class="badge badge-secondary">Facultatif</span>' : '<span class="badge badge-secondary">À démarrer</span>'));
                        const typeBadge = String(c.type || '').includes('Pro') ? '<span class="badge badge-danger">Certif Pro</span>' : (String(c.type || '').includes('Badge') ? '<span class="badge badge-info">Badge numérique</span>' : '<span class="badge badge-primary">Certificat</span>');
                        return `
                        <article class="academic-subject-card cert-card" data-cert-id="${escapeHtml(c.id)}">
                            <div class="academic-card-tools">
                                <button class="academic-btn-icon btn-edit-cert" data-id="${escapeHtml(c.id)}" title="Modifier">
                                    <i class="bi bi-pencil-square"></i>
                                </button>
                                <button class="academic-btn-icon danger btn-delete-cert" data-id="${escapeHtml(c.id)}" title="Supprimer">
                                    <i class="bi bi-trash"></i>
                                </button>
                            </div>
                            <div>
                                <span class="academic-subject-meta">
                                    ${typeBadge} • <span class="text-muted">${escapeHtml(c.provider || '')}</span>
                                </span>
                                <h4 class="academic-subject-title" style="margin-top:0.3rem;">${escapeHtml(c.title)}</h4>
                                <div style="font-size:0.8rem; color:var(--accent-primary); font-weight:600;"><i class="bi bi-diagram-3"></i> ${escapeHtml(c.domain || 'Tech')}</div>
                            </div>

                            <div class="project-steps-section" style="margin-top:0.75rem;">
                                <div class="project-steps-header" style="display:flex; justify-content:space-between; font-size:0.8rem; margin-bottom:0.25rem;">
                                    <span class="academic-subject-meta">Progression (${c.completedModules || 0}/${c.totalModules || 1} modules) • ${c.progress || 0}%</span>
                                    ${statusBadge}
                                </div>
                                <div class="project-progress-bar-bg" style="background:var(--border-subtle, #e5e7eb); height:6px; border-radius:3px; overflow:hidden;">
                                    <div class="project-progress-bar-fill" style="width: ${c.progress || 0}%; background:var(--accent-primary, #6366f1); height:100%;"></div>
                                </div>
                            </div>

                            <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:0.5rem;">
                                <div><i class="bi bi-card-checklist"></i> <strong>Évaluations :</strong> ${escapeHtml(c.evaluations || 'Non spécifié')}</div>
                                ${c.notes ? `<div style="margin-top:0.25rem;"><i class="bi bi-info-circle"></i> ${escapeHtml(c.notes)}</div>` : ''}
                                ${c.justification ? `<div style="margin-top:0.25rem; color:#10b981;"><i class="bi bi-award"></i> <strong>Justificatif :</strong> ${escapeHtml(c.justification)}</div>` : ''}
                            </div>

                            <div style="display:flex; gap:0.5rem; margin-top:0.85rem; padding-top:0.6rem; border-top:1px solid var(--border-color, #e5e7eb);">
                                ${c.url ? `
                                <a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm flex-1" style="flex:1; text-align:center; text-decoration:none; font-size:0.75rem; padding:0.25rem 0.5rem;">
                                    <i class="bi bi-box-arrow-up-right"></i> Accéder au cours
                                </a>` : ''}
                                <button type="button" class="btn btn-secondary btn-sm btn-quick-module-cert" data-id="${escapeHtml(c.id)}" style="font-size:0.75rem; padding:0.25rem 0.5rem;" title="Valider un module (+1)">
                                    +1 Module
                                </button>
                            </div>
                        </article>
                        `;
                    }).join('')}
                </div>
            </div>
            `;
        };

        const isBlockProjects = this.selectedBlock === 1;
        const isBlockCerts = this.selectedBlock === 2;

        let dynamicContent = renderSemestersList();
        let sectionTitle = `Détails du ${escapeHtml(blocks[this.selectedBlock]?.title || '')}`;
        let sectionIcon = 'bi-journal-bookmark';

        if (isBlockProjects) {
            dynamicContent = renderProjectsAndStages();
            sectionTitle = 'Mes Projets & Stages';
            sectionIcon = 'bi-briefcase';
        } else if (isBlockCerts) {
            dynamicContent = renderCertifications();
            sectionTitle = 'Certifications & Formations (Programme Nov–Déc)';
            sectionIcon = 'bi-patch-check';
        }

        let html = `
<div class="bureau" data-univers="ecole">
    <!-- SIDEBAR -->
    <aside class="bureau-sidebar">
        <div class="bureau-brand">
            <div class="bureau-brand-icon">
                <i class="bi bi-book"></i>
            </div>
            <span>Learning OS</span>
        </div>
        
        <nav class="bureau-nav">
            <div class="bureau-nav-item" data-view="desktop">
                <i class="bi bi-house-door"></i> <span>Bureau</span>
            </div>
            <div class="bureau-nav-item" data-view="planning">
                <i class="bi bi-calendar3"></i> <span>Planning</span>
            </div>
            <div class="bureau-nav-item active" data-view="academic">
                <i class="bi bi-mortarboard"></i> <span>École</span>
            </div>
            <div class="bureau-nav-item" data-view="languages">
                <i class="bi bi-globe"></i> <span>Langues</span>
            </div>
            <div class="bureau-nav-item" data-view="life">
                <i class="bi bi-heart"></i> <span>Vie</span>
            </div>
            <div class="bureau-nav-item" data-view="chat">
                <i class="bi bi-robot"></i> <span>Coach</span>
            </div>
        </nav>
    </aside>

    <!-- MAIN CONTENT -->
    <main class="bureau-content">
        <div>
            <header class="academic-topbar">
                <h1 class="academic-title">${isBlockProjects ? 'PROJETS & STAGES' : 'CURSUS ACADÉMIQUE'}</h1>
                <div class="academic-header-actions">
                    ${isBlockProjects ? `
                        <button type="button" id="btn-add-project" class="btn btn-primary btn-sm">
                            <i class="bi bi-plus-circle"></i> + Projet
                        </button>
                        <button type="button" id="btn-add-stage" class="btn btn-secondary btn-sm">
                            <i class="bi bi-briefcase"></i> + Stage
                        </button>
                    ` : `
                        <button type="button" id="btn-open-documents" class="btn btn-secondary btn-sm" title="Gérer mes documents et cours">
                            <i class="bi bi-file-earmark-text"></i> Documents
                        </button>
                        <button type="button" id="btn-clear-example" class="btn btn-outline btn-sm" title="Effacer les données d'exemple du cursus">
                            <i class="bi bi-trash"></i> Effacer les données d'exemple
                        </button>
                        <button type="button" id="btn-import-example" class="btn btn-secondary btn-sm" title="Importer le programme type (Exemple)">
                            <i class="bi bi-download"></i> Exemple
                        </button>
                        <button type="button" id="btn-add-semester" class="btn btn-secondary btn-sm">
                            <i class="bi bi-folder-plus"></i> + Semestre
                        </button>
                        <button type="button" id="btn-add-subject-top" class="btn btn-primary btn-sm">
                            <i class="bi bi-plus-circle"></i> + Matière
                        </button>
                    `}
                </div>
            </header>
            
            <div class="academic-blocks-row">
                ${blocks.map(b => `
                    <div class="academic-block-tab ${this.selectedBlock === b.id ? 'active' : ''}" data-id="${b.id}">
                        <div class="academic-block-icon">${b.icon}</div>
                        <div>
                            <h3 class="academic-block-title">${b.title}</h3>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>

        <div>
            <div class="academic-section-subhead">
                <h2 class="academic-semester-title">
                    <i class="bi ${sectionIcon}"></i>
                    <span>${sectionTitle}</span>
                </h2>
                <div id="btn-profile" class="bureau-profile-btn" role="button" tabindex="0" title="Mon profil">
                    ${state.userProfile?.avatarPhoto ? `<img src="${escapeHtml(state.userProfile.avatarPhoto)}" class="bureau-avatar-img" alt="Avatar">` : escapeHtml((state.userProfile?.name || 'É').charAt(0).toUpperCase())}
                </div>
            </div>

            <!-- Contenu dynamique : Cursus, Projets ou Certifications -->
            <div>
                ${dynamicContent}
            </div>
        </div>
    </main>
</div>

<!-- MODAL ACADEMIQUE (Semestres, Épreuves, Projets, Stages) -->
<div id="academic-modal" class="academic-modal-overlay hidden">
    <div class="academic-modal-window">
        <div class="academic-modal-header">
            <h3 id="academic-modal-title" class="academic-modal-title">Titre</h3>
            <button id="academic-modal-close" class="academic-modal-close-btn" aria-label="Fermer">&times;</button>
        </div>
        <div id="academic-modal-content" class="academic-modal-body">
            <!-- Contenu dynamique -->
        </div>
    </div>
</div>
        `;
        
        this.container.innerHTML = html;
        this.attachEvents();
    }

    attachEvents() {
        if (!this.container) return;

        // Navigation
        this.container.querySelectorAll('.bureau-nav-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const viewName = e.currentTarget.getAttribute('data-view');
                if (viewName && this.app.renderView) {
                    this.app.renderView(viewName);
                }
            });
        });

        this.container.querySelectorAll('.academic-block-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                const id = parseInt(e.currentTarget.getAttribute('data-id'), 10);
                this.selectedBlock = id;
                try {
                    if (typeof localStorage !== 'undefined') {
                        localStorage.setItem('academic_selected_block', String(id));
                    }
                } catch (_) {}
                this.render(this.app.state);
            });
        });

        const btnProfile = this.container.querySelector('#btn-profile');
        if (btnProfile) {
            btnProfile.addEventListener('click', () => {
                if (this.app.openProfileModal) this.app.openProfileModal(); else if (this.app.renderView) this.app.renderView('desktop');
            });
        }

        const modal = this.container.querySelector('#academic-modal');
        const modalTitle = this.container.querySelector('#academic-modal-title');
        const modalContent = this.container.querySelector('#academic-modal-content');
        const btnClose = this.container.querySelector('#academic-modal-close');

        const closeModal = () => { if (modal) modal.classList.add('hidden'); };
        if (btnClose) btnClose.addEventListener('click', closeModal);
        if (modal) modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        const openModal = (title, contentHtml) => {
            if (!modal) return;
            modalTitle.innerHTML = title;
            modalContent.innerHTML = contentHtml;
            modal.classList.remove('hidden');
        };

        // --- GESTION DES PROJETS ET DES STAGES (BLOC 1) ---
        const openProjectForm = (item = null, defaultType = 'project') => {
            const isEdit = !!(item && item.id);
            const itemType = item ? (item.type || (item.location ? 'stage' : 'project')) : defaultType;
            const itemStatus = item?.status || 'active';
            const modalTitleText = isEdit
                ? (itemType === 'stage' ? 'Modifier le stage' : 'Modifier le projet')
                : (defaultType === 'stage' ? 'Nouveau stage' : 'Nouveau projet');

            openModal(
                `<i class="bi ${itemType === 'stage' ? 'bi-briefcase' : 'bi-kanban'}"></i> <span>${modalTitleText}</span>`,
                `
                <form id="form-project-stage" class="academic-form">
                    <div class="form-group">
                        <label class="form-label" for="proj-type-input">Type</label>
                        <select id="proj-type-input" class="form-select">
                            <option value="project" ${itemType === 'project' ? 'selected' : ''}>Projet</option>
                            <option value="stage" ${itemType === 'stage' ? 'selected' : ''}>Stage</option>
                        </select>
                    </div>

                    <div class="form-group">
                        <label class="form-label" for="proj-title-input">Titre / Intitulé *</label>
                        <input type="text" id="proj-title-input" required value="${escapeHtml(item?.title || '')}" placeholder="Ex: Refonte Portfolio, Stage Data Analyst..." class="form-input">
                    </div>

                    <div class="academic-form-grid">
                        <div class="form-group">
                            <label class="form-label" for="proj-status-input">Statut</label>
                            <select id="proj-status-input" class="form-select">
                                <option value="active" ${itemStatus === 'active' ? 'selected' : ''}>En cours</option>
                                <option value="paused" ${itemStatus === 'paused' ? 'selected' : ''}>En pause</option>
                                <option value="completed" ${itemStatus === 'completed' ? 'selected' : ''}>Terminé</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label" for="proj-duration-input">Durée estimée</label>
                            <input type="text" id="proj-duration-input" value="${escapeHtml(item?.duration || '')}" placeholder="Ex: 3 mois, 35h/semaine..." class="form-input">
                        </div>
                    </div>

                    <div class="academic-form-grid">
                        <div class="form-group">
                            <label class="form-label" for="proj-start-input">Date de début</label>
                            <input type="date" id="proj-start-input" value="${escapeHtml(item?.startDate || '')}" class="form-input">
                        </div>
                        <div class="form-group">
                            <label class="form-label" for="proj-end-input">Date de fin / Échéance</label>
                            <input type="date" id="proj-end-input" value="${escapeHtml(item?.endDate || item?.targetDate || '')}" class="form-input">
                        </div>
                    </div>

                    <div class="form-group">
                        <label class="form-label" for="proj-location-input">Lieu (stage / entreprise / télétravail)</label>
                        <input type="text" id="proj-location-input" value="${escapeHtml(item?.location || '')}" placeholder="Ex: Paris, Télétravail, Lyon..." class="form-input">
                    </div>

                    <div class="form-group">
                        <label class="form-label" for="proj-notes-input">Notes libres</label>
                        <textarea id="proj-notes-input" rows="3" class="form-input" placeholder="Objectifs, contacts, remarques...">${escapeHtml(item?.notes || item?.description || '')}</textarea>
                    </div>

                    <div class="academic-form-actions">
                        <button type="button" id="btn-cancel-project" class="btn btn-secondary btn-sm">Annuler</button>
                        <button type="submit" class="btn btn-primary btn-sm">Sauvegarder</button>
                    </div>
                </form>
                `
            );

            modalContent.querySelector('#btn-cancel-project')?.addEventListener('click', closeModal);
            modalContent.querySelector('#form-project-stage')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const type = modalContent.querySelector('#proj-type-input').value;
                const title = modalContent.querySelector('#proj-title-input').value.trim();
                const status = modalContent.querySelector('#proj-status-input').value;
                const duration = modalContent.querySelector('#proj-duration-input').value.trim();
                const startDate = modalContent.querySelector('#proj-start-input').value || null;
                const endDate = modalContent.querySelector('#proj-end-input').value || null;
                const location = modalContent.querySelector('#proj-location-input').value.trim();
                const notes = modalContent.querySelector('#proj-notes-input').value.trim();

                if (!title) return;

                const payload = {
                    ...(item || {}),
                    id: item?.id || `proj_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
                    title,
                    type,
                    status,
                    duration,
                    startDate,
                    endDate,
                    targetDate: endDate,
                    location,
                    notes,
                    description: notes,
                    tasks: item?.tasks || item?.steps || []
                };

                // Preserving existing subjectId silently if it existed in the database:
                if (item && item.subjectId) {
                    payload.subjectId = item.subjectId;
                }

                if (typeof this.app.saveProject === 'function') {
                    await this.app.saveProject(payload);
                } else if (this.app.projectEngine) {
                    await this.app.projectEngine.saveProject(payload);
                    if (this.app.refreshProjects) await this.app.refreshProjects();
                }

                closeModal();
                if (this.app.renderView) {
                    await this.app.renderView('academic');
                } else {
                    this.render(this.app.state);
                }
            });
        };

        // Attach buttons in Projets & Stages block
        const btnAddProject = this.container.querySelector('#btn-add-project');
        if (btnAddProject) btnAddProject.addEventListener('click', () => openProjectForm(null, 'project'));

        const btnAddStage = this.container.querySelector('#btn-add-stage');
        if (btnAddStage) btnAddStage.addEventListener('click', () => openProjectForm(null, 'stage'));

        const btnEmptyAddProject = this.container.querySelector('#btn-empty-add-project');
        if (btnEmptyAddProject) btnEmptyAddProject.addEventListener('click', () => openProjectForm(null, 'project'));

        const btnEmptyAddStage = this.container.querySelector('#btn-empty-add-stage');
        if (btnEmptyAddStage) btnEmptyAddStage.addEventListener('click', () => openProjectForm(null, 'stage'));

        this.container.querySelectorAll('.btn-edit-project').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const projects = this.app.state.projects || (this.app.projectEngine ? await this.app.projectEngine.getProjects() : []);
                const item = projects.find(p => p.id === id);
                if (item) openProjectForm(item);
            });
        });

        this.container.querySelectorAll('.btn-delete-project').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                if (confirm('Êtes-vous sûr de vouloir supprimer cet élément ?')) {
                    if (typeof this.app.deleteProject === 'function') {
                        await this.app.deleteProject(id);
                    } else if (this.app.projectEngine) {
                        await this.app.projectEngine.deleteProject(id);
                        if (this.app.refreshProjects) await this.app.refreshProjects();
                    }
                    this.selectedBlock = 1;
                    try {
                        if (typeof localStorage !== 'undefined') {
                            localStorage.setItem('academic_selected_block', '1');
                        }
                    } catch (_) {}
                    if (this.app.renderView) {
                        await this.app.renderView('academic');
                    } else {
                        this.render(this.app.state);
                    }
                }
            });
        });

        // Steps toggle
        this.container.querySelectorAll('.step-toggle-checkbox').forEach(cb => {
            cb.addEventListener('change', async (e) => {
                const projectId = e.currentTarget.getAttribute('data-project-id');
                const stepId = e.currentTarget.getAttribute('data-step-id');
                const projects = this.app.state.projects || (this.app.projectEngine ? await this.app.projectEngine.getProjects() : []);
                const p = projects.find(proj => proj.id === projectId);
                if (p) {
                    const tasks = p.tasks || p.steps || [];
                    const t = tasks.find(step => step.id === stepId);
                    if (t) {
                        const isDone = e.currentTarget.checked;
                        t.status = isDone ? 'done' : 'todo';
                        t.completed = isDone;
                        if (typeof this.app.saveProject === 'function') {
                            await this.app.saveProject(p);
                        } else if (this.app.projectEngine) {
                            await this.app.projectEngine.saveProject(p);
                        }
                        if (this.app.renderView) {
                            await this.app.renderView('academic');
                        } else {
                            this.render(this.app.state);
                        }
                    }
                }
            });
        });

        // Steps delete
        this.container.querySelectorAll('.btn-delete-step').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const projectId = e.currentTarget.getAttribute('data-project-id');
                const stepId = e.currentTarget.getAttribute('data-step-id');
                const projects = this.app.state.projects || (this.app.projectEngine ? await this.app.projectEngine.getProjects() : []);
                const p = projects.find(proj => proj.id === projectId);
                if (p) {
                    p.tasks = (p.tasks || p.steps || []).filter(step => step.id !== stepId);
                    if (typeof this.app.saveProject === 'function') {
                        await this.app.saveProject(p);
                    } else if (this.app.projectEngine) {
                        await this.app.projectEngine.saveProject(p);
                    }
                    this.selectedBlock = 1;
                    try {
                        if (typeof localStorage !== 'undefined') {
                            localStorage.setItem('academic_selected_block', '1');
                        }
                    } catch (_) {}
                    if (this.app.renderView) {
                        await this.app.renderView('academic');
                    } else {
                        this.render(this.app.state);
                    }
                }
            });
        });

        // Steps add inline form
        this.container.querySelectorAll('.form-add-step').forEach(form => {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const projectId = form.getAttribute('data-project-id');
                const input = form.querySelector('.input-step-title');
                const title = input ? input.value.trim() : '';
                if (!title) return;

                const projects = this.app.state.projects || (this.app.projectEngine ? await this.app.projectEngine.getProjects() : []);
                const p = projects.find(proj => proj.id === projectId);
                if (p) {
                    const projectObj = p instanceof Project ? p : new Project(p);
                    projectObj.addTask({
                        id: `step_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
                        title,
                        status: 'todo',
                        completed: false
                    });
                    if (typeof this.app.saveProject === 'function') {
                        await this.app.saveProject(projectObj);
                    } else if (this.app.projectEngine) {
                        await this.app.projectEngine.saveProject(projectObj);
                    }
                    this.selectedBlock = 1;
                    try {
                        if (typeof localStorage !== 'undefined') {
                            localStorage.setItem('academic_selected_block', '1');
                        }
                    } catch (_) {}
                    if (this.app.renderView) {
                        await this.app.renderView('academic');
                    } else {
                        this.render(this.app.state);
                    }
                }
            });
        });

        // --- GESTION PHASE 1 : SÉLECTION D'IDÉE PROJET ---
        this.container.querySelectorAll('.btn-select-idea').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                if (e) {
                    e.preventDefault();
                    e.stopPropagation();
                }
                Motion.buttonTap(btn);
                const projectId = btn.getAttribute('data-project-id');
                const ideaId = btn.getAttribute('data-idea-id');
                const projects = (this.app.projectEngine ? await this.app.projectEngine.getProjects() : this.app.state.projects) || [];
                const p = projects.find(proj => proj.id === projectId);
                if (p && p.ideationStudies) {
                    p.ideationStudies.forEach(idea => {
                        idea.chosen = (idea.id === ideaId);
                    });
                    if (typeof this.app.saveProject === 'function') {
                        await this.app.saveProject(p);
                    } else if (this.app.projectEngine) {
                        await this.app.projectEngine.saveProject(p);
                        if (typeof this.app.refreshProjects === 'function') {
                            await this.app.refreshProjects();
                        }
                    }
                    this.selectedBlock = 1;
                    try {
                        if (typeof localStorage !== 'undefined') {
                            localStorage.setItem('academic_selected_block', '1');
                        }
                    } catch (_) {}
                    if (this.app.renderView) {
                        await this.app.renderView('academic');
                    } else {
                        this.render(this.app.state);
                    }
                }
            });
        });

        // --- GESTION DES CERTIFICATIONS & FORMATIONS ---
        this.container.querySelectorAll('.btn-quick-module-cert').forEach(btn => {
            btn.addEventListener('click', async () => {
                Motion.buttonTap(btn);
                const id = btn.getAttribute('data-id');
                const certs = this.app.state.certifications || (this.app.academicEngine ? await this.app.academicEngine.getCertifications() : []);
                const cert = certs.find(c => c.id === id);
                if (cert && this.app.saveCertification) {
                    cert.completedModules = Math.min(cert.totalModules || 1, (cert.completedModules || 0) + 1);
                    cert.progress = Math.min(100, Math.round((cert.completedModules / (cert.totalModules || 1)) * 100));
                    cert.status = cert.progress >= 100 ? 'completed' : 'in_progress';
                    await this.app.saveCertification(cert);
                    if (this.app.renderView) await this.app.renderView('academic');
                    else this.render(this.app.state);
                }
            });
        });

        this.container.querySelectorAll('.btn-edit-cert').forEach(btn => {
            btn.addEventListener('click', async () => {
                Motion.buttonTap(btn);
                const id = btn.getAttribute('data-id');
                const certs = this.app.state.certifications || (this.app.academicEngine ? await this.app.academicEngine.getCertifications() : []);
                const cert = certs.find(c => c.id === id);
                if (!cert) return;
                const newProgress = prompt(`Progression en % pour "${cert.title}" :`, cert.progress || 0);
                if (newProgress !== null) {
                    cert.progress = Math.max(0, Math.min(100, parseInt(newProgress, 10) || 0));
                    cert.status = cert.progress >= 100 ? 'completed' : (cert.progress > 0 ? 'in_progress' : 'to_start');
                    const newJustif = prompt(`Justificatif ou URL du certificat/badge :`, cert.justification || '');
                    if (newJustif !== null) cert.justification = newJustif.trim();
                    const newNotes = prompt(`Notes ou remarques d'apprentissage :`, cert.notes || '');
                    if (newNotes !== null) cert.notes = newNotes.trim();
                    if (this.app.saveCertification) {
                        await this.app.saveCertification(cert);
                    }
                    if (this.app.renderView) await this.app.renderView('academic');
                    else this.render(this.app.state);
                }
            });
        });

        this.container.querySelectorAll('.btn-delete-cert').forEach(btn => {
            btn.addEventListener('click', async () => {
                Motion.buttonTap(btn);
                const id = btn.getAttribute('data-id');
                if (confirm("Supprimer cette certification / formation ?")) {
                    if (this.app.deleteCertification) {
                        await this.app.deleteCertification(id);
                    }
                    if (this.app.renderView) await this.app.renderView('academic');
                    else this.render(this.app.state);
                }
            });
        });

        const btnAddCert = this.container.querySelector('#btn-add-certification');
        if (btnAddCert) {
            btnAddCert.addEventListener('click', async () => {
                Motion.buttonTap(btnAddCert);
                const title = prompt("Intitulé de la formation / certification :");
                if (!title || !title.trim()) return;
                const provider = prompt("Organisme / Plateforme (ex: Cisco, Kaggle, NVIDIA, Coursera) :", "En ligne");
                const domain = prompt("Domaine prioritaire (ex: IoT, Machine Learning, Deep Learning PyTorch) :", "Machine Learning");
                const url = prompt("Lien d'accès ou URL de la formation :", "");
                if (this.app.saveCertification) {
                    await this.app.saveCertification({
                        id: `cert_${Date.now()}`,
                        title: title.trim(),
                        provider: (provider || '').trim(),
                        domain: (domain || '').trim(),
                        type: "Certificat de réussite",
                        status: "to_start",
                        progress: 0,
                        totalModules: 5,
                        completedModules: 0,
                        url: (url || '').trim(),
                        evaluations: "Quiz et projets",
                        notes: ""
                    });
                    if (this.app.renderView) await this.app.renderView('academic');
                    else this.render(this.app.state);
                }
            });
        }

        // --- IMPORT PROGRAMME TYPE (EXEMPLE) ---
        const handleImportExample = async () => {
            if (confirm("Importer le programme type officiel (L2 IA) comme exemple ?")) {
                if (typeof this.app.importAcademicExample === 'function') {
                    await this.app.importAcademicExample();
                } else if (this.app.refreshAcademicSubjects) {
                    await this.app.refreshAcademicSubjects();
                    this.render(this.app.state);
                }
            }
        };
        const btnImport = this.container.querySelector('#btn-import-example');
        if (btnImport) btnImport.addEventListener('click', handleImportExample);
        const btnEmptyImport = this.container.querySelector('#btn-empty-import-example');
        if (btnEmptyImport) btnEmptyImport.addEventListener('click', handleImportExample);

        // --- OUVRIR LA MODALE DES DOCUMENTS ---
        const btnOpenDocuments = this.container.querySelector('#btn-open-documents');
        if (btnOpenDocuments) {
            btnOpenDocuments.addEventListener('click', () => {
                if (!this.documentsModal) this.documentsModal = new DocumentsModal(this.app);
                this.documentsModal.open(null);
            });
        }

        // --- EFFACER LES DONNEES D'EXEMPLE ---
        const handleClearExample = async () => {
            if (confirm("Effacer toutes les données d'exemple du cursus (semestres, matières, évaluations et notes) ?")) {
                if (typeof this.app.clearAcademicExample === 'function') {
                    await this.app.clearAcademicExample();
                } else if (this.app.academicEngine) {
                    await this.app.academicEngine.clearAllData();
                    await this.app.refreshAcademicSubjects();
                }
                this.render(this.app.state);
            }
        };
        const btnClearExample = this.container.querySelector('#btn-clear-example');
        if (btnClearExample) btnClearExample.addEventListener('click', handleClearExample);

        // --- SEMESTRES : AJOUTER / MODIFIER / SUPPRIMER ---
        const openSemesterForm = (sem = null) => {
            const isEdit = sem && sem.id;
            openModal(
                `<i class="bi bi-folder-plus"></i> <span>${isEdit ? 'Modifier le semestre' : 'Nouveau semestre'}</span>`,
                `
                <form id="form-semester" class="academic-form">
                    <div class="form-group">
                        <label class="form-label">Nom du semestre</label>
                        <input type="text" id="sem-name-input" required value="${escapeHtml(sem ? sem.name : '')}" placeholder="Ex: Semestre 1 (S1)" class="form-input">
                    </div>
                    <div class="academic-form-actions">
                        <button type="button" id="btn-cancel-sem" class="btn btn-secondary btn-sm">Annuler</button>
                        <button type="submit" class="btn btn-primary btn-sm">Sauvegarder</button>
                    </div>
                </form>
                `
            );
            modalContent.querySelector('#btn-cancel-sem')?.addEventListener('click', closeModal);
            modalContent.querySelector('#form-semester')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = modalContent.querySelector('#sem-name-input').value.trim();
                if (!name) return;
                if (typeof this.app.saveSemester === 'function') {
                    await this.app.saveSemester({ id: sem?.id, name });
                }
                closeModal();
                this.render(this.app.state);
            });
        };

        const btnAddSemester = this.container.querySelector('#btn-add-semester');
        if (btnAddSemester) btnAddSemester.addEventListener('click', () => openSemesterForm());

        this.container.querySelectorAll('.btn-edit-semester').forEach(btn => {
            btn.addEventListener('click', () => {
                const id = btn.getAttribute('data-id');
                const name = btn.getAttribute('data-name');
                openSemesterForm({ id, name });
            });
        });

        this.container.querySelectorAll('.btn-delete-semester').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-id');
                if (confirm("Supprimer ce semestre et ses matières associées ?")) {
                    if (typeof this.app.deleteSemester === 'function') {
                        await this.app.deleteSemester(id);
                    }
                    this.render(this.app.state);
                }
            });
        });

        // --- MATIERES : FORMULAIRE DEDIE (AJOUTER / MODIFIER) ---
        const openSubjectForm = (sub = null, defaultSemesterId = null) => {
            const isEdit = sub && sub.id;
            const currentSemId = sub ? sub.semesterId : (defaultSemesterId || '');
            const semesters = this.app.state.academicSemesters || [];
            const semOptions = semesters.map(s => 
                `<option value="${s.id}" ${s.id === currentSemId ? 'selected' : ''}>${escapeHtml(s.name || s.id)}</option>`
            ).join('');

            openModal(
                `<i class="bi bi-book"></i> <span>${isEdit ? 'Modifier la matière' : 'Nouvelle matière'}</span>`,
                `
                <form id="form-subject" class="academic-form">
                    <div class="form-group">
                        <label class="form-label">Intitulé de la matière</label>
                        <input type="text" id="sub-name-input" required value="${escapeHtml(sub?.name || '')}" placeholder="Ex: Algèbre Linéaire" class="form-input">
                    </div>
                    <div class="academic-form-grid">
                        <div class="form-group">
                            <label class="form-label">Code matière</label>
                            <input type="text" id="sub-code-input" value="${escapeHtml(sub?.code || '')}" placeholder="Ex: MATH101" class="form-input">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Crédits (CECT)</label>
                            <input type="number" step="1" min="0" id="sub-cect-input" value="${sub?.cect ?? 6}" class="form-input">
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Semestre</label>
                        <select id="sub-sem-input" class="form-select">
                            ${semOptions || '<option value="sem_default">Semestre par défaut</option>'}
                        </select>
                    </div>
                    <div class="academic-form-actions">
                        <button type="button" id="btn-cancel-sub" class="btn btn-secondary btn-sm">Annuler</button>
                        <button type="submit" class="btn btn-primary btn-sm">Sauvegarder</button>
                    </div>
                </form>
                `
            );

            modalContent.querySelector('#btn-cancel-sub')?.addEventListener('click', closeModal);
            modalContent.querySelector('#form-subject')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = modalContent.querySelector('#sub-name-input').value.trim();
                const code = modalContent.querySelector('#sub-code-input').value.trim();
                const cect = parseInt(modalContent.querySelector('#sub-cect-input').value, 10) || 0;
                const semesterId = modalContent.querySelector('#sub-sem-input').value;
                if (!name) return;

                const subjectPayload = {
                    ...(sub || {}),
                    id: sub?.id || `sub_${Date.now()}`,
                    name,
                    code,
                    cect,
                    semesterId: semesterId || (sub ? sub.semesterId : 'sem_s3_26')
                };

                await this.app.academicEngine.saveSubject(subjectPayload);
                await this.app.refreshAcademicSubjects();
                closeModal();
                this.render(this.app.state);
            });
        };

        const btnAddSubjectTop = this.container.querySelector('#btn-add-subject-top');
        if (btnAddSubjectTop) btnAddSubjectTop.addEventListener('click', () => openSubjectForm());

        const btnEmptyAddSubject = this.container.querySelector('#btn-empty-add-subject');
        if (btnEmptyAddSubject) btnEmptyAddSubject.addEventListener('click', () => openSubjectForm());

        this.container.querySelectorAll('.btn-add-subject-to-sem').forEach(btn => {
            btn.addEventListener('click', () => {
                const semesterId = btn.getAttribute('data-semester-id');
                openSubjectForm(null, semesterId);
            });
        });

        // --- MATIERES : MODIFIER / SUPPRIMER ---
        this.container.querySelectorAll('.btn-open-modal').forEach(btn => {
            btn.addEventListener('click', () => {
                const type = btn.getAttribute('data-type') || 'subject';
                if (type === 'subject') {
                    openSubjectForm();
                } else if (this.app.openGlobalItemEditor) {
                    this.app.openGlobalItemEditor({ type });
                }
            });
        });

        this.container.querySelectorAll('.btn-edit-item').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const type = e.currentTarget.getAttribute('data-type');
                if (type === 'subject') {
                    const item = (this.app.state.academicSubjects || []).find(i => i.id === id);
                    if (item) {
                        openSubjectForm(item);
                    }
                }
            });
        });

        this.container.querySelectorAll('.btn-delete-item').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                const type = e.currentTarget.getAttribute('data-type');
                if (confirm('Êtes-vous sûr de vouloir supprimer cet élément ?')) {
                    if (type === 'subject') {
                        await this.app.academicEngine.deleteSubject(id);
                        await this.app.refreshAcademicSubjects();
                    }
                    this.render(this.app.state);
                }
            });
        });

        // --- NOTES DIRECTES MATIERE : AJOUTER / MODIFIER / SUPPRIMER ---
        const handleGradePrompt = async (subjectId, existingGrade = '') => {
            const val = prompt("Entrez la note (/20) :", existingGrade);
            if (val !== null) {
                const n = parseFloat(val);
                if (!isNaN(n) && n >= 0 && n <= 20) {
                    if (typeof this.app.saveSubjectGrade === 'function') {
                        await this.app.saveSubjectGrade(subjectId, n);
                    } else {
                        const sub = (this.app.state.academicSubjects || []).find(s => s.id === subjectId);
                        if (sub) {
                            sub.grade = n;
                            await this.app.academicEngine.saveSubject(sub);
                            await this.app.refreshAcademicSubjects();
                        }
                    }
                    this.render(this.app.state);
                } else {
                    alert("Note invalide (doit être un nombre entre 0 et 20).");
                }
            }
        };

        this.container.querySelectorAll('.btn-add-grade').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const subjectId = e.currentTarget.getAttribute('data-id');
                handleGradePrompt(subjectId);
            });
        });

        this.container.querySelectorAll('.btn-edit-grade').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const subjectId = e.currentTarget.getAttribute('data-subject-id');
                const currentGrade = e.currentTarget.getAttribute('data-grade') || '';
                handleGradePrompt(subjectId, currentGrade);
            });
        });

        this.container.querySelectorAll('.btn-delete-grade').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const subjectId = e.currentTarget.getAttribute('data-subject-id');
                if (confirm("Supprimer la note de cette matière ?")) {
                    if (typeof this.app.deleteSubjectGrade === 'function') {
                        await this.app.deleteSubjectGrade(subjectId);
                    }
                    this.render(this.app.state);
                }
            });
        });

        // --- GESTION DES EVALUATIONS & EXAMENS (MODAL EPREUVES) ---
        const openEpreuvesModal = (subjectId) => {
            const allSubs = this.app.state.academicSubjects || [];
            const sub = allSubs.find(s => s.id === subjectId) || { name: 'Matière' };
            const assessments = (this.app.state.academicAssessments || []).filter(a => a.subjectId === subjectId);
            const grades = this.app.state.academicGrades || [];

            const renderAssessmentsListHtml = () => {
                if (assessments.length === 0) {
                    return `<p class="academic-empty-desc">Aucune évaluation ou examen configuré pour cette matière.</p>`;
                }
                return assessments.map(ass => {
                    const grade = grades.find(g => g.assessmentId === ass.id && g.isFinal !== false) || grades.find(g => g.assessmentId === ass.id);
                    return `
                    <div class="academic-assessment-card">
                        <div>
                            <div class="academic-assessment-title">${escapeHtml(ass.title)}</div>
                            <div class="academic-assessment-meta">
                                <span class="academic-assessment-badge">${escapeHtml(ass.type || 'Examen')}</span>
                                <span>Coeff : <strong>${ass.weight || 1}</strong></span>
                                <span>Max : <strong>${ass.maxScore || 20}</strong></span>
                                ${ass.targetDate ? `<span><i class="bi bi-calendar3"></i> ${escapeHtml(ass.targetDate)}</span>` : ''}
                            </div>
                        </div>
                        <div class="academic-grade-display">
                            ${grade ? `
                                <div class="academic-grade-display">
                                    <span class="academic-assessment-title">${grade.score}/${ass.maxScore || 20}</span>
                                    <button class="academic-btn-icon btn-edit-ass-grade" data-ass-id="${ass.id}" data-grade-id="${grade.id}" data-score="${grade.score}" title="Modifier la note">
                                        <i class="bi bi-pencil"></i>
                                    </button>
                                    <button class="academic-btn-icon danger btn-delete-ass-grade" data-grade-id="${grade.id}" title="Supprimer la note">
                                        <i class="bi bi-trash"></i>
                                    </button>
                                </div>
                            ` : `
                                <button class="btn btn-outline btn-sm btn-add-ass-grade" data-ass-id="${ass.id}">
                                    + Note
                                </button>
                            `}
                            <div class="academic-divider-v"></div>
                            <button class="academic-btn-icon btn-edit-assessment" data-ass-id="${ass.id}" title="Modifier l'épreuve">
                                <i class="bi bi-pencil"></i>
                            </button>
                            <button class="academic-btn-icon danger btn-delete-assessment" data-ass-id="${ass.id}" title="Supprimer l'épreuve">
                                <i class="bi bi-trash"></i>
                            </button>
                        </div>
                    </div>
                    `;
                }).join('');
            };

            const fullContent = `
                <div class="academic-section-subhead">
                    <span class="academic-semester-cect">${assessments.length} épreuve(s)</span>
                    <button id="btn-add-assessment-in-modal" class="btn btn-primary btn-sm">
                        <i class="bi bi-plus-circle"></i> + Ajouter une épreuve
                    </button>
                </div>
                <div id="assessments-list-container">
                    ${renderAssessmentsListHtml()}
                </div>
            `;

            openModal(`<i class="bi bi-ui-checks"></i> <span>Épreuves : ${escapeHtml(sub.name)}</span>`, fullContent);

            // Add Assessment Form Handler
            modalContent.querySelector('#btn-add-assessment-in-modal')?.addEventListener('click', () => {
                openAssessmentForm(subjectId);
            });

            // Edit Assessment
            modalContent.querySelectorAll('.btn-edit-assessment').forEach(btn => {
                btn.addEventListener('click', () => {
                    const assId = btn.getAttribute('data-ass-id');
                    const ass = assessments.find(a => a.id === assId);
                    openAssessmentForm(subjectId, ass);
                });
            });

            // Delete Assessment
            modalContent.querySelectorAll('.btn-delete-assessment').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const assId = btn.getAttribute('data-ass-id');
                    if (confirm("Supprimer cette épreuve et ses notes associées ?")) {
                        if (typeof this.app.deleteAssessment === 'function') {
                            await this.app.deleteAssessment(assId);
                        }
                        openEpreuvesModal(subjectId);
                    }
                });
            });

            // Add / Edit Assessment Grade
            modalContent.querySelectorAll('.btn-add-ass-grade, .btn-edit-ass-grade').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const assId = btn.getAttribute('data-ass-id');
                    const curScore = btn.getAttribute('data-score') || '';
                    const val = prompt("Entrez la note de cette épreuve :", curScore);
                    if (val !== null) {
                        const n = parseFloat(val);
                        if (!isNaN(n)) {
                            if (typeof this.app.saveAssessmentGrade === 'function') {
                                await this.app.saveAssessmentGrade({ assessmentId: assId, score: n, isFinal: true });
                            }
                            openEpreuvesModal(subjectId);
                        } else {
                            alert("Note invalide.");
                        }
                    }
                });
            });

            // Delete Assessment Grade
            modalContent.querySelectorAll('.btn-delete-ass-grade').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const gradeId = btn.getAttribute('data-grade-id');
                    if (confirm("Supprimer cette note ?")) {
                        if (typeof this.app.deleteGrade === 'function') {
                            await this.app.deleteGrade(gradeId);
                        }
                        openEpreuvesModal(subjectId);
                    }
                });
            });
        };

        const openAssessmentForm = (subjectId, existing = null) => {
            const isEdit = existing && existing.id;
            openModal(
                `<i class="bi bi-ui-checks"></i> <span>${isEdit ? 'Modifier l\'épreuve' : 'Nouvelle épreuve / examen'}</span>`,
                `
                <form id="form-assessment" class="academic-form">
                    <div class="form-group">
                        <label class="form-label">Intitulé de l'épreuve</label>
                        <input type="text" id="ass-title-input" required value="${escapeHtml(existing?.title || '')}" placeholder="Ex: Examen Final, Partiel, CC1..." class="form-input">
                    </div>
                    <div class="academic-form-grid">
                        <div class="form-group">
                            <label class="form-label">Type</label>
                            <select id="ass-type-input" class="form-select">
                                <option value="Examen" ${existing?.type === 'Examen' ? 'selected' : ''}>Examen</option>
                                <option value="Partiel" ${existing?.type === 'Partiel' ? 'selected' : ''}>Partiel</option>
                                <option value="CC" ${existing?.type === 'CC' ? 'selected' : ''}>Contrôle Continu (CC)</option>
                                <option value="Devoir" ${existing?.type === 'Devoir' ? 'selected' : ''}>Devoir maison</option>
                                <option value="Projet" ${existing?.type === 'Projet' ? 'selected' : ''}>Projet / Soutenance</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label class="form-label">Date prévue</label>
                            <input type="date" id="ass-date-input" value="${escapeHtml(existing?.targetDate || '')}" class="form-input">
                        </div>
                    </div>
                    <div class="academic-form-grid">
                        <div class="form-group">
                            <label class="form-label">Coefficient (Poids)</label>
                            <input type="number" step="0.1" min="0.1" id="ass-weight-input" value="${existing?.weight ?? 1.0}" class="form-input">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Note maximale</label>
                            <input type="number" step="1" min="1" id="ass-max-input" value="${existing?.maxScore ?? 20}" class="form-input">
                        </div>
                    </div>
                    <div class="academic-form-actions">
                        <button type="button" id="btn-back-epreuves" class="btn btn-secondary btn-sm">Retour</button>
                        <button type="submit" class="btn btn-primary btn-sm">Sauvegarder</button>
                    </div>
                </form>
                `
            );
            modalContent.querySelector('#btn-back-epreuves')?.addEventListener('click', () => openEpreuvesModal(subjectId));
            modalContent.querySelector('#form-assessment')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const title = modalContent.querySelector('#ass-title-input').value.trim();
                const type = modalContent.querySelector('#ass-type-input').value;
                const targetDate = modalContent.querySelector('#ass-date-input').value || null;
                const weight = parseFloat(modalContent.querySelector('#ass-weight-input').value) || 1.0;
                const maxScore = parseFloat(modalContent.querySelector('#ass-max-input').value) || 20;
                if (!title) return;

                if (typeof this.app.saveAssessment === 'function') {
                    await this.app.saveAssessment({
                        id: existing?.id,
                        subjectId,
                        title,
                        type,
                        targetDate,
                        weight,
                        maxScore
                    });
                }
                openEpreuvesModal(subjectId);
            });
        };

        // Action Buttons on Subject Cards
        this.container.querySelectorAll('.btn-action-subject').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const actionName = e.currentTarget.getAttribute('data-action');
                const subjectId = e.currentTarget.getAttribute('data-id');
                const allSubjects = this.app.state.academicSubjects || [];
                const sub = allSubjects.find(s => s.id === subjectId) || { name: 'Matière inconnue' };

                if (actionName === 'epreuves') {
                    openEpreuvesModal(subjectId);
                } else if (actionName === 'ressources' || actionName === 'documents') {
                    if (!this.documentsModal) this.documentsModal = new DocumentsModal(this.app);
                    this.documentsModal.open(subjectId);
                } else if (actionName === 'notebook') {
                    openModal(
                        `<i class="bi bi-robot"></i> <span>Notebook LM : ${escapeHtml(sub.name)}</span>`,
                        `
                        <div class="academic-notebook-chat-box">
                            <div class="academic-notebook-messages">
                                L'IA est prête à répondre à vos questions sur <strong>${escapeHtml(sub.name)}</strong> en se basant sur vos ressources.
                            </div>
                            <div class="academic-notebook-input-row">
                                <input type="text" placeholder="Posez une question sur le cours..." class="form-input">
                                <button class="btn btn-primary btn-sm"><i class="bi bi-send"></i></button>
                            </div>
                        </div>
                        `
                    );
                }
            });
        });
    }
}
