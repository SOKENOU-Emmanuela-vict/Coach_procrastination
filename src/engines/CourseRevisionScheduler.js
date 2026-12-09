import { Event } from '../models/Event.js';
import { getProgramSectionMeta } from '../models/Program.js';
import { parseLocalDate, toLocalDateStr, addDaysStr, timeToMinutes } from '../utils/dateUtils.js';

/**
 * Planificateur automatique de révisions de cours post-cours dans les créneaux libres.
 * Règle : pour chaque cours suivi dans la semaine (emploi du temps), planifier une séance
 * de révision / consolidation (ex: 60 min) dans un créneau libre de la semaine (après-midi
 * sans cours, soirée, mercredi ou week-end), sans collision avec les cours obligatoires ni le sommeil.
 */
export class CourseRevisionScheduler {
    constructor({ planningEngine, planningIntelligence = null, storage = null, programEngine = null } = {}) {
        this.planningEngine = planningEngine;
        this.planningIntelligence = planningIntelligence;
        this.storage = storage;
        this.programEngine = programEngine;
    }

    _minutesToTime(min) {
        const h = Math.floor(min / 60);
        const m = min % 60;
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }

    /**
     * Détermine le début de la semaine (lundi) à partir d'une date (ou de la date du jour).
     */
    static mondayOf(dateStr) {
        const d = parseLocalDate(dateStr || toLocalDateStr(new Date()));
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.setDate(diff));
        return toLocalDateStr(monday);
    }

    /**
     * Planifie des séances de révision pour tous les cours de la semaine cible dans les créneaux libres.
     * @param {Object} options
     * @param {string} [options.weekStart] - YYYY-MM-DD (lundi)
     * @param {string} [options.weekEnd] - YYYY-MM-DD (dimanche)
     * @param {number} [options.durationMinutes] - Durée par séance (défaut 60 min)
     * @returns {Promise<{ success: boolean, scheduled: Array, count: number, message: string }>}
     */
    async scheduleWeeklyRevisions({ weekStart = null, weekEnd = null, durationMinutes = 60 } = {}) {
        if (!this.planningEngine) {
            return { success: false, scheduled: [], count: 0, message: "PlanningEngine non disponible" };
        }

        const start = weekStart || CourseRevisionScheduler.mondayOf();
        const end = weekEnd || addDaysStr(start, 6);

        // 1. Récupérer tous les événements existants de la semaine
        const allEvents = (await this.planningEngine.getEvents()) || [];
        const weekEvents = allEvents.filter(e => e.date && e.date >= start && e.date <= end);

        // 2. Identifier les cours de l'emploi du temps
        const courseEvents = weekEvents.filter(e => 
            e.source === 'school_schedule' || 
            e.type === 'course' || 
            e.type === 'cours' || 
            e.type === 'class'
        );

        if (courseEvents.length === 0) {
            return {
                success: true,
                scheduled: [],
                count: 0,
                message: "Aucun cours enregistré cette semaine pour planifier des révisions."
            };
        }

        // 3. Extraire les matières distinctes
        const distinctSubjects = new Map();
        for (const c of courseEvents) {
            const rawTitle = String(c.title || '').trim();
            // Nettoyer les mentions horaires ou professeurs si présents
            const cleanTitle = rawTitle.replace(/\s*\(\d+\s*h\s*\/\s*\d+\s*h\).*$/i, '').trim();
            const key = c.subjectId || cleanTitle.toLowerCase();
            if (!distinctSubjects.has(key)) {
                distinctSubjects.set(key, {
                    key,
                    subjectId: c.subjectId || null,
                    title: cleanTitle,
                    firstCourseDate: c.date,
                    courses: [c]
                });
            } else {
                distinctSubjects.get(key).courses.push(c);
            }
        }

        // 4. Vérifier les révisions déjà planifiées cette semaine
        const existingRevisions = weekEvents.filter(e => 
            e.type === 'revision' || 
            e.type === 'Revision' || 
            /r[ée]vision/i.test(e.title || '')
        );

        const scheduled = [];
        const preferredStudyTimes = [
            { start: '15:00', end: '16:00' },
            { start: '16:30', end: '17:30' },
            { start: '18:00', end: '19:00' },
            { start: '19:30', end: '20:30' }
        ];

        // 5. Pour chaque matière, planifier une séance de révision
        for (const [subKey, sub] of distinctSubjects.entries()) {
            // Si une révision pour cette matière existe déjà cette semaine, ne pas doubler
            const alreadyPlanned = existingRevisions.some(r => {
                if (sub.subjectId && r.subjectId === sub.subjectId) return true;
                const rTitle = String(r.title || '').toLowerCase();
                return rTitle.includes(sub.title.toLowerCase());
            });

            if (alreadyPlanned) continue;

            // Trouver un jour idéal : le jour même du cours (après le cours), ou les jours suivants dans la semaine
            const sortedCourseDates = sub.courses.map(c => c.date).sort();
            const earliestDate = sortedCourseDates[0];

            let candidateFound = null;

            // Parcourir les jours de la semaine à partir du premier cours (ou dès le début de semaine)
            const daysInWeek = [];
            for (let i = 0; i < 7; i++) {
                daysInWeek.push(addDaysStr(start, i));
            }

            // Trier les jours : privilégier les jours où l'étudiante a eu cours (après-midi/soirée), ou les jours libres (mercredi, samedi, dimanche)
            const prioritizedDays = daysInWeek.filter(d => d >= earliestDate).concat(daysInWeek.filter(d => d < earliestDate));

            for (const day of prioritizedDays) {
                // Vérifier les créneaux déjà occupés ce jour-là
                const dayEvents = [
                    ...weekEvents.filter(e => e.date === day),
                    ...scheduled.filter(e => e.date === day)
                ];

                for (const slot of preferredStudyTimes) {
                    const slotStart = timeToMinutes(slot.start);
                    const slotEnd = slotStart + durationMinutes;
                    const slotEndStr = this._minutesToTime(slotEnd);

                    // Vérifier conflit avec les événements du jour
                    const hasConflict = dayEvents.some(ev => {
                        if (!ev.startTime || !ev.endTime) return false;
                        const evStart = timeToMinutes(ev.startTime);
                        const evEnd = timeToMinutes(ev.endTime);
                        return (slotStart < evEnd && evStart < slotEnd);
                    });

                    if (!hasConflict) {
                        candidateFound = {
                            date: day,
                            startTime: slot.start,
                            endTime: slotEndStr
                        };
                        break;
                    }
                }

                if (candidateFound) break;
            }

            // Si un créneau a été trouvé, créer l'événement de révision
            if (candidateFound) {
                const stamp = Date.now() + scheduled.length;
                const revEvent = new Event({
                    id: `rev_course_${start}_${stamp}`,
                    title: `Révision : ${sub.title}`,
                    date: candidateFound.date,
                    startTime: candidateFound.startTime,
                    endTime: candidateFound.endTime,
                    duration: durationMinutes,
                    targetDuration: durationMinutes,
                    type: 'revision',
                    subjectId: sub.subjectId,
                    lockStatus: 'flexible',
                    priority: 'high',
                    source: 'auto_course_revision',
                    notes: `Session de consolidation automatique pour le cours de ${sub.title}.`
                });

                await this.planningEngine.saveEvent(revEvent);
                scheduled.push(revEvent);
            }
        }

        const count = scheduled.length;
        const message = count > 0
            ? `${count} séance${count > 1 ? 's' : ''} de révision planifiée${count > 1 ? 's' : ''} dans tes créneaux libres cette semaine.`
            : "Toutes tes matières ont déjà une séance de révision planifiée cette semaine !";

        return {
            success: true,
            scheduled,
            count,
            message
        };
    }

    /**
     * Planifie les 5 blocs du programme quotidien intensif (180 min strict) dans les créneaux libres du jour.
     * Répartition :
     * 1. Formations techniques (IoT, ML, DL) : 50 min
     * 2. Grand projet : 45 min
     * 3. Anglais (Routine 4 piliers) : 45 min
     * 4. Lecture développement personnel : 25 min
     * 5. Bilan et révision : 15 min
     * @param {Object} options
     * @param {string} [options.dateStr] - YYYY-MM-DD
     */
    async scheduleDailyProgram180({ dateStr = null, replaceExisting = false, program = null } = {}) {
        if (!this.planningEngine) {
            return { success: false, scheduled: [], count: 0, message: "PlanningEngine non disponible" };
        }

        const targetDate = dateStr || toLocalDateStr(new Date());

        const DEFAULT_PROGRAM_BLOCKS = [
            {
                key: 'formations',
                title: "Formations Techniques (IoT / ML / DL)",
                duration: 50,
                type: 'formation',
                priority: 'high',
                preferredStart: 480, // 08:00 (Matin Deep Work)
                resourceLink: "https://learn-arduino-red.vercel.app/fr/#board",
                notes: "Cisco IoT / Simulateur Arduino 3D (16 leçons), Kaggle ML ou NVIDIA DL (50 min)."
            },
            {
                key: 'projet',
                title: "Grand Projet Innovant (IoT & IA)",
                duration: 45,
                type: 'project',
                priority: 'high',
                preferredStart: 540, // 09:00 (Matin Deep Work)
                resourceLink: "https://learn-arduino-red.vercel.app/fr/#board",
                notes: "Avancement sur l'un des 6 modules (IoT/Arduino 3D ou étude Phase 1, 45 min)."
            },
            {
                key: 'anglais',
                title: "Anglais A1→A2 (Routine 4 Piliers)",
                duration: 45,
                type: 'language',
                priority: 'medium',
                preferredStart: 600, // 10:00 (Routine linguistique)
                notes: "10m Vocabulaire, 10m Écoute, 10m Prononciation, 15m Conversation (45 min)."
            },
            {
                key: 'lecture',
                title: "Lecture : Développement Personnel",
                duration: 25,
                type: 'reading',
                priority: 'medium',
                preferredStart: 1200, // 20:00 (Soirée détente après cours/dîner)
                notes: "Lecture libre de 25 min parmi les 6 livres du programme."
            },
            {
                key: 'bilan',
                title: "Bilan & Pas Quotidiens",
                duration: 15,
                type: 'bilan',
                priority: 'high',
                preferredStart: 1290, // 21:30 (Clôture et bilan de la journée)
                notes: "Synthèse de la journée, pas personnel & pas professionnel (15 min)."
            }
        ];

        const resolvedProgram = program || (this.programEngine ? await this.programEngine.getActiveProgram() : null);
        const isCustomProgram = Boolean(resolvedProgram && !resolvedProgram.isDefaultSeed);
        let PROGRAM_BLOCKS = DEFAULT_PROGRAM_BLOCKS;

        if (isCustomProgram) {
            const objsWithDuration = (resolvedProgram.objectives || []).filter(o => Number(o.dailyMinutes) > 0);
            if (objsWithDuration.length === 0) {
                return {
                    success: false,
                    scheduled: [],
                    count: 0,
                    totalMinutes: 0,
                    reason: "Ce programme ne contient aucun objectif avec durée quotidienne (uniquement des jalons/échéances).",
                    message: "Aucun bloc quotidien à planifier pour ce programme."
                };
            }
            PROGRAM_BLOCKS = objsWithDuration.map((obj, idx) => {
                const meta = getProgramSectionMeta(obj.section);
                return {
                    key: `pobj_${obj.id || idx}`,
                    title: obj.title,
                    duration: Math.max(5, Number(obj.dailyMinutes)),
                    type: meta.eventType || 'objectif',
                    priority: idx < 2 ? 'high' : 'medium',
                    preferredStart: 480 + idx * 60,
                    resourceLink: obj.resourceLink || null,
                    notes: `${obj.description || meta.label} (${obj.dailyMinutes} min) • Programme : ${resolvedProgram.title}`
                };
            });
        }

        // 1. Récupérer les événements existants de ce jour
        const allEvents = (await this.planningEngine.getEvents()) || [];
        let dayEvents = allEvents.filter(e => e.date === targetDate);

        // 2. Vérifier les blocs déjà planifiés pour éviter les doublons (ou remplacer si demandé)
        const scheduled = [];
        let existingProgramEvents = dayEvents.filter(e => e.source === 'program_180');

        if (replaceExisting && existingProgramEvents.length > 0) {
            for (const ev of existingProgramEvents) {
                await this.planningEngine.deleteEvent(ev.id);
            }
            dayEvents = dayEvents.filter(e => e.source !== 'program_180');
            existingProgramEvents = [];
        }

        // Créneaux horaires prioritaires selon l'heure de la journée (08:00 à 22:30 = 480 à 1350)
        let currentMorningScanMinute = 480; // 08:00
        const endScanMinute = 1350;   // 22:30

        const activeIntervals = [
            ...dayEvents.filter(e => e.startTime && e.endTime).map(e => ({
                start: timeToMinutes(e.startTime),
                end: timeToMinutes(e.endTime)
            }))
        ];

        for (const block of PROGRAM_BLOCKS) {
            const alreadyExists = existingProgramEvents.some(e => 
                (e.notes && e.notes.includes(block.key)) || 
                (e.title && e.title.toLowerCase().includes(block.key.toLowerCase())) ||
                e.type === block.type
            );

            if (alreadyExists) continue;

            const dur = block.duration;
            let bookedSlot = null;

            const scanForSlot = (startMin) => {
                for (let m = startMin; m + dur <= endScanMinute; m += 15) {
                    const slotStart = m;
                    const slotEnd = m + dur;

                    const hasConflict = activeIntervals.some(inter => {
                        return (slotStart < inter.end && inter.start < slotEnd);
                    });

                    if (!hasConflict) {
                        return {
                            start: slotStart,
                            end: slotEnd,
                            startTime: this._minutesToTime(slotStart),
                            endTime: this._minutesToTime(slotEnd)
                        };
                    }
                }
                return null;
            };

            // 1. Chercher d'abord dans la plage idéale du bloc
            const prefStart = Math.max(
                block.preferredStart < 1000 ? currentMorningScanMinute : 480,
                block.preferredStart || 480
            );
            bookedSlot = scanForSlot(prefStart);

            // 2. Repli : si non disponible dans sa plage préférée, chercher le premier créneau libre de la journée
            if (!bookedSlot) {
                bookedSlot = scanForSlot(480);
            }

            if (bookedSlot) {
                // Marquer l'intervalle comme occupé
                activeIntervals.push({ start: bookedSlot.start, end: bookedSlot.end });
                if (bookedSlot.end < 1000) {
                    currentMorningScanMinute = bookedSlot.end + 10;
                }

                const stamp = Date.now() + scheduled.length;
                const progEvent = new Event({
                    id: `ev_prog180_${targetDate}_${block.key}_${stamp}`,
                    title: block.title,
                    date: targetDate,
                    startTime: bookedSlot.startTime,
                    endTime: bookedSlot.endTime,
                    duration: dur,
                    targetDuration: dur,
                    type: block.type,
                    lockStatus: 'flexible',
                    priority: block.priority,
                    source: 'program_180',
                    resourceLink: block.resourceLink || null,
                    notes: `${block.notes} [clé: ${block.key}]`
                });

                await this.planningEngine.saveEvent(progEvent);
                scheduled.push(progEvent);
            }
        }

        const count = scheduled.length;
        const plannedMin = PROGRAM_BLOCKS.reduce((acc, b) => acc + (Number(b.duration) || 0), 0);
        const programLabel = isCustomProgram ? `"${resolvedProgram.title}"` : 'Programme 3h';
        const message = count > 0
            ? `${count} session${count > 1 ? 's' : ''} de ${programLabel} insérée${count > 1 ? 's' : ''} dans tes créneaux libres pour le ${targetDate}.`
            : `${programLabel} est déjà entièrement positionné pour le ${targetDate} !`;

        return {
            success: true,
            scheduled,
            count,
            totalMinutes: plannedMin,
            message
        };
    }

    /**
     * Planifie le Programme 3h (5 blocs quotidiens) pour tous les jours de la semaine cible dans les créneaux libres.
     * @param {Object} options
     * @param {string} [options.weekStart] - YYYY-MM-DD (lundi)
     * @param {string} [options.weekEnd] - YYYY-MM-DD (dimanche)
     * @returns {Promise<{ success: boolean, scheduled: Array, count: number, message: string }>}
     */
    async scheduleWeeklyProgram180({ weekStart = null, weekEnd = null, replaceExisting = true } = {}) {
        if (!this.planningEngine) {
            return { success: false, scheduled: [], count: 0, message: "PlanningEngine non disponible" };
        }

        const start = weekStart || CourseRevisionScheduler.mondayOf();
        const end = weekEnd || addDaysStr(start, 6);

        const totalScheduled = [];
        let cur = start;
        while (cur <= end) {
            const res = await this.scheduleDailyProgram180({ dateStr: cur, replaceExisting });
            if (res && res.scheduled && res.scheduled.length > 0) {
                totalScheduled.push(...res.scheduled);
            }
            cur = addDaysStr(cur, 1);
        }

        const count = totalScheduled.length;
        const message = count > 0
            ? `${count} sessions du Programme 3h planifiées pour la semaine du ${start} au ${end}.`
            : `Le Programme 3h est déjà entièrement positionné pour la semaine du ${start} au ${end}.`;

        return {
            success: true,
            scheduled: totalScheduled,
            count,
            weekStart: start,
            weekEnd: end,
            message
        };
    }
}
