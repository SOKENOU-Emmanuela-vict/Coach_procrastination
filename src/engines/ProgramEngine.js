import { Program, ProgramObjective, PROGRAM_SECTIONS, getProgramSectionMeta } from '../models/Program.js';
import { Book } from '../models/Book.js';
import { Habit } from '../models/Habit.js';
import { Goal } from '../models/Goal.js';
import { Project } from '../models/Project.js';
import { AppLogger } from '../utils/AppLogger.js';

export const LEARNING_PROGRAMS_STORAGE_KEY = 'learning_programs';
export const DEFAULT_PROGRAM_ID = 'prog_intensif_111h_2026';

export const DEFAULT_INTENSIVE_PROGRAM_111H = {
    id: DEFAULT_PROGRAM_ID,
    title: 'Programme du 18 Novembre au 25 Décembre 2026',
    description: 'Programme Intensif · 111h Total · Objectifs concrets & vérifiables',
    startDate: '2026-11-18',
    endDate: '2026-12-25',
    status: 'active',
    dailyMinutesTarget: 180,
    isDefaultSeed: true,
    objectives: [
        {
            id: 'pobj_111h_axe_a',
            axisLabel: 'Axe A',
            title: 'Certifications & Formations',
            description: 'Cisco IoT, Arduino 3D, Kaggle ML, NVIDIA DL PyTorch',
            section: 'academic_cert',
            targetType: 'certification',
            linkAllOfType: true,
            dailyMinutes: 50,
            deadline: '2026-12-25',
            targetCount: 4,
            unit: 'certifs'
        },
        {
            id: 'pobj_111h_axe_b',
            axisLabel: 'Axe B',
            title: 'Grand Projet Innovant',
            description: '6 Modules · Prototype IoT & IA (contexte Bénin)',
            section: 'academic_project',
            targetType: 'project',
            targetId: 'proj_grand_programme_2026',
            dailyMinutes: 45,
            deadline: '2026-12-25',
            targetCount: 6,
            unit: 'Modules',
            resourceLink: 'https://learn-arduino-red.vercel.app/fr/#board'
        },
        {
            id: 'pobj_111h_axe_c',
            axisLabel: 'Axe C',
            title: 'Anglais : A1 → A2',
            description: 'Vocabulaire, Écoute, Répétition, Conversation',
            section: 'languages',
            targetType: 'language',
            targetId: 'lang_english',
            dailyMinutes: 45,
            deadline: '2026-12-25',
            targetCount: 4,
            unit: 'piliers'
        },
        {
            id: 'pobj_111h_axe_d',
            axisLabel: 'Axe D',
            title: 'Lectures & Dév. Perso',
            description: '6 livres au programme • 25 min/j',
            section: 'life_book',
            targetType: 'book',
            linkAllOfType: true,
            dailyMinutes: 25,
            deadline: '2026-12-25',
            targetCount: 6,
            unit: 'lus'
        },
        {
            id: 'pobj_111h_axe_e',
            axisLabel: 'Axe E',
            title: 'Deux Pas Quotidiens',
            description: 'Pas personnel et pas professionnel vérifiables chaque soir',
            section: 'daily_steps',
            targetType: 'daily_steps',
            dailyMinutes: 15,
            deadline: '2026-12-25',
            targetCount: 2,
            unit: 'pas'
        }
    ]
};

function normText(v) {
    return String(v || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseYMD(ymd) {
    if (!ymd || typeof ymd !== 'string') return null;
    const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatDateLabelFr(ymd) {
    const dt = parseYMD(ymd);
    if (!dt) return ymd || '';
    try {
        return dt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (_) {
        return ymd;
    }
}

export class ProgramEngine {
    constructor(storage, engines = {}) {
        this.storage = storage;
        this.engines = engines; // { academicEngine, projectEngine, languageEngine, scheduler }
    }

    setEngines(engines = {}) {
        this.engines = { ...this.engines, ...engines };
    }

    async getPrograms() {
        let raw = await this.storage.loadData(LEARNING_PROGRAMS_STORAGE_KEY);
        if (!raw || !Array.isArray(raw) || raw.length === 0) {
            raw = [new Program(DEFAULT_INTENSIVE_PROGRAM_111H).toJSON()];
            await this.storage.saveData(LEARNING_PROGRAMS_STORAGE_KEY, raw);
        }
        return raw.map(p => new Program(p));
    }

    async _persistPrograms(programs) {
        const serialized = programs.map(p => (p instanceof Program ? p.toJSON() : new Program(p).toJSON()));
        await this.storage.saveData(LEARNING_PROGRAMS_STORAGE_KEY, serialized);
        return serialized.map(p => new Program(p));
    }

    async getActiveProgram() {
        const list = await this.getPrograms();
        const active = list.find(p => p.status === 'active');
        if (active) return active;
        // S'il n'y a que des programmes archivés, on garde null ou le plus récent si besoin explicite
        return null;
    }

    async getArchivedPrograms() {
        const list = await this.getPrograms();
        return list
            .filter(p => p.status === 'archived')
            .sort((a, b) => String(b.archivedAt || b.endDate || '').localeCompare(String(a.archivedAt || a.endDate || '')));
    }

    /**
     * Crée un nouveau programme (archive automatiquement l'ancien actif par défaut)
     * et route chacun de ses objectifs vers sa section cible (École, Langues, Vie...).
     */
    async createProgram(programData, { archivePrevious = true, syncTargets = true } = {}) {
        const programs = await this.getPrograms();
        const nowIso = new Date().toISOString();

        const newProg = new Program({
            ...programData,
            status: programData.status || 'active',
            createdAt: nowIso,
            updatedAt: nowIso
        });

        if (archivePrevious && newProg.status === 'active') {
            for (const p of programs) {
                if (p.status === 'active') {
                    p.status = 'archived';
                    p.archivedAt = nowIso;
                    p.updatedAt = nowIso;
                }
            }
        }

        if (syncTargets) {
            for (let i = 0; i < newProg.objectives.length; i++) {
                newProg.objectives[i] = await this.syncObjectiveToTarget(newProg.objectives[i], newProg);
            }
        }

        if (newProg.dailyMinutesTarget === null) {
            const sumDaily = newProg.objectives.reduce((acc, o) => acc + (Number(o.dailyMinutes) || 0), 0);
            if (sumDaily > 0) newProg.dailyMinutesTarget = sumDaily;
        }

        programs.unshift(newProg);
        await this._persistPrograms(programs);
        AppLogger.info(`ProgramEngine: Nouveau programme créé (${newProg.title}, ${newProg.objectives.length} objectif(s)).`);
        return newProg;
    }

    async updateProgram(programId, patch = {}, { syncTargets = true } = {}) {
        const programs = await this.getPrograms();
        const idx = programs.findIndex(p => p.id === programId);
        if (idx === -1) throw new Error('Programme introuvable.');

        const current = programs[idx];
        const mergedObjectives = Array.isArray(patch.objectives)
            ? patch.objectives.map(o => (o instanceof ProgramObjective ? o : new ProgramObjective(o)))
            : current.objectives;

        const updated = new Program({
            ...current.toJSON(),
            ...patch,
            id: current.id,
            objectives: mergedObjectives,
            updatedAt: new Date().toISOString()
        });

        if (syncTargets) {
            for (let i = 0; i < updated.objectives.length; i++) {
                updated.objectives[i] = await this.syncObjectiveToTarget(updated.objectives[i], updated);
            }
        }

        if (patch.dailyMinutesTarget === undefined && Array.isArray(patch.objectives)) {
            const sumDaily = updated.objectives.reduce((acc, o) => acc + (Number(o.dailyMinutes) || 0), 0);
            updated.dailyMinutesTarget = sumDaily > 0 ? sumDaily : null;
        }

        if (updated.status === 'active') {
            for (const p of programs) {
                if (p.id !== updated.id && p.status === 'active') {
                    p.status = 'archived';
                    p.archivedAt = new Date().toISOString();
                }
            }
        }

        programs[idx] = updated;
        await this._persistPrograms(programs);
        return updated;
    }

    async addObjective(programId, objectiveData, { syncTarget = true } = {}) {
        const programs = await this.getPrograms();
        let targetProg = programId ? programs.find(p => p.id === programId) : programs.find(p => p.status === 'active');
        if (!targetProg) {
            targetProg = await this.createProgram({ title: 'Mon Programme', objectives: [] });
        }

        let obj = new ProgramObjective(objectiveData);
        if (syncTarget) {
            obj = await this.syncObjectiveToTarget(obj, targetProg);
        }
        const nextObjectives = [...targetProg.objectives, obj];
        return await this.updateProgram(targetProg.id, { objectives: nextObjectives }, { syncTargets: false });
    }

    async archiveProgram(programId) {
        const programs = await this.getPrograms();
        const prog = programs.find(p => p.id === programId);
        if (!prog) throw new Error('Programme introuvable.');
        prog.status = 'archived';
        prog.archivedAt = new Date().toISOString();
        prog.updatedAt = prog.archivedAt;
        await this._persistPrograms(programs);
        return prog;
    }

    async activateProgram(programId) {
        const programs = await this.getPrograms();
        const target = programs.find(p => p.id === programId);
        if (!target) throw new Error('Programme introuvable.');
        const nowIso = new Date().toISOString();
        for (const p of programs) {
            if (p.id === programId) {
                p.status = 'active';
                p.archivedAt = null;
                p.updatedAt = nowIso;
            } else if (p.status === 'active') {
                p.status = 'archived';
                p.archivedAt = nowIso;
                p.updatedAt = nowIso;
            }
        }
        await this._persistPrograms(programs);
        return target;
    }

    async deleteProgram(programId) {
        const programs = await this.getPrograms();
        const remaining = programs.filter(p => p.id !== programId);
        await this._persistPrograms(remaining);
        return remaining;
    }

    /**
     * Route et lie un objectif du programme vers sa section réelle (École, Langues, Vie).
     * Préserve l'existant en cas de correspondance par ID ou par titre normalisé.
     */
    async syncObjectiveToTarget(rawObjective, program = null) {
        const obj = rawObjective instanceof ProgramObjective ? rawObjective : new ProgramObjective(rawObjective);
        if (!obj.title) return obj;
        if (obj.linkAllOfType || obj.section === 'daily_steps') return obj;

        const deadline = obj.deadline || (program && program.endDate) || null;
        const nTitle = normText(obj.title);

        try {
            if (obj.section === 'academic_cert' && this.engines.academicEngine) {
                const existing = await this.engines.academicEngine.getCertifications();
                let match = obj.targetId ? existing.find(c => c.id === obj.targetId) : null;
                if (!match) match = existing.find(c => normText(c.title) === nTitle);
                if (!match) {
                    const totalModules = (obj.milestones && obj.milestones.length > 0)
                        ? obj.milestones.length
                        : (obj.targetCount || 4);
                    match = await this.engines.academicEngine.saveCertification({
                        id: `cert_prog_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                        title: obj.title,
                        provider: 'Objectif Programme',
                        domain: obj.description || 'Formation',
                        type: 'Certification / Formation',
                        status: 'to_start',
                        progress: 0,
                        totalModules,
                        completedModules: 0,
                        url: obj.resourceLink || '',
                        notes: obj.description || (program ? `Issu du programme : ${program.title}` : '')
                    });
                }
                obj.targetType = 'certification';
                obj.targetId = match.id;
            } else if (obj.section === 'academic_project' && this.engines.projectEngine) {
                const existing = await this.engines.projectEngine.getProjects();
                let match = obj.targetId ? existing.find(p => p.id === obj.targetId) : null;
                if (!match) match = existing.find(p => normText(p.title) === nTitle);
                if (!match) {
                    const steps = (obj.milestones && obj.milestones.length > 0)
                        ? obj.milestones.map((m, i) => ({
                            id: `step_${Date.now()}_${i}`,
                            title: m.title,
                            status: m.done ? 'done' : 'todo',
                            completed: Boolean(m.done)
                        }))
                        : [
                            { id: `step_${Date.now()}_1`, title: 'Cadrage & préparation', status: 'todo', completed: false },
                            { id: `step_${Date.now()}_2`, title: 'Réalisation / prototype', status: 'todo', completed: false },
                            { id: `step_${Date.now()}_3`, title: 'Validation & livrable final', status: 'todo', completed: false }
                        ];
                    match = await this.engines.projectEngine.saveProject(new Project({
                        title: obj.title,
                        type: 'projet',
                        description: obj.description || (program ? `Projet du programme : ${program.title}` : ''),
                        status: 'in_progress',
                        startDate: (program && program.startDate) || new Date().toISOString().slice(0, 10),
                        endDate: deadline,
                        targetDate: deadline,
                        duration: obj.dailyMinutes > 0 ? `${obj.dailyMinutes} min/jour` : '',
                        resourceUrl: obj.resourceLink || null,
                        steps
                    }));
                }
                obj.targetType = 'project';
                obj.targetId = match.id;
            } else if (obj.section === 'academic_subject' && this.engines.academicEngine) {
                const existing = await this.engines.academicEngine.getSubjects();
                let match = obj.targetId ? existing.find(s => s.id === obj.targetId) : null;
                if (!match) match = existing.find(s => normText(s.name || s.title) === nTitle);
                if (!match) {
                    const semesters = await this.engines.academicEngine.getSemesters();
                    const activeSem = semesters[0] || { id: 'sem_s3_26' };
                    const sub = {
                        id: `sub_prog_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                        semesterId: activeSem.id,
                        name: obj.title,
                        credits: 2,
                        difficulty: 'Moyenne',
                        notes: obj.description || ''
                    };
                    await this.engines.academicEngine.saveSubject(sub);
                    match = sub;
                }
                obj.targetType = 'subject';
                obj.targetId = match.id;
            } else if (obj.section === 'languages' && this.engines.languageEngine) {
                const existing = await this.engines.languageEngine.getLanguages();
                let match = obj.targetId ? existing.find(l => l.id === obj.targetId) : null;
                if (!match) {
                    match = existing.find(l => nTitle.includes(normText(l.name)) || normText(l.name).includes(nTitle));
                }
                if (!match) {
                    const langName = obj.title.split(':')[0].trim() || obj.title;
                    const dur = obj.dailyMinutes > 0 ? obj.dailyMinutes : 30;
                    match = await this.engines.languageEngine.saveLanguage({
                        id: `lang_prog_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                        name: langName,
                        icon: '🌍',
                        level: 'Débutant / Intermédiaire',
                        goal: obj.description || `Objectif du programme (${formatDateLabelFr(deadline)})`,
                        plan: {
                            sessionsPerWeek: 7,
                            duration: dur,
                            preferredDays: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
                        },
                        pillars: {
                            vocab: { title: 'Vocabulaire et phrases', duration: Math.max(5, Math.round(dur * 0.25)), doneToday: false },
                            listening: { title: 'Écoute active', duration: Math.max(5, Math.round(dur * 0.25)), doneToday: false },
                            pronunciation: { title: 'Prononciation', duration: Math.max(5, Math.round(dur * 0.25)), doneToday: false },
                            conversation: { title: 'Pratique / Conversation', duration: Math.max(5, dur - 3 * Math.max(5, Math.round(dur * 0.25))), doneToday: false }
                        },
                        targetMilestoneDate: deadline
                    });
                }
                obj.targetType = 'language';
                obj.targetId = match.id;
            } else if (obj.section === 'life_book' && this.engines.projectEngine) {
                const existing = await this.engines.projectEngine.getBooks();
                let match = obj.targetId ? existing.find(b => b.id === obj.targetId) : null;
                if (!match) match = existing.find(b => normText(b.title) === nTitle);
                if (!match) {
                    match = await this.engines.projectEngine.saveBook(new Book({
                        title: obj.title,
                        domain: 'lecture',
                        status: 'to_read',
                        targetDate: deadline,
                        notes: obj.description || (program ? `Livre du programme : ${program.title}` : '')
                    }));
                }
                obj.targetType = 'book';
                obj.targetId = match.id;
            } else if (obj.section === 'life_habit' && this.engines.scheduler) {
                const existing = await this.engines.scheduler.getHabits();
                let match = obj.targetId ? existing.find(h => h.id === obj.targetId) : null;
                if (!match) match = existing.find(h => normText(h.title) === nTitle);
                if (!match) {
                    match = new Habit({
                        title: obj.title,
                        domain: 'perso',
                        priority: 'medium',
                        minTime: obj.dailyMinutes > 0 ? obj.dailyMinutes : 15,
                        weeklyGoal: 7
                    });
                    await this.engines.scheduler.saveHabit(match);
                }
                obj.targetType = 'habit';
                obj.targetId = match.id;
            } else if (this.engines.projectEngine) {
                const existing = await this.engines.projectEngine.getGoals();
                let match = obj.targetId ? existing.find(g => g.id === obj.targetId) : null;
                if (!match) match = existing.find(g => normText(g.title) === nTitle);
                if (!match) {
                    match = await this.engines.projectEngine.saveGoal(new Goal({
                        title: obj.title,
                        domain: 'perso',
                        deadline,
                        progress: obj.manualCompleted ? 100 : 0,
                        milestones: obj.milestones || []
                    }));
                }
                obj.targetType = 'goal';
                obj.targetId = match.id;
            }
        } catch (err) {
            AppLogger.warn(`ProgramEngine.syncObjectiveToTarget(${obj.title}): ${err.message}`);
        }
        return obj;
    }

    /**
     * Inversement : bascule l'état ou l'avancement d'un objectif depuis le Bureau
     * et le répercute dans la section cible quand c'est pertinent.
     */
    async toggleObjectiveMilestone(programId, objectiveId, milestoneId = null) {
        const programs = await this.getPrograms();
        const prog = programs.find(p => p.id === programId);
        if (!prog) return null;
        const obj = prog.objectives.find(o => o.id === objectiveId);
        if (!obj) return null;

        if (milestoneId && Array.isArray(obj.milestones)) {
            const ms = obj.milestones.find(m => m.id === milestoneId);
            if (ms) ms.done = !ms.done;
        } else {
            obj.manualCompleted = !obj.manualCompleted;
        }

        // Répercussion sur l'entité cible liée
        try {
            if (obj.targetId) {
                if (obj.targetType === 'goal' && this.engines.projectEngine) {
                    const goals = await this.engines.projectEngine.getGoals();
                    const g = goals.find(x => x.id === obj.targetId);
                    if (g) {
                        if (obj.milestones && obj.milestones.length > 0) {
                            g.milestones = obj.milestones.map(m => ({ ...m }));
                            const doneCount = g.milestones.filter(m => m.done).length;
                            g.progress = Math.round((doneCount / g.milestones.length) * 100);
                        } else {
                            g.progress = obj.manualCompleted ? 100 : 0;
                        }
                        await this.engines.projectEngine.saveGoal(g);
                    }
                } else if (obj.targetType === 'book' && this.engines.projectEngine && !milestoneId) {
                    const books = await this.engines.projectEngine.getBooks();
                    const b = books.find(x => x.id === obj.targetId);
                    if (b) {
                        b.status = obj.manualCompleted ? 'finished' : 'to_read';
                        await this.engines.projectEngine.saveBook(b);
                    }
                } else if (obj.targetType === 'certification' && this.engines.academicEngine && !milestoneId) {
                    const certs = await this.engines.academicEngine.getCertifications();
                    const c = certs.find(x => x.id === obj.targetId);
                    if (c) {
                        c.status = obj.manualCompleted ? 'completed' : 'in_progress';
                        c.progress = obj.manualCompleted ? 100 : (c.progress || 0);
                        await this.engines.academicEngine.saveCertification(c);
                    }
                }
            }
        } catch (err) {
            AppLogger.warn(`ProgramEngine.toggleObjectiveMilestone sync error: ${err.message}`);
        }

        return await this.updateProgram(prog.id, { objectives: prog.objectives }, { syncTargets: false });
    }

    /**
     * Calcule la vue enrichie d'un Programme à partir de l'état réel de l'application
     * (synchronisation bidirectionnelle École / Langues / Vie / Check-in).
     */
    computeProgramSnapshot(program, realState = {}, referenceDate = new Date()) {
        if (!program) return null;
        const p = program instanceof Program ? program : new Program(program);
        const startDt = parseYMD(p.startDate) || referenceDate;
        const endDt = parseYMD(p.endDate) || startDt;
        const msPerDay = 86400000;
        const refDay = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
        const startDay = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate());
        const endDay = new Date(endDt.getFullYear(), endDt.getMonth(), endDt.getDate());

        const totalDays = Math.max(1, Math.round((endDay - startDay) / msPerDay) + (p.isDefaultSeed ? 0 : 1));
        const rawElapsed = Math.floor((refDay - startDay) / msPerDay) + 1;
        const daysElapsed = refDay < startDay ? 0 : Math.min(totalDays, Math.max(1, rawElapsed));
        const daysRemaining = Math.max(0, Math.ceil((endDay - refDay) / msPerDay));
        const progressDaysPercent = Math.min(100, Math.round((daysElapsed / totalDays) * 100));

        const dailyScheduledMinutes = p.objectives.reduce((acc, o) => acc + (Number(o.dailyMinutes) || 0), 0);
        const dailyTarget = p.dailyMinutesTarget !== null && p.dailyMinutesTarget > 0
            ? p.dailyMinutesTarget
            : dailyScheduledMinutes;
        const totalPlannedHours = dailyTarget > 0
            ? Math.round((dailyTarget * totalDays) / 60)
            : 0;

        const certs = Array.isArray(realState.certifications) ? realState.certifications : [];
        const projects = Array.isArray(realState.projects) ? realState.projects : [];
        const subjects = Array.isArray(realState.academicSubjects) ? realState.academicSubjects : [];
        const languages = Array.isArray(realState.userLanguages) ? realState.userLanguages : [];
        const books = Array.isArray(realState.books) ? realState.books : [];
        const habits = Array.isArray(realState.userHabits) ? realState.userHabits : [];
        const goals = Array.isArray(realState.goals) ? realState.goals : [];
        const checkIn = realState.todayCheckIn || {};

        const enrichedObjectives = p.objectives.map((rawObj, index) => {
            const obj = rawObj instanceof ProgramObjective ? rawObj : new ProgramObjective(rawObj);
            const meta = getProgramSectionMeta(obj.section);
            let doneCount = 0;
            let totalCount = obj.targetCount || 0;
            let progressPercent = obj.manualCompleted ? 100 : 0;
            let countLabel = '';
            let liveDescription = obj.description;

            if (obj.section === 'academic_cert') {
                if (obj.linkAllOfType) {
                    doneCount = certs.filter(c => c && c.status === 'completed').length;
                    totalCount = certs.length || obj.targetCount || 4;
                    progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
                    countLabel = `${doneCount}/${totalCount}`;
                } else {
                    const cert = certs.find(c => c && (c.id === obj.targetId || normText(c.title) === normText(obj.title)));
                    if (cert) {
                        const modTotal = Number(cert.totalModules) || 0;
                        const modDone = Number(cert.completedModules) || 0;
                        progressPercent = cert.status === 'completed'
                            ? 100
                            : (typeof cert.progress === 'number' && cert.progress > 0
                                ? Math.round(cert.progress)
                                : (modTotal > 0 ? Math.round((modDone / modTotal) * 100) : 0));
                        countLabel = cert.status === 'completed'
                            ? 'Validée ✅'
                            : (modTotal > 0 ? `${modDone}/${modTotal} mod.` : `${progressPercent}%`);
                    } else {
                        countLabel = obj.manualCompleted ? 'Fait ✅' : 'À faire';
                    }
                }
            } else if (obj.section === 'academic_project') {
                const proj = projects.find(pr => pr && (pr.id === obj.targetId || normText(pr.title) === normText(obj.title)));
                if (proj) {
                    const steps = Array.isArray(proj.steps) ? proj.steps : [];
                    const doneSteps = steps.filter(s => s && (s.completed || s.status === 'done')).length;
                    totalCount = steps.length || obj.targetCount || 1;
                    doneCount = doneSteps;
                    progressPercent = proj.status === 'completed'
                        ? 100
                        : (steps.length > 0 ? Math.round((doneSteps / steps.length) * 100) : (obj.manualCompleted ? 100 : 0));
                    countLabel = steps.length > 0
                        ? (p.isDefaultSeed ? `${steps.length} Modules` : `${doneSteps}/${steps.length} étapes`)
                        : `${progressPercent}%`;
                    if (p.isDefaultSeed && Array.isArray(proj.ideationStudies)) {
                        const chosenIdea = proj.ideationStudies.find(i => i.chosen);
                        if (chosenIdea) liveDescription = `Sujet validé : ${chosenIdea.title}`;
                    }
                } else {
                    countLabel = obj.manualCompleted ? 'Fait ✅' : `${progressPercent}%`;
                }
            } else if (obj.section === 'academic_subject') {
                const sub = subjects.find(s => s && (s.id === obj.targetId || normText(s.name || s.title) === normText(obj.title)));
                if (sub) {
                    const hasGrade = typeof sub.grade === 'number';
                    if (hasGrade) {
                        progressPercent = Math.min(100, Math.round((sub.grade / 20) * 100));
                        countLabel = `${sub.grade.toFixed(1)}/20`;
                    } else if (obj.milestones && obj.milestones.length > 0) {
                        const doneMs = obj.milestones.filter(m => m.done).length;
                        progressPercent = Math.round((doneMs / obj.milestones.length) * 100);
                        countLabel = `${doneMs}/${obj.milestones.length} jalons`;
                    } else {
                        countLabel = sub.credits ? `${sub.credits} crédits` : 'En cours';
                    }
                } else {
                    countLabel = obj.manualCompleted ? 'Fait ✅' : 'En cours';
                }
            } else if (obj.section === 'languages') {
                const lang = languages.find(l => l && (l.id === obj.targetId || normText(obj.title).includes(normText(l.name))));
                if (lang && lang.pillars) {
                    const pilList = Object.values(lang.pillars);
                    doneCount = pilList.filter(pi => pi && pi.doneToday).length;
                    totalCount = pilList.length || 4;
                    progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
                    countLabel = `${doneCount}/${totalCount} piliers`;
                } else {
                    countLabel = obj.manualCompleted ? 'Fait ✅' : 'Actif';
                }
            } else if (obj.section === 'life_book') {
                if (obj.linkAllOfType) {
                    doneCount = books.filter(b => b && (b.status === 'finished' || b.status === 'completed')).length;
                    totalCount = books.length;
                    progressPercent = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
                    countLabel = `${doneCount}/${totalCount} lus`;
                    liveDescription = totalCount > 0
                        ? `${totalCount} livres au programme${obj.dailyMinutes > 0 ? ` • ${obj.dailyMinutes} min/j` : ''}`
                        : 'Ajoutez vos livres dans Vie';
                } else {
                    const book = books.find(b => b && (b.id === obj.targetId || normText(b.title) === normText(obj.title)));
                    if (book) {
                        progressPercent = book.status === 'finished' || book.status === 'completed'
                            ? 100
                            : (book.totalPages > 0 ? Math.round(((book.pagesRead || 0) / book.totalPages) * 100)
                                : (book.totalChapters > 0 ? Math.round(((book.chaptersRead || 0) / book.totalChapters) * 100) : 0));
                        countLabel = book.status === 'finished' ? 'Lu ✅' : `${progressPercent}%`;
                    } else {
                        countLabel = obj.manualCompleted ? 'Lu ✅' : 'À lire';
                    }
                }
            } else if (obj.section === 'life_habit') {
                const habit = habits.find(h => h && (h.id === obj.targetId || normText(h.title) === normText(obj.title)));
                if (habit) {
                    progressPercent = habit.completedToday ? 100 : (Number(habit.streak) > 0 ? Math.min(90, habit.streak * 15) : 0);
                    countLabel = habit.completedToday
                        ? `Fait (${habit.streak || 1}j 🔥)`
                        : `Série ${habit.streak || 0}j`;
                } else {
                    countLabel = obj.manualCompleted ? 'Fait ✅' : 'Quotidien';
                }
            } else if (obj.section === 'daily_steps') {
                const perso = checkIn.personalStep || { done: false };
                const pro = checkIn.professionalStep || { done: false };
                doneCount = (perso.done ? 1 : 0) + (pro.done ? 1 : 0);
                totalCount = 2;
                progressPercent = Math.round((doneCount / 2) * 100);
                countLabel = `${doneCount}/2 pas`;
                liveDescription = `👤 Perso: ${perso.done ? '✅ Fait' : '⏳ À faire'} · 💼 Pro: ${pro.done ? '✅ Fait' : '⏳ À faire'}`;
            } else {
                // bureau_goal (objectif libre / jalons)
                const goal = goals.find(g => g && (g.id === obj.targetId || normText(g.title) === normText(obj.title)));
                if (goal) {
                    if (Array.isArray(goal.milestones) && goal.milestones.length > 0) {
                        const doneMs = goal.milestones.filter(m => m.done).length;
                        progressPercent = Math.round((doneMs / goal.milestones.length) * 100);
                        countLabel = `${doneMs}/${goal.milestones.length} jalons`;
                    } else {
                        progressPercent = Math.round(Number(goal.progress) || (obj.manualCompleted ? 100 : 0));
                        countLabel = `${progressPercent}%`;
                    }
                } else if (obj.milestones && obj.milestones.length > 0) {
                    const doneMs = obj.milestones.filter(m => m.done).length;
                    progressPercent = Math.round((doneMs / obj.milestones.length) * 100);
                    countLabel = `${doneMs}/${obj.milestones.length} jalons`;
                } else {
                    countLabel = obj.manualCompleted ? 'Atteint ✅' : `${progressPercent}%`;
                }
            }

            return {
                ...obj.toJSON(),
                axisTag: obj.axisLabel || `Objectif ${index + 1}`,
                icon: meta.icon,
                route: meta.route,
                routeLabel: meta.routeLabel,
                sectionLabel: meta.label,
                sectionShortLabel: meta.shortLabel,
                doneCount,
                totalCount,
                progressPercent,
                countLabel,
                liveDescription,
                deadlineLabel: obj.deadline ? formatDateLabelFr(obj.deadline) : null
            };
        });

        const avgCompletionPercent = enrichedObjectives.length > 0
            ? Math.round(enrichedObjectives.reduce((acc, o) => acc + o.progressPercent, 0) / enrichedObjectives.length)
            : 0;

        return {
            ...p.toJSON(),
            totalDays,
            daysElapsed,
            daysRemaining,
            progressDaysPercent,
            dailyScheduledMinutes,
            dailyTargetMinutes: dailyTarget,
            totalPlannedHours,
            avgCompletionPercent,
            startDateLabel: formatDateLabelFr(p.startDate),
            endDateLabel: formatDateLabelFr(p.endDate),
            schedulableObjectivesCount: enrichedObjectives.filter(o => o.dailyMinutes > 0).length,
            objectives: enrichedObjectives
        };
    }

    static getSectionsCatalog() {
        return Object.values(PROGRAM_SECTIONS).filter(s => s.key !== 'daily_steps');
    }
}
