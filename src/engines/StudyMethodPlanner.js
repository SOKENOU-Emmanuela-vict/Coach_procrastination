import { Event } from '../models/Event.js';
import { AppLogger } from '../utils/AppLogger.js';

/**
 * Catalogue des méthodes de révision adaptées au type de matière, avec cadence de travail et pauses incluses.
 */
export const SUBJECT_STUDY_PROFILES = {
    math_theory: {
        category: 'math_theory',
        label: 'Mathématiques & Théorie formelle',
        methodName: 'Cycle Actif Math (50m + 10m pause)',
        workMinutes: 50,
        breakMinutes: 10,
        minWorkMinutes: 30,
        breakTips: [
            'Pause sans écran : lève-toi, bois un verre d’eau et repose ta vue loin de la feuille.',
            'Aère-toi 10 min, respire profondément : laisse ton cerveau consolider les démonstrations.'
        ],
        steps: [
            {
                phase: 'Récupération active du cours',
                instruction: 'Ferme le cours et restitue sur feuille blanche les définitions, axiomes et théorèmes clés, puis vérifie les oublis.'
            },
            {
                phase: 'Pratique délibérée & démonstrations',
                instruction: 'Résous des exercices gradués et démonstrations sans regarder le corrigé ; note précisément chaque point de blocage.'
            },
            {
                phase: 'Problèmes types & fiche d’erreurs',
                instruction: 'Traite un exercice complet en conditions d’examen chronométrées et synthétise les pièges à éviter.'
            },
            {
                phase: 'Reprise à froid & consolidation',
                instruction: 'Refais sans aide les deux exercices les plus difficiles ratés plus tôt et trace la carte des méthodes.'
            }
        ]
    },
    coding_practice: {
        category: 'coding_practice',
        label: 'Programmation, Algorithmes & TP',
        methodName: 'Sprint Code & Débogage (50m + 10m pause)',
        workMinutes: 50,
        breakMinutes: 10,
        minWorkMinutes: 30,
        breakTips: [
            'Pause hors écran : éloigne-toi du clavier et repose tes yeux pour débloquer la suite.',
            'Marche 10 min sans téléphone : le cerveau résout mieux les bugs en arrière-plan.'
        ],
        steps: [
            {
                phase: 'Modélisation & cas sur papier',
                instruction: 'Trace à la main la structure des données, la complexité et les cas limites avant de toucher au clavier.'
            },
            {
                phase: 'Implémentation active sans support',
                instruction: 'Code les fonctions clés de mémoire, compile et valide chaque module unitairement.'
            },
            {
                phase: 'Tests limites & refactorisation',
                instruction: 'Soumets ton code à des entrées limites, corrige les bugs et rédige un mini-résumé des patterns utilisés.'
            }
        ]
    },
    conceptual_theory: {
        category: 'conceptual_theory',
        label: 'Concepts, IA & Génie Logiciel',
        methodName: 'Méthode Feynman & Active Recall (45m + 10m pause)',
        workMinutes: 45,
        breakMinutes: 10,
        minWorkMinutes: 25,
        breakTips: [
            'Pause cognitive de 10 min : zéro lecture, laisse les concepts se structurer.',
            'Pause active : étire-toi et bois de l’eau avant le prochain bloc.'
        ],
        steps: [
            {
                phase: 'Technique de Feynman (cours fermé)',
                instruction: 'Explique les notions clés avec tes propres mots et un schéma simple ; repère ce que tu n’arrives pas à formuler.'
            },
            {
                phase: 'Fiches Q/R & cas d’usage concrets',
                instruction: 'Transforme chaque notion en question/réponse active reliée à un cas réel.'
            },
            {
                phase: 'Auto-test chronométré',
                instruction: 'Réponds sans notes à une série de questions types et corrige immédiatement tes lacunes.'
            }
        ]
    },
    language: {
        category: 'language',
        label: 'Langues vivantes',
        methodName: 'Immersion Rythmée (30m + 5m pause)',
        workMinutes: 30,
        breakMinutes: 5,
        minWorkMinutes: 20,
        breakTips: [
            'Pause courte de 5 min avant de changer d’activité linguistique.'
        ],
        steps: [
            {
                phase: 'Vocabulaire actif & répétition espacée',
                instruction: 'Révise les cartes actives et rédige 5 phrases personnelles.'
            },
            {
                phase: 'Écoute active & shadowing',
                instruction: 'Écoute un court extrait et répète à voix haute en imitant le rythme.'
            },
            {
                phase: 'Production guidée',
                instruction: 'Parle ou écris 10 minutes sur un thème sans traducteur, puis corrige.'
            }
        ]
    },
    general: {
        category: 'general',
        label: 'Révision structurée',
        methodName: 'Blocs Focus Adaptés (45m + 10m pause)',
        workMinutes: 45,
        breakMinutes: 10,
        minWorkMinutes: 25,
        breakTips: [
            'Pause de récupération de 10 min loin des écrans.'
        ],
        steps: [
            {
                phase: 'Récupération active',
                instruction: 'Note tout ce que tu retiens sans support, puis complète uniquement les manques.'
            },
            {
                phase: 'Application ciblée',
                instruction: 'Travaille directement sur des exercices ou cas pratiques représentatifs.'
            },
            {
                phase: 'Synthèse & mémorisation',
                instruction: 'Résume les 3 idées essentielles du bloc sur une fiche courte.'
            }
        ]
    }
};

function normalizeText(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

export function timeToMinutes(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return null;
    const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function minutesToTime(totalMinutes) {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function roundUpMinutes(minutes, step = 5) {
    return Math.ceil(minutes / step) * step;
}

/**
 * Détermine la catégorie méthodologique d'une matière à partir de son id, son code, son nom ou ses composantes.
 * @param {Object|string} subjectOrName
 * @returns {Object} profil issu de SUBJECT_STUDY_PROFILES
 */
export function resolveStudyMethodProfile(subjectOrName) {
    const subj = typeof subjectOrName === 'string'
        ? { name: subjectOrName }
        : (subjectOrName || {});

    const hay = normalizeText([
        subj.id,
        subj.code,
        subj.name,
        subj.title,
        ...(Array.isArray(subj.components) ? subj.components.map(c => `${c.code || ''} ${c.name || ''} ${c.type || ''}`) : [])
    ].join(' '));

    if (!hay) return SUBJECT_STUDY_PROFILES.general;

    if (/\b(anglais|english|espagnol|spanish|allemand|german|italien|langues?)\b/.test(hay)) {
        return SUBJECT_STUDY_PROFILES.language;
    }

    if (/(\bmth\d*|\bmath|\balgebr|\banalyse\b|\bcalcul|\bstatisti|\bprobabil|\bgeometr|\blogique)/.test(hay)) {
        return SUBJECT_STUDY_PROFILES.math_theory;
    }

    if (/(\binf132[236]\b|\bjava\b|c\+\+|\bpython\b|\bc\b|\bpoo\b|oriente[e]?\s*objet|structures?\s+de\s+donn|\balgo|\bweb\b|\bhtml\b|\bcss\b|\bjs\b|\bsql\b|base[s]?\s+de\s+donn|\bprogramm|\bcoding|\bcode\b|\btp\b|\barduino|\biot\b|\besp32|\belectroniq|\bcapteur)/.test(hay)) {
        return SUBJECT_STUDY_PROFILES.coding_practice;
    }

    if (/(\binf132[57]\b|\bia\b|intelligence\s+artificielle|genie\s+logiciel|\bscrum\b|\bagile\b|\bmanagement|\barchi|\breseau|\bsysteme|\bconcept)/.test(hay)) {
        return SUBJECT_STUDY_PROFILES.conceptual_theory;
    }

    const hasPracticeOnly = Array.isArray(subj.components)
        && subj.components.length > 0
        && subj.components.every(c => c.type === 'practice');
    if (hasPracticeOnly) return SUBJECT_STUDY_PROFILES.coding_practice;

    return SUBJECT_STUDY_PROFILES.general;
}

/**
 * Planificateur de blocs de révision adaptés à la matière, avec pauses explicites incluses.
 */
export class StudyMethodPlanner {
    constructor(planningEngine, storageProvider, options = {}) {
        this.planningEngine = planningEngine;
        this.storage = storageProvider;
        this.nowProvider = options.nowProvider || (() => new Date());
    }

    /**
     * Génère la séquence alternée (travail + pause) dans un intervalle continu [segStart, segEnd].
     * Garantit de ne jamais terminer sur une pause isolée à la fin de l'intervalle.
     */
    static buildBlocksForInterval(segStart, segEnd, profile, { includeBreaks = true, startStepIndex = 0 } = {}) {
        const blocks = [];
        let cursor = segStart;
        let stepIdx = startStepIndex;
        const totalAvail = segEnd - segStart;

        if (totalAvail < profile.minWorkMinutes) {
            return blocks;
        }

        const workLen = profile.workMinutes;
        const breakLen = includeBreaks ? profile.breakMinutes : 0;

        while (cursor < segEnd) {
            const remaining = segEnd - cursor;
            if (remaining < profile.minWorkMinutes) break;

            let thisWork = Math.min(workLen, remaining);
            const afterWork = remaining - thisWork;

            // Éviter de laisser un résidu inutilisable (< minWorkMinutes + breakLen) juste avant la fin
            if (afterWork > 0 && afterWork < (breakLen + profile.minWorkMinutes)) {
                // Si on tient entre workLen et workLen + 15 min, on absorbe pour coller proprement à segEnd ;
                // sinon si c'est plus petit qu'un nouveau cycle mais qu'il reste juste assez pour une pause courte + bloc final, on ajuste.
                if (afterWork <= 15) {
                    thisWork = remaining;
                }
            }

            const step = profile.steps[stepIdx % profile.steps.length];
            blocks.push({
                kind: 'work',
                startMin: cursor,
                endMin: cursor + thisWork,
                duration: thisWork,
                phase: step.phase,
                instruction: step.instruction,
                stepNumber: stepIdx + 1
            });
            cursor += thisWork;
            stepIdx += 1;

            if (includeBreaks && breakLen > 0) {
                const remAfterWork = segEnd - cursor;
                if (remAfterWork >= breakLen + profile.minWorkMinutes) {
                    const tip = profile.breakTips[(stepIdx - 1) % profile.breakTips.length]
                        || 'Pause active sans écran pour recharger la concentration.';
                    blocks.push({
                        kind: 'break',
                        startMin: cursor,
                        endMin: cursor + breakLen,
                        duration: breakLen,
                        phase: 'Pause récupération',
                        instruction: tip,
                        stepNumber: stepIdx
                    });
                    cursor += breakLen;
                } else {
                    break;
                }
            }
        }

        return blocks;
    }

    /**
     * Déplace ou remplace les événements flexibles non verrouillés qui bloqueraient la fenêtre demandée
     * (cours, examens et événements verrouillés ne sont jamais touchés).
     */
    async _freeWindowIfNeeded(dateStr, winStartMin, winEndMin, profile) {
        const allEvents = await this.planningEngine.getEvents();
        const sameDay = allEvents.filter(e => e && e.date === dateStr && e.startTime && e.endTime);

        const isFixed = (ev) => {
            const t = String(ev.type || '').toLowerCase();
            return ev.lockStatus === 'locked'
                || ev.source === 'school_schedule'
                || ['course', 'cours', 'class', 'classe', 'cm', 'td', 'tp', 'exam', 'examen', 'cc'].includes(t);
        };

        // Toujours supprimer d'abord les anciens blocs générés par ce même planificateur dans la plage cible (idempotence)
        const overlappingOwn = sameDay.filter(ev => {
            if (ev.source !== 'focused_method_day') return false;
            const s = timeToMinutes(ev.startTime);
            const e = timeToMinutes(ev.endTime);
            return s !== null && e !== null && s < winEndMin && e > winStartMin;
        });

        for (const ev of overlappingOwn) {
            await this.planningEngine.deleteEvent(ev.id);
        }

        const fixedIntervals = sameDay
            .filter(ev => isFixed(ev))
            .map(ev => ({ start: timeToMinutes(ev.startTime), end: timeToMinutes(ev.endTime) }))
            .filter(it => it.start !== null && it.end !== null);

        const computeFreeInWindow = async () => {
            const rawSlots = await this.planningEngine.getAvailableSlots(dateStr, { subtractFlexible: true });
            const clipped = [];
            for (const slot of rawSlots) {
                const s = Math.max(winStartMin, timeToMinutes(slot.startTime));
                const e = Math.min(winEndMin, timeToMinutes(slot.endTime));
                if (e - s >= profile.minWorkMinutes) {
                    clipped.push({ start: s, end: e });
                }
            }
            return clipped;
        };

        // Si la fenêtre contient des blocs flexibles non verrouillés (ex: Programme 3h auto-généré),
        // on les décale après winEndMin pour libérer une plage continue de révision dédiée à la matière.
        const currentEvents = await this.planningEngine.getEvents();
        const overlappingFlex = currentEvents.filter(ev => {
            if (!ev || ev.date !== dateStr || !ev.startTime || !ev.endTime) return false;
            if (isFixed(ev)) return false;
            const s = timeToMinutes(ev.startTime);
            const e = timeToMinutes(ev.endTime);
            return s !== null && e !== null && s < winEndMin && e > winStartMin;
        });

        if (overlappingFlex.length > 0) {
            let laterSlots = (await this.planningEngine.getAvailableSlots(dateStr, { subtractFlexible: true }))
                .map(s => ({
                    start: Math.max(winEndMin, timeToMinutes(s.startTime)),
                    end: timeToMinutes(s.endTime)
                }))
                .filter(s => s.end > s.start);

            if (laterSlots.length === 0 && winEndMin < 22 * 60) {
                const blockedAfter = sameDay
                    .filter(ev => !overlappingFlex.some(o => o.id === ev.id) && ev.startTime && ev.endTime)
                    .map(ev => ({ start: timeToMinutes(ev.startTime), end: timeToMinutes(ev.endTime) }))
                    .filter(b => b.start !== null && b.end !== null && b.end > winEndMin)
                    .sort((a, b) => a.start - b.start);
                let cur = winEndMin;
                for (const b of blockedAfter) {
                    if (b.start > cur) laterSlots.push({ start: cur, end: Math.min(22 * 60, b.start) });
                    cur = Math.max(cur, b.end);
                }
                if (cur < 22 * 60) laterSlots.push({ start: cur, end: 22 * 60 });
                laterSlots = laterSlots.filter(s => s.end > s.start);
            }

            for (const ev of overlappingFlex) {
                const dur = Math.max(15, (timeToMinutes(ev.endTime) - timeToMinutes(ev.startTime)) || ev.duration || 30);
                let placed = false;
                for (const slot of laterSlots) {
                    if (slot.end - slot.start >= dur) {
                        const updated = new Event({
                            ...ev,
                            startTime: minutesToTime(slot.start),
                            endTime: minutesToTime(slot.start + dur),
                            duration: dur
                        });
                        await this.planningEngine.saveEvent(updated);
                        slot.start += dur + 5;
                        placed = true;
                        break;
                    }
                }
                if (!placed) {
                    await this.planningEngine.deleteEvent(ev.id);
                }
            }
        }

        let clipped = await computeFreeInWindow();

        // Fallback ultime si aucune fenêtre PlanningEngine configurée pour la journée mais aucun cours fixe ne bloque
        if (clipped.length === 0) {
            const blockedByFixed = fixedIntervals.some(f => f.start < winEndMin && f.end > winStartMin);
            if (!blockedByFixed && winEndMin - winStartMin >= profile.minWorkMinutes) {
                clipped = [{ start: winStartMin, end: winEndMin }];
            }
        }

        return clipped;
    }

    /**
     * Planifie des blocs de révision méthodologiques (avec pauses incluses) pour une matière sur une journée donnée.
     */
    async scheduleFocusedRevisionDay({
        subjectId = null,
        subjectName = 'Matière',
        subjectCode = null,
        subject = null,
        dateStr = null,
        startTime = null,
        endTime = null,
        includeBreaks = true
    } = {}) {
        const now = this.nowProvider();
        const targetDate = dateStr || now.toLocaleDateString('fr-CA');

        let resolvedSubject = subject;
        if (!resolvedSubject && this.storage && typeof this.storage.loadData === 'function') {
            const allSubjects = (await this.storage.loadData('acad_subjects')) || [];
            if (subjectId) {
                resolvedSubject = allSubjects.find(s => s && s.id === subjectId) || null;
            }
            if (!resolvedSubject && subjectName) {
                const needle = normalizeText(subjectName);
                resolvedSubject = allSubjects.find(s => normalizeText(s.name).includes(needle) || normalizeText(s.code) === needle) || null;
            }
        }

        const effectiveName = (resolvedSubject && resolvedSubject.name) || subjectName || 'Révision ciblée';
        const effectiveId = (resolvedSubject && resolvedSubject.id) || subjectId || null;
        const effectiveCode = (resolvedSubject && resolvedSubject.code) || subjectCode || null;
        const profile = resolveStudyMethodProfile(resolvedSubject || { name: effectiveName, code: effectiveCode, id: effectiveId });

        let winStartMin = startTime ? timeToMinutes(startTime) : null;
        if (winStartMin === null) {
            if (targetDate === now.toLocaleDateString('fr-CA')) {
                const nowMin = now.getHours() * 60 + now.getMinutes();
                winStartMin = Math.max(8 * 60, roundUpMinutes(nowMin, 5));
            } else {
                winStartMin = 8 * 60 + 30;
            }
        }

        let winEndMin = endTime ? timeToMinutes(endTime) : null;
        if (winEndMin === null) {
            // Sans borne de fin explicite : viser 3 cycles de la matière dans la journée (plafond 21:00)
            const targetSpan = 3 * profile.workMinutes + (includeBreaks ? 2 * profile.breakMinutes : 0);
            winEndMin = Math.min(21 * 60, Math.max(winStartMin + profile.minWorkMinutes, winStartMin + targetSpan));
        }

        if (winEndMin - winStartMin < profile.minWorkMinutes) {
            return {
                scheduled: [],
                workBlocks: [],
                breakBlocks: [],
                totalWorkMinutes: 0,
                totalBreakMinutes: 0,
                subjectName: effectiveName,
                profile,
                reason: `Créneau disponible insuffisant avant ${minutesToTime(winEndMin)}.`
            };
        }

        const freeIntervals = await this._freeWindowIfNeeded(targetDate, winStartMin, winEndMin, profile);
        const created = [];
        let globalStepIdx = 0;

        for (const interval of freeIntervals) {
            const blocks = StudyMethodPlanner.buildBlocksForInterval(interval.start, interval.end, profile, {
                includeBreaks,
                startStepIndex: globalStepIdx
            });

            for (const b of blocks) {
                const startStr = minutesToTime(b.startMin);
                const endStr = minutesToTime(b.endMin);
                const isBreak = b.kind === 'break';
                const ev = new Event({
                    id: `ev_fm_${Date.now()}_${created.length}_${Math.floor(Math.random() * 1000)}`,
                    title: isBreak
                        ? `Pause (${b.duration}m) — ${effectiveName}`
                        : `Révision ${effectiveName} — Bloc ${b.stepNumber} : ${b.phase}`,
                    type: isBreak ? 'break' : 'revision',
                    date: targetDate,
                    startTime: startStr,
                    endTime: endStr,
                    targetDuration: b.duration,
                    duration: b.duration,
                    lockStatus: 'flexible',
                    priority: isBreak ? 'medium' : 'high',
                    subjectId: isBreak ? null : effectiveId,
                    source: 'focused_method_day',
                    studyMethod: {
                        category: profile.category,
                        methodName: profile.methodName,
                        phase: b.phase,
                        subjectName: effectiveName
                    },
                    notes: b.instruction
                });
                await this.planningEngine.saveEvent(ev);
                created.push(ev);
                if (!isBreak) globalStepIdx += 1;
            }
        }

        const workBlocks = created.filter(e => e.type !== 'break');
        const breakBlocks = created.filter(e => e.type === 'break');
        const totalWorkMinutes = workBlocks.reduce((s, e) => s + (e.duration || 0), 0);
        const totalBreakMinutes = breakBlocks.reduce((s, e) => s + (e.duration || 0), 0);

        AppLogger.info(`StudyMethodPlanner: ${workBlocks.length} blocs travail (${totalWorkMinutes}m) + ${breakBlocks.length} pauses (${totalBreakMinutes}m) planifiés pour ${effectiveName} le ${targetDate}.`);

        return {
            scheduled: created,
            workBlocks,
            breakBlocks,
            totalWorkMinutes,
            totalBreakMinutes,
            dateStr: targetDate,
            startTime: workBlocks.length ? workBlocks[0].startTime : minutesToTime(winStartMin),
            endTime: created.length ? created[created.length - 1].endTime : minutesToTime(winEndMin),
            subjectId: effectiveId,
            subjectName: effectiveName,
            profile
        };
    }
}
