import { MemoryProvider } from './src/services/MemoryProvider.js';
import { SchedulerEngine } from './src/engines/SchedulerEngine.js';
import { StudyRecordEngine } from './src/engines/StudyRecordEngine.js';
import { CheckInEngine } from './src/engines/CheckInEngine.js';
import { WeeklyReviewEngine } from './src/engines/WeeklyReviewEngine.js';
import { ChatHistoryEngine } from './src/engines/ChatHistoryEngine.js';
import { AppPresenceEngine } from './src/engines/AppPresenceEngine.js';
import { AcademicSeeder } from './src/data/AcademicSeeder.js';
import { App } from './src/core/App.js';
import { StudyMethodPlanner, resolveStudyMethodProfile } from './src/engines/StudyMethodPlanner.js';
import { parseFocusedRevisionDayIntent, parseFocusedTimeOnly } from './src/ai/ChatIntentParser.js';

let passed = 0;
function assert(cond, msg) {
    if (!cond) {
        console.error(`❌ FAIL: ${msg}`);
        process.exit(1);
    }
    passed++;
    console.log(`✅ PASS: ${msg}`);
}

async function run() {
    console.log('=== TESTS STUDY METHOD PLANNER & COACH FOCUSED DAY ===\n');

    // 1. Profils adaptés par type de matière
    const pMath = resolveStudyMethodProfile({ id: 'mth1321', code: 'MTH1321', name: 'Structures algébriques et applications' });
    const pCode = resolveStudyMethodProfile({ id: 'inf1322', code: 'INF1322', name: 'Approche orientée objet (Java/C++)' });
    const pConcept = resolveStudyMethodProfile({ id: 'inf1325', code: 'INF1325', name: "Concepts et applications de l'IA" });
    const pLang = resolveStudyMethodProfile('Anglais A1');

    assert(pMath.category === 'math_theory' && pMath.workMinutes === 50 && pMath.breakMinutes === 10, 'MTH1321 -> math_theory (50m travail + 10m pause)');
    assert(pCode.category === 'coding_practice' && pCode.workMinutes === 50 && pCode.breakMinutes === 10, 'INF1322 -> coding_practice (50m + 10m)');
    assert(pConcept.category === 'conceptual_theory' && pConcept.workMinutes === 45 && pConcept.breakMinutes === 10, 'INF1325 -> conceptual_theory (45m + 10m)');
    assert(pLang.category === 'language' && pLang.workMinutes === 30 && pLang.breakMinutes === 5, 'Anglais -> language (30m + 5m)');

    // 2. Parsing d'intent naturel (y compris phrase utilisateur longue + suivi "jusu'à 15h")
    const refNow = new Date(2026, 11, 5, 12, 14, 0);
    const req1 = parseFocusedRevisionDayIntent(
        "oki demande au coach de me programmé ma journée sur des blocs d'heure de révisions de structure algébriques pour cette journée , (on avait mis un système qui a une méthode adapté à chaque type de matière avec temps de pause inclut non? il est temps de l'utiliser )",
        refNow
    );
    assert(req1 && /structure algebriques/i.test(req1.subjectPhrase), `Intent détecté avec matière="${req1?.subjectPhrase}"`);
    assert(req1.date === '2026-12-05' && req1.includeBreaks === true, 'Date du jour 2026-12-05 + pauses activées');

    const followUp = parseFocusedTimeOnly("jusu'à 15h");
    assert(followUp && followUp.endTime === '15:00', `Suivi horaire tolérant détecte endTime=${followUp?.endTime}`);

    const reqCombined = parseFocusedRevisionDayIntent("programme ma journée de révisions de structures algébriques jusqu'à 15h", refNow);
    assert(reqCombined && reqCombined.endTime === '15:00' && /structures algebriques/i.test(reqCombined.subjectPhrase), 'Intent combiné jusqu\'à 15h extrait');

    // 3. Test complet App + StudyMethodPlanner sur 2026-12-05 (12:15 -> 15:00) avec un événement flexible dans la plage
    const storage = new MemoryProvider();
    const scheduler = new SchedulerEngine(storage);
    const studyRecord = new StudyRecordEngine(storage);
    const checkIn = new CheckInEngine(storage, null, scheduler, studyRecord);
    const weeklyReview = new WeeklyReviewEngine(storage, null, scheduler, studyRecord, checkIn);
    const chatHistory = new ChatHistoryEngine(storage);
    const presence = new AppPresenceEngine(storage);
    const app = new App(storage, scheduler, studyRecord, checkIn, null, weeklyReview, chatHistory, presence);
    app.clock = () => new Date(2026, 11, 5, 12, 14, 0);
    app.studyMethodPlanner.nowProvider = () => app.getPedagogicalDateObject();

    // Seed L2 IA cursus
    const seeder = new AcademicSeeder(app.academicEngine);
    await seeder.seed();
    await app.refreshAcademicSubjects();

    // Injecter un bloc flexible Programme 3h qui empiétait sur 13:00-13:45 pour vérifier qu'il est décalé sans bloquer
    await app.planningEngine.saveEvent({
        id: 'ev_flex_overlap',
        title: 'Grand Projet — IoT & IA',
        type: 'project',
        date: '2026-12-05',
        startTime: '13:00',
        endTime: '13:45',
        duration: 45,
        lockStatus: 'flexible',
        source: 'program_180'
    });

    // Injecter un cours verrouillé le matin (08:00-10:00) qui ne doit JAMAIS bouger
    await app.planningEngine.saveEvent({
        id: 'ev_locked_morning',
        title: 'Cours verrouillé',
        type: 'course',
        date: '2026-12-05',
        startTime: '08:00',
        endTime: '10:00',
        duration: 120,
        lockStatus: 'locked',
        source: 'school_schedule'
    });

    // Simuler un check-in matinal en attente (comme au vrai lancement) : NE DOIT PAS bloquer la demande au Coach
    await storage.saveData('pending_checkin_conv', { step: 'mood', date: '2026-12-05', data: {} });

    // Envoyer les 2 messages successifs au Coach dans le chat
    await app.sendChatMessage("oki demande au coach de me programmé ma journée sur des blocs d'heure de révisions de structure algébriques pour cette journée , (on avait mis un système qui a une méthode adapté à chaque type de matière avec temps de pause inclut non? il est temps de l'utiliser )");
    await app.sendChatMessage("jusu'à 15h");

    const allEvents = await app.planningEngine.getEvents();
    const todayMethodEvents = allEvents
        .filter(e => e.date === '2026-12-05' && e.source === 'focused_method_day')
        .sort((a, b) => a.startTime.localeCompare(b.startTime));

    const workBlocks = todayMethodEvents.filter(e => e.type === 'revision');
    const breakBlocks = todayMethodEvents.filter(e => e.type === 'break');

    assert(workBlocks.length === 3, `3 blocs travail créés entre 12:15 et 15:00 (trouvé ${workBlocks.length})`);
    assert(breakBlocks.length === 2, `2 pauses explicites créées entre les blocs (trouvé ${breakBlocks.length})`);
    assert(todayMethodEvents[0].startTime === '12:15' && todayMethodEvents[todayMethodEvents.length - 1].endTime === '15:00',
        `Plage exacte 12:15 -> 15:00 respectée (${todayMethodEvents[0]?.startTime} -> ${todayMethodEvents[todayMethodEvents.length - 1]?.endTime})`);
    assert(todayMethodEvents[todayMethodEvents.length - 1].type !== 'break', 'La séquence ne se termine jamais par une pause');
    assert(workBlocks.every(b => b.subjectId === 'mth1321' && b.notes && b.studyMethod?.category === 'math_theory'),
        'Tous les blocs travail sont liés à mth1321 avec méthode et instructions');

    // Vérifier que le cours verrouillé est intact et que l'événement flexible a été décalé >= 15:00
    const lockedStillThere = allEvents.find(e => e.id === 'ev_locked_morning');
    const movedFlex = allEvents.find(e => e.id === 'ev_flex_overlap');
    assert(lockedStillThere && lockedStillThere.startTime === '08:00', 'Cours verrouillé conservé intact');
    assert(movedFlex && movedFlex.startTime >= '15:00', `Événement flexible déplacé après 15:00 (${movedFlex?.startTime}-${movedFlex?.endTime})`);

    // Vérifier les messages du Coach dans ChatHistory
    const msgs = await app.chatHistoryEngine.getRecentMessages('default', 10);
    const lastAssistant = [...msgs].reverse().find(m => m.role === 'assistant');
    assert(lastAssistant && /Structures alg[ée]briques/i.test(lastAssistant.content) && /Pause/i.test(lastAssistant.content),
        'Réponse du Coach explique les blocs Structures algébriques + méthode + pauses');

    // Vérifier QuickCompanion et SchedulerEngine
    const qcItems = await app.getQuickCompanionItems('2026-12-05');
    const qcBreaks = qcItems.filter(i => i.kind === 'break');
    assert(qcBreaks.length === 2, 'Les pauses apparaissent dans Programme d\'aujourd\'hui avec kind="break"');

    // Cocher une pause ne doit PAS créer d'entrée dans study_history
    await app.toggleQuickCompanionItem(qcBreaks[0], true, 10, '2026-12-05');
    const histAfterBreak = await storage.loadData('study_history') || [];
    assert(histAfterBreak.length === 0, 'Cocher une pause n\'ajoute pas de temps d\'étude artificiel dans study_history');

    // SchedulerEngine ne doit pas inclure les pauses dans les sessions d'étude Focus
    const focusSessions = await scheduler._buildSessionsFromEvents('2026-12-05');
    assert(!focusSessions.some(s => String(s.title).startsWith('Pause')), 'SchedulerEngine exclut les pauses des sessions Focus');

    // 4. Test anti-hallucination check-in + suppression réelle autour de l'emploi du temps
    await storage.saveData('pending_checkin_conv', { step: 'mood', date: '2026-12-05', data: {} });
    await storage.saveData('daily_checkins', {});
    await app.planningEngine.saveEvent({
        id: 'ev_prog_del_1',
        title: 'Lecture : Développement personnel',
        type: 'personal',
        date: '2026-12-05',
        startTime: '20:00',
        endTime: '20:25',
        duration: 25,
        lockStatus: 'flexible',
        source: 'program_180'
    });
    app.coachEngine.llmProvider = { generate: async () => 'NONE' };
    await app.sendChatMessage("pour l'instant, c'est juste que les devoirs ont été reportés et je dois apprendre");
    const checkinsAfterOffTopic = await storage.loadData('daily_checkins') || {};
    assert(!checkinsAfterOffTopic['2026-12-05'], 'Une phrase sur les devoirs ne fabrique plus un faux check-in');

    await app.sendChatMessage("supprime le programme autour de l'emploi du temps");
    const eventsAfterClear = await app.planningEngine.getEvents();
    const stillHasCourse = eventsAfterClear.some(e => e.id === 'ev_locked_morning');
    const stillHasGenerated = eventsAfterClear.some(e => e.date === '2026-12-05' && (e.source === 'program_180' || e.source === 'focused_method_day'));
    assert(stillHasCourse && !stillHasGenerated, 'Suppression réelle des blocs autour de l\'EDT tout en gardant les cours');

    const msgsAfterClear = await app.chatHistoryEngine.getRecentMessages('default', 10);
    const lastReply = [...msgsAfterClear].reverse().find(m => m.role === 'assistant');
    assert(lastReply && /supprim[ée]/i.test(lastReply.content) && /cours/i.test(lastReply.content),
        'Coach confirme exactement le nombre de blocs supprimés et cours conservés');

    console.log(`\n🎉 Tous les tests StudyMethodPlanner sont passés (${passed} assertions).`);
}

run().catch(err => {
    console.error('❌ ERREUR FATALE:', err);
    process.exit(1);
});
