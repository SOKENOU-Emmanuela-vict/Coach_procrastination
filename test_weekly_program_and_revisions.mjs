import { CourseRevisionScheduler } from './src/engines/CourseRevisionScheduler.js';
import { PlanningEngine } from './src/engines/PlanningEngine.js';
import { StorageProvider } from './src/services/StorageProvider.js';
import { Event } from './src/models/Event.js';

class MemoryStorage extends StorageProvider {
    constructor() {
        super();
        this.data = new Map();
    }
    async loadData(key) {
        return this.data.has(key) ? JSON.parse(JSON.stringify(this.data.get(key))) : null;
    }
    async saveData(key, val) {
        this.data.set(key, JSON.parse(JSON.stringify(val)));
    }
    async getAllKeys() {
        return [...this.data.keys()];
    }
    async clearData(key) {
        this.data.delete(key);
    }
}

let passed = 0;
let total = 0;

function assert(condition, message) {
    total++;
    if (!condition) {
        console.error(`❌ FAIL: ${message}`);
        process.exit(1);
    }
    passed++;
    console.log(`✅ PASS: ${total}. ${message}`);
}

async function run() {
    console.log("=== TESTS PLANIFICATION HEBDOMADAIRE PROGRAMME 3H & RÉVISIONS ===");
    const storage = new MemoryStorage();
    const planningEngine = new PlanningEngine(storage);
    const scheduler = new CourseRevisionScheduler({ planningEngine, storage });

    const weekStart = '2026-11-23';
    const weekEnd = '2026-11-29';

    // 1. Ajouter les cours officiels de la semaine du 23 nov (Lundi 14h-18h, Mardi 14h-17h)
    await planningEngine.saveEvent(new Event({
        id: 'course_mon',
        title: 'Concepts théoriques en statistiques (12H/15H)',
        date: '2026-11-23',
        startTime: '14:00',
        endTime: '18:00',
        type: 'course',
        source: 'school_schedule',
        lockStatus: 'locked',
        subjectId: 'mth1324'
    }));

    await planningEngine.saveEvent(new Event({
        id: 'course_tue',
        title: 'Concepts théoriques en statistiques (15H/15H)',
        date: '2026-11-24',
        startTime: '14:00',
        endTime: '17:00',
        type: 'course',
        source: 'school_schedule',
        lockStatus: 'locked',
        subjectId: 'mth1324'
    }));

    // Test 1: Planifier les révisions de cours pour la semaine
    const revRes = await scheduler.scheduleWeeklyRevisions({ weekStart, weekEnd });
    assert(revRes.success, 'Planification des révisions réussie');
    assert(revRes.count === 1, `Une séance de révision pour MTH1324 (trouvé: ${revRes.count})`);
    const revEvent = revRes.scheduled[0];
    assert(revEvent.date >= '2026-11-23' && revEvent.date <= '2026-11-29', `Révision placée dans la semaine: ${revEvent.date}`);
    // Vérifier pas de conflit avec le cours du lundi 14h-18h ni mardi 14h-17h
    if (revEvent.date === '2026-11-23') {
        assert(revEvent.startTime >= '18:00' || revEvent.endTime <= '14:00', 'Révision lundi hors du créneau 14h-18h');
    }

    // Test 2: Planifier le Programme 3h pour l'ensemble de la semaine (lundi à dimanche)
    const progRes = await scheduler.scheduleWeeklyProgram180({ weekStart, weekEnd });
    assert(progRes.success, 'Planification hebdomadaire du Programme 3h réussie');
    assert(progRes.count === 35, `Exactement 35 blocs planifiés sur 7 jours (7j x 5 blocs) (trouvé: ${progRes.count})`);

    // Vérifier les blocs du Lundi 23 nov (cours 14h-18h)
    const monEvents = (await planningEngine.getEvents()).filter(e => e.date === '2026-11-23');
    const monProgram = monEvents.filter(e => e.source === 'program_180');
    assert(monProgram.length === 5, `Lundi a ses 5 blocs du programme 3h (trouvé: ${monProgram.length})`);
    
    // Vérifier qu'aucun bloc du lundi ne chevauche le cours 14h-18h
    for (const b of monProgram) {
        const noOverlap = (b.endTime <= '14:00' || b.startTime >= '18:00');
        assert(noOverlap, `Bloc ${b.title} (${b.startTime}-${b.endTime}) ne chevauche pas le cours 14h-18h`);
    }

    // Vérifier spécifiquement la session d'anglais du lundi
    const monEnglish = monProgram.find(b => b.title.includes('Anglais'));
    assert(!!monEnglish, 'Session d\'anglais bien présente le lundi');
    assert(monEnglish.duration === 45, 'Durée de la session d\'anglais = 45 min');

    // Test 3: Idempotence et remplacement
    const repeatResNoReplace = await scheduler.scheduleWeeklyProgram180({ weekStart, weekEnd, replaceExisting: false });
    assert(repeatResNoReplace.count === 0, 'Avec replaceExisting: false -> 0 nouveaux blocs ajoutés (aucun doublon)');

    const repeatResReplace = await scheduler.scheduleWeeklyProgram180({ weekStart, weekEnd, replaceExisting: true });
    assert(repeatResReplace.count === 35, 'Avec replaceExisting: true -> les 35 blocs sont recalculés proprement sans empilement');

    console.log(`\n🎉 TOUS LES ${passed}/${total} TESTS HEBDOMADAIRES SONT PASSÉS AVEC SUCCÈS !`);
}

run().catch(err => {
    console.error("Erreur test:", err);
    process.exit(1);
});
