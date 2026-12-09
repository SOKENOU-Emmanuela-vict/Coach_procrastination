/**
 * Catalogue des destinations possibles pour un objectif de Programme.
 * Permet de router automatiquement chaque objectif vers sa section (École, Langues, Vie, Bureau)
 * tout en gardant un affichage unifié et une synchronisation bidirectionnelle.
 */
export const PROGRAM_SECTIONS = {
    academic_cert: {
        key: 'academic_cert',
        label: 'École · Certification / Formation',
        shortLabel: 'Certification',
        route: 'academic',
        routeLabel: 'École',
        targetType: 'certification',
        eventType: 'formation',
        icon: 'bi-mortarboard'
    },
    academic_project: {
        key: 'academic_project',
        label: 'École · Projet',
        shortLabel: 'Projet',
        route: 'academic',
        routeLabel: 'Projet',
        targetType: 'project',
        eventType: 'projet',
        icon: 'bi-cpu'
    },
    academic_subject: {
        key: 'academic_subject',
        label: 'École · Matière / Révisions',
        shortLabel: 'Matière',
        route: 'academic',
        routeLabel: 'École',
        targetType: 'subject',
        eventType: 'cours',
        icon: 'bi-journal-code'
    },
    languages: {
        key: 'languages',
        label: 'Langues',
        shortLabel: 'Langue',
        route: 'languages',
        routeLabel: 'Langues',
        targetType: 'language',
        eventType: 'langue',
        icon: 'bi-globe'
    },
    life_book: {
        key: 'life_book',
        label: 'Vie · Lecture / Livre',
        shortLabel: 'Lecture',
        route: 'life',
        routeLabel: 'Lectures',
        targetType: 'book',
        eventType: 'lecture',
        icon: 'bi-book'
    },
    life_habit: {
        key: 'life_habit',
        label: 'Vie · Habitude / Bien-être',
        shortLabel: 'Habitude',
        route: 'life',
        routeLabel: 'Vie',
        targetType: 'habit',
        eventType: 'habitude',
        icon: 'bi-repeat'
    },
    bureau_goal: {
        key: 'bureau_goal',
        label: 'Vie / Bureau · Objectif libre',
        shortLabel: 'Objectif',
        route: 'life',
        routeLabel: 'Vie',
        targetType: 'goal',
        eventType: 'objectif',
        icon: 'bi-bullseye'
    },
    daily_steps: {
        key: 'daily_steps',
        label: 'Vie · Deux Pas Quotidiens',
        shortLabel: 'Bilan',
        route: 'life',
        routeLabel: 'Vie',
        targetType: 'daily_steps',
        eventType: 'bilan',
        icon: 'bi-check2-circle'
    }
};

export function getProgramSectionMeta(sectionKey) {
    return PROGRAM_SECTIONS[sectionKey] || PROGRAM_SECTIONS.bureau_goal;
}

export class ProgramObjective {
    constructor(config = {}) {
        const sectionMeta = getProgramSectionMeta(config.section);
        this.id = config.id || `pobj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        this.title = String(config.title || '').trim();
        this.description = String(config.description || '').trim();
        this.section = sectionMeta.key;
        this.targetType = config.targetType || sectionMeta.targetType;
        this.targetId = config.targetId || null;
        this.targetIds = Array.isArray(config.targetIds) ? [...config.targetIds] : [];
        this.dailyMinutes = Math.max(0, Number(config.dailyMinutes) || 0);
        this.deadline = config.deadline || null;
        this.targetCount = config.targetCount !== undefined && config.targetCount !== null && config.targetCount !== ''
            ? Math.max(1, Number(config.targetCount) || 1)
            : null;
        this.unit = String(config.unit || '').trim();
        this.milestones = Array.isArray(config.milestones)
            ? config.milestones.map((m, idx) => (typeof m === 'string'
                ? { id: `ms_${idx + 1}`, title: m, done: false }
                : { id: m.id || `ms_${idx + 1}`, title: String(m.title || '').trim(), done: Boolean(m.done) }))
            : [];
        this.linkAllOfType = Boolean(config.linkAllOfType);
        this.manualCompleted = Boolean(config.manualCompleted);
        this.resourceLink = config.resourceLink || null;
        this.axisLabel = config.axisLabel || null;
    }

    toJSON() {
        return {
            id: this.id,
            title: this.title,
            description: this.description,
            section: this.section,
            targetType: this.targetType,
            targetId: this.targetId,
            targetIds: this.targetIds,
            dailyMinutes: this.dailyMinutes,
            deadline: this.deadline,
            targetCount: this.targetCount,
            unit: this.unit,
            milestones: this.milestones,
            linkAllOfType: this.linkAllOfType,
            manualCompleted: this.manualCompleted,
            resourceLink: this.resourceLink,
            axisLabel: this.axisLabel
        };
    }
}

export class Program {
    constructor(config = {}) {
        const nowIso = new Date().toISOString();
        this.id = config.id || `prog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        this.title = String(config.title || 'Nouveau Programme').trim();
        this.description = String(config.description || '').trim();
        this.startDate = config.startDate || nowIso.slice(0, 10);
        this.endDate = config.endDate || config.startDate || nowIso.slice(0, 10);
        this.status = config.status === 'archived' || config.status === 'draft' ? config.status : 'active';
        this.dailyMinutesTarget = config.dailyMinutesTarget !== undefined && config.dailyMinutesTarget !== null && config.dailyMinutesTarget !== ''
            ? Math.max(0, Number(config.dailyMinutesTarget) || 0)
            : null;
        this.isDefaultSeed = Boolean(config.isDefaultSeed);
        this.objectives = Array.isArray(config.objectives)
            ? config.objectives.map(o => (o instanceof ProgramObjective ? o : new ProgramObjective(o)))
            : [];
        this.createdAt = config.createdAt || nowIso;
        this.updatedAt = config.updatedAt || nowIso;
        this.archivedAt = config.archivedAt || null;
    }

    toJSON() {
        return {
            id: this.id,
            title: this.title,
            description: this.description,
            startDate: this.startDate,
            endDate: this.endDate,
            status: this.status,
            dailyMinutesTarget: this.dailyMinutesTarget,
            isDefaultSeed: this.isDefaultSeed,
            objectives: this.objectives.map(o => (o instanceof ProgramObjective ? o.toJSON() : new ProgramObjective(o).toJSON())),
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            archivedAt: this.archivedAt
        };
    }
}
