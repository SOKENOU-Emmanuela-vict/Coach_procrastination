import { App } from './src/core/App.js';
import { MemoryProvider } from './src/services/MemoryProvider.js';
import { SchedulerEngine } from './src/engines/SchedulerEngine.js';
import { StudyRecordEngine } from './src/engines/StudyRecordEngine.js';
import { CheckInEngine } from './src/engines/CheckInEngine.js';
import { WeeklyReviewEngine } from './src/engines/WeeklyReviewEngine.js';
import { ChatHistoryEngine } from './src/engines/ChatHistoryEngine.js';
import { AppPresenceEngine } from './src/engines/AppPresenceEngine.js';
import { AcademicSeeder } from './src/data/AcademicSeeder.js';
import { PlanningView } from './src/ui/PlanningView.js';
import { TimetableImportEngine } from './src/engines/TimetableImportEngine.js';
import { GROUND_TRUTH_G2, MockTimetableLLM } from './mock_timetable_gemini.mjs';

let failures = 0;
function assert(cond, msg) {
    if (cond) console.log(`✅ PASS: ${msg}`);
    else { console.error(`❌ FAIL: ${msg}`); failures++; process.exitCode = 1; }
}

global.window = {};
global.document = {
    getElementById: () => ({ innerHTML: '', addEventListener: () => {}, querySelectorAll: () => [], querySelector: () => null }),
    body: { className: '', classList: { add: () => {}, remove: () => {} } },
    querySelectorAll: () => [],
    querySelector: () => null
};

async function run() {
    console.log('=== TEST DE LA PERSISTANCE DE L\'EMPLOI DU TEMPS ET GESTION HEBDOMADAIRE ===\n');

    const storage = new MemoryProvider();
    const makeApp = (fakeDate = new Date(2026, 10, 25, 10, 0)) => {
        const scheduler = new SchedulerEngine(storage);
        const studyRecordEngine = new StudyRecordEngine(storage);
        const checkInEngine = new CheckInEngine(storage, null, scheduler, studyRecordEngine);
        const weeklyReviewEngine = new WeeklyReviewEngine(storage, null, scheduler, studyRecordEngine, checkInEngine);
        const chatHistoryEngine = new ChatHistoryEngine(storage);
        const presenceEngine = new AppPresenceEngine(storage);
        const app = new App(storage, scheduler, studyRecordEngine, checkInEngine, null, weeklyReviewEngine, chatHistoryEngine, presenceEngine);
        app.clock = () => new Date(fakeDate);
        return app;
    };

    // Date courante : Mercredi 25 novembre 2026
    const wednesday = new Date(2026, 10, 25, 10, 0); // Mois 10 = Novembre
    const app1 = makeApp(wednesday);
    await new AcademicSeeder(app1.academicEngine).seed();
    await app1.refreshAcademicSubjects();

    assert(app1._todayStr() === '2026-11-25', '1. Date du test : 2026-11-25 (Mercredi)');

    // 1. Simulation d'un fichier officiel (ex: document avec dates d'octobre 05/10)
    app1.timetableImporter.llmProvider = new MockTimetableLLM(GROUND_TRUTH_G2);
    const preview = await app1.extractTimetable({
        base64: Buffer.from('%PDF-1.4 test').toString('base64'),
        mimeType: 'application/pdf',
        fileName: 'emploi_du_temps_ifri.pdf'
    });

    assert(preview.weekStart === '2026-11-23' && preview.weekEnd === '2026-11-29',
        '2. L\'importateur cale automatiquement les séances sur la semaine en cours (2026-11-23 au 2026-11-29) malgré les dates d\'octobre du scan');
    assert(preview.rows.length === 7, '3. 7 séances détectées et préparées pour la semaine en cours');
    assert(preview.rows[0].date === '2026-11-23' && preview.rows[1].date === '2026-11-24',
        '4. Les dates des cours correspondent aux jours de la semaine courante (Lundi 23/11, Mardi 24/11)');

    // 2. Validation de l'import
    const applyRes = await app1.applyTimetableImport(preview, {
        autoScheduleRevisions: true,
        autoScheduleProgram180: true
    });
    assert(applyRes.success === true && applyRes.count === 7, '5. Validation réussie : 7 cours enregistrés');

    const storedEvents = await storage.loadData('events');
    const courses = storedEvents.filter(e => e.source === 'school_schedule');
    assert(courses.length === 7, '6. 7 cours verrouillés stockés dans events');
    assert(courses.every(c => c.date >= '2026-11-23' && c.date <= '2026-11-29'),
        '7. Tous les cours sont planifiés sur la semaine active (23/11 au 29/11)');

    // 3. Vérification de l'affichage initial sur le planning
    const pv1 = new PlanningView('view-container', app1);
    pv1.render(app1.state);
    assert(pv1.currentWeekStartStr === '2026-11-23' && pv1.currentWeekEndStr === '2026-11-29',
        '8. PlanningView affiche la semaine courante du 23/11 au 29/11');
    const visibleEvents1 = app1.state.calendarData.events.filter(e => e.date >= pv1.currentWeekStartStr && e.date <= pv1.currentWeekEndStr);
    assert(visibleEvents1.some(e => e.source === 'school_schedule'),
        '9. Les cours importés sont VISIBLES sur la grille de planning de la semaine courante');

    // 4. SIMULATION : L'UTILISATEUR QUITTE ET REVIENT SUR LE SITE (RELOAD)
    console.log('\n--- Simulation fermeture / rechargement du site ---');
    const app2 = makeApp(wednesday);
    await app2.refreshAcademicSubjects();
    await app2.renderView('planning');

    assert(app2.state.calendarData.events.length === storedEvents.length,
        '10. Après rechargement : tous les événements sont rechargés depuis le stockage');
    
    const pv2 = new PlanningView('view-container', app2);
    pv2.render(app2.state);
    const visibleEvents2 = app2.state.calendarData.events.filter(e => e.date >= pv2.currentWeekStartStr && e.date <= pv2.currentWeekEndStr);
    const visibleCourses2 = visibleEvents2.filter(e => e.source === 'school_schedule');
    assert(visibleCourses2.length === 7,
        '11. Après rechargement : LES 7 COURS RESTENT PARFAITEMENT VISIBLES SUR LE PLANNING (aucune donnée perdue !)');

    // 5. RECONDUCTION DE L'EMPLOI DU TEMPS POUR LA SEMAINE SUIVANTE
    console.log('\n--- Test de reconduction automatique ---');
    const nextWeekMonday = '2026-11-30';
    const renewPreview = await app2.createRenewTimetablePreview(nextWeekMonday);
    assert(renewPreview.weekStart === '2026-11-30' && renewPreview.rows.length === 7,
        '12. Reconduire l\'emploi du temps : crée l\'aperçu pour la semaine du 30/11 sans fichier');
    assert(renewPreview.rows[0].date === '2026-11-30',
        '13. Les séances sont projetées sur la nouvelle semaine');

    // 6. FIN DE SEMAINE : NOUVELLE SEMAINE NATURELLE (EXPIRATION DE LA SEMAINE PASSÉE)
    console.log('\n--- Test de passage à la semaine suivante (fin de semaine) ---');
    // On avance dans le temps au lundi suivant 30/11/2026
    const nextMondayDate = new Date(2026, 10, 30, 9, 0);
    const appNextWeek = makeApp(nextMondayDate);
    await appNextWeek.refreshAcademicSubjects();
    await appNextWeek.renderView('planning');

    const pvNext = new PlanningView('view-container', appNextWeek);
    pvNext.render(appNextWeek.state);
    assert(pvNext.currentWeekStartStr === '2026-11-30',
        '14. À la fin de la semaine (lundi 30/11) : le planning avance naturellement sur la nouvelle semaine');
    const currentWeekCoursesNext = appNextWeek.state.calendarData.events.filter(e =>
        e.source === 'school_schedule' && e.date >= '2026-11-30' && e.date <= '2026-12-06');
    assert(currentWeekCoursesNext.length === 0,
        '15. Les cours de la semaine précédente ne polluent pas la nouvelle semaine (attente du nouvel import)');

    const imports = await storage.loadData('timetable_imports');
    const ttStatus = TimetableImportEngine.timetableStatus(imports, nextMondayDate);
    assert(ttStatus.needsImport === true && ttStatus.targetWeekStart === '2026-11-30',
        '16. Le coach signale que la nouvelle semaine a besoin d\'un import d\'emploi du temps');

    console.log(failures === 0 ? '\n🎉 TOUS LES TESTS DE PERSISTANCE ET CYCLE HEBDO PASSENT !' : `\n❌ ${failures} échec(s).`);
}

run().catch(e => {
    console.error('❌ Exception:', e);
    process.exitCode = 1;
});
