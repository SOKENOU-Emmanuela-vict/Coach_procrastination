import { IndexedDBProvider } from '../services/IndexedDBProvider.js';
import { FirebaseAuthService } from '../services/FirebaseAuthService.js';
import { FirestoreSyncProvider } from '../services/FirestoreSyncProvider.js';
import { SchedulerEngine } from '../engines/SchedulerEngine.js?v=11';
import { StudyRecordEngine } from '../engines/StudyRecordEngine.js';
import { CheckInEngine } from '../engines/CheckInEngine.js';
import { App } from './App.js?v=24';
import { AppLogger } from '../utils/AppLogger.js';
import { WeeklyReviewEngine } from '../engines/WeeklyReviewEngine.js';
import { ChatHistoryEngine } from '../engines/ChatHistoryEngine.js';
import { AppPresenceEngine } from '../engines/AppPresenceEngine.js';

export class Bootstrap {
    static async init() {
        AppLogger.info("Démarrage du Bootstrap du Learning OS...");

        let storage, firebaseAuth, scheduler, studyRecordEngine, checkInEngine, weeklyReviewEngine, chatHistoryEngine, presenceEngine;

        try {
            const localProvider = new IndexedDBProvider();
            firebaseAuth = new FirebaseAuthService();
            storage = new FirestoreSyncProvider(firebaseAuth, localProvider);
            await storage.initPromise;

            // Migration script
            const ls = typeof window !== 'undefined' ? window.localStorage : null;
            if (ls && ls.getItem('study_history') && !ls.getItem('migration_done')) {
                AppLogger.info("Starting migration from LocalStorage to IndexedDB...");
                const existingEvents = await storage.loadData('events');
                for (let i = 0; i < ls.length; i++) {
                    const key = ls.key(i);
                    if (key !== 'migration_done' && !key.startsWith('idb_backup_')) {
                        try {
                            if (key === 'events' && Array.isArray(existingEvents) && existingEvents.length > 0) {
                                continue;
                            }
                            const data = JSON.parse(ls.getItem(key));
                            await storage.saveData(key, data);
                        } catch (e) { }
                    }
                }
                ls.setItem('migration_done', 'true');
                AppLogger.info("Migration to IndexedDB complete!");
            }

            // Nettoyage de l'ancien cache bootcamp (si encore présent sur la machine de l'utilisateur)
            await storage.clearData('bootcamp_program');
            await storage.clearData('bootcamp_program_version');
            await storage.clearData('bootcamp_offset');
            await storage.clearData('bootcamp_start_date');

            // Nettoyage des fausses notes générées par erreur (si présentes)
            const grades = await storage.loadData('acad_grades');
            if (grades && grades.some(g => g.id.startsWith('grd_ass_s3_'))) {
                AppLogger.info("Nettoyage des fausses notes et évaluations académiques...");
                const cleanGrades = grades.filter(g => !g.id.startsWith('grd_ass_s3_'));
                await storage.saveData('acad_grades', cleanGrades);

                const assessments = await storage.loadData('acad_assessments');
                if (assessments) {
                    const cleanAssessments = assessments.filter(a => !a.id.startsWith('ass_s3_'));
                    await storage.saveData('acad_assessments', cleanAssessments);
                }
            }

            // Migration des anciens journaux vers le nouveau format CheckIn
            const oldJournals = await storage.loadData('daily_journals');
            if (oldJournals) {
                AppLogger.info("Migration des anciens journaux vers daily_checkins...");
                const checkins = await storage.loadData('daily_checkins') || {};
                let migrated = false;
                for (const date in oldJournals) {
                    if (!checkins[date]) {
                        const j = oldJournals[date];
                        checkins[date] = {
                            id: `chk_migrated_${date}`,
                            date: date,
                            energy: j.energy || 'medium',
                            sleep: { durationMinutes: 420, quality: 'fair' }, // Valeur par défaut
                            blockers: j.blockers || [],
                            notes: `(Ancien Journal)\nHumeur: ${j.mood || '?'}\nAppris: ${j.learned || '?'}\n` + (j.notes || ''),
                            dayAssessment: 'completed',
                            needsFollowUp: [],
                            createdAt: new Date().toISOString(),
                            updatedAt: new Date().toISOString()
                        };
                        migrated = true;
                    }
                }
                if (migrated) {
                    await storage.saveData('daily_checkins', checkins);
                }
                await storage.clearData('daily_journals');
                AppLogger.info("Migration journaux terminée et clé daily_journals supprimée.");
            }
        } catch (e) { AppLogger.error("Erreur Storage: " + e.message); }

        try {
            scheduler = new SchedulerEngine(storage);
        } catch (e) { AppLogger.error("Erreur Scheduler: " + e.message); }


        try {
            studyRecordEngine = new StudyRecordEngine(storage);
        } catch (e) { AppLogger.error("Erreur StudyRecord: " + e.message); }

        try {
            checkInEngine = new CheckInEngine(storage, null, scheduler, studyRecordEngine);
        } catch (e) { AppLogger.error("Erreur CheckIn: " + e.message); }

        try {
            weeklyReviewEngine = new WeeklyReviewEngine(storage, null, scheduler, studyRecordEngine, checkInEngine);
        } catch (e) { AppLogger.error("Erreur WeeklyReview: " + e.message); }

        try {
            chatHistoryEngine = new ChatHistoryEngine(storage);
        } catch (e) { AppLogger.error("Erreur ChatHistory: " + e.message); }

        try {
            presenceEngine = new AppPresenceEngine(storage);
        } catch (e) { AppLogger.error("Erreur PresenceEngine: " + e.message); }

        if (!storage || !scheduler || !studyRecordEngine || !checkInEngine || !chatHistoryEngine) {
            console.error("Erreur critique: Moteurs non initialisés.");
            return;
        }

        // Le seed académique est fait une seule fois, dans App.start() (avec l'AcademicEngine de l'App).
        const app = new App(storage, scheduler, studyRecordEngine, checkInEngine, null, weeklyReviewEngine, chatHistoryEngine, presenceEngine);
        app.firebaseAuth = firebaseAuth;
        try {
            await app.start();
            window.addEventListener('beforeunload', () => {
                if (presenceEngine) {
                    presenceEngine.flushCurrentSession();
                }
            });
        } catch (err) {
            AppLogger.error("Erreur dans app.start(): " + err.message);
            const root = document.getElementById('app-root');
            if (root) {
                root.innerHTML = `<div style="color:red; padding:20px; text-align:center;">
                    <h3>Erreur de démarrage : ${err.message}</h3>
                    <button onclick="localStorage.clear(); window.location.reload(true);" style="background:#00f2fe;color:#0f2027;padding:10px 20px;border-radius:15px;border:none;cursor:pointer;margin-top:10px;font-weight:bold;">
                        🔄 Réinitialiser l'application
                    </button>
                </div>`;
            }
            // Pas de relance : index.html remplacerait ce message détaillé par « Erreur critique au démarrage. »
            console.error(err);
            return null;
        }

        AppLogger.info("Bootstrap terminé. Application prête.");
        return app;
    }
}
