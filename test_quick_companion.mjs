import { MemoryProvider } from './src/services/MemoryProvider.js';
import { SchedulerEngine } from './src/engines/SchedulerEngine.js';
import { StudyRecordEngine } from './src/engines/StudyRecordEngine.js';
import { CheckInEngine } from './src/engines/CheckInEngine.js';
import { WeeklyReviewEngine } from './src/engines/WeeklyReviewEngine.js';
import { ChatHistoryEngine } from './src/engines/ChatHistoryEngine.js';
import { AppPresenceEngine } from './src/engines/AppPresenceEngine.js';
import { App } from './src/core/App.js';
import { DesktopView } from './src/ui/DesktopView.js';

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
    console.log('=== TESTS COMPAGNON RAPIDE V1 (QuickCompanion) ===\n');

    const storage = new MemoryProvider();
    const createApp = () => {
        const scheduler = new SchedulerEngine(storage);
        const studyRecord = new StudyRecordEngine(storage);
        const checkIn = new CheckInEngine(storage, null, scheduler, studyRecord);
        const weeklyReview = new WeeklyReviewEngine(storage, null, scheduler, studyRecord, checkIn);
        const chatHistory = new ChatHistoryEngine(storage);
        const presence = new AppPresenceEngine(storage);
        return new App(storage, scheduler, studyRecord, checkIn, null, weeklyReview, chatHistory, presence);
    };

    const app = createApp();
    const today = app.getPedagogicalDate();

    // 1. Créer un cours (agenda) et une session (révision) + tâche ajoutée rapidement
    await app.planningEngine.saveEvent({
        id: 'ev_course_1',
        title: 'Statistiques et probabilités',
        type: 'course',
        date: today,
        startTime: '08:00',
        endTime: '10:00',
        source: 'school_schedule'
    });
    await app.planningEngine.saveEvent({
        id: 'ev_rev_1',
        title: 'Révision Probabilités',
        type: 'revision',
        date: today,
        startTime: '10:30',
        endTime: '11:15'
    });
    const addedEv = await app.addQuickCompanionTask({
        title: 'Relire fiches Python',
        startTime: '14:00',
        duration: 30
    });
    assert(addedEv && addedEv.endTime === '14:30', '1. Tâche rapide ajoutée avec heure de fin calculée (14:00 -> 14:30)');

    await app.refreshUserStats();
    const items = await app.getQuickCompanionItems(today);
    assert(items.length >= 4, `2. Liste chronologique du jour construite (${items.length} items incluant habitude)`);
    assert(items[0].id === 'ev_course_1' && items[1].id === 'ev_rev_1' && items[2].id === addedEv.id,
        '3. Tri chronologique respecté (08:00 -> 10:30 -> 14:00)');

    // 2. Cocher en 1 clic (cours, session, tâche rapide)
    await app.toggleQuickCompanionItem(items[0], { completed: true, dateStr: today });
    await app.toggleQuickCompanionItem(items[1], { completed: true, actualDuration: 45, dateStr: today });

    // Simuler rechargement complet de l'App sur le même stockage
    const appReloaded = createApp();
    await appReloaded.refreshUserStats();
    const reloadedItems = await appReloaded.getQuickCompanionItems(today);
    const courseAfter = reloadedItems.find(i => i.id === 'ev_course_1');
    const revAfter = reloadedItems.find(i => i.id === 'ev_rev_1');
    const quickAfter = reloadedItems.find(i => i.id === addedEv.id);

    assert(courseAfter && courseAfter.completed === true, '4. Cours coché persisté après rechargement');
    assert(revAfter && revAfter.completed === true, '5. Séance de révision cochée persistée dans study_history');
    assert(quickAfter && quickAfter.completed === false, '6. Prochaine tâche reste non cochée et prête');

    // 3. Vérifier l'enchaînement dans QuickCompanion
    appReloaded.quickCompanion.items = reloadedItems;
    const active1 = appReloaded.quickCompanion._findActiveItem();
    assert(active1 && active1.id === addedEv.id, '7. _findActiveItem sélectionne automatiquement la première tâche non cochée (Relire fiches Python)');

    await appReloaded.quickCompanion._handleToggleItem(active1.id, { advanceNext: true });
    const active2 = appReloaded.quickCompanion._findActiveItem();
    assert(active2 && active2.id === 'hab_3', '8. Terminer & Suivante coche la tâche et enchaîne immédiatement sur la suivante (hab_3)');
    assert(appReloaded.quickCompanion.timerItemId === 'hab_3', '9. Le chrono est immédiatement recalé sur la tâche suivante');

    // 4. Vérifier la disposition épurée du Bureau (DesktopView)
    globalThis.document = { body: { setAttribute: () => {} } };
    const fakeDesk = { innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
    const deskView = new DesktopView(fakeDesk, appReloaded);
    deskView.render({ userProfile: { name: 'Emmanuela' }, academicSummary: { average: { value: 15.2 }, earnedCredits: 24, cectStatus: { officialTotal: 30 } } });
    const dh = fakeDesk.innerHTML;
    assert(dh.includes('bureau-academic-corner') && dh.includes('Résumé Académique'), '10. Bureau : Résumé Académique placé en haut à gauche');
    assert(dh.includes('bureau-two-cols') && dh.includes('bureau-program-axes-vertical'), '11. Bureau : Programme du 18 nov en vertical dans la grille à 2 colonnes');
    assert(dh.includes('desktop-today-program-host'), '12. Bureau : Programme d\'aujourd\'hui (Compagnon V1) placé en colonne 2');
    assert(dh.includes('bureau-shortcuts-bottom') && dh.indexOf('bureau-shortcuts-bottom') > dh.indexOf('bureau-two-cols'), '13. Bureau : Raccourcis placés tout en bas');
    assert(!dh.includes('Session en cours') && !dh.includes('Prochains événements') && !dh.includes('Progrès langues') && !dh.includes('Vie & Bien-être') && !dh.includes('Rappels du coach') && !dh.includes('Complétées'),
        '14. Bureau : cartes superflues supprimées');

    console.log(`\n🎉 ${passed}/${passed} assertions passées pour QuickCompanion V1 et le Bureau !`);
}

run().catch(err => {
    console.error(err);
    process.exit(1);
});
