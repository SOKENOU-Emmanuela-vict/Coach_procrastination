import fs from 'fs';
import { TimetableImportEngine } from './src/engines/TimetableImportEngine.js';
import { CURRICULUM_SUBJECTS } from './src/data/AcademicCurriculum.js';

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
    console.log("=== TESTS IMPORT EXCEL (GRILLE MULTI-FILIÈRE & TABLEAU PLAT) ===");
    const importer = new TimetableImportEngine();
    const subjects = CURRICULUM_SUBJECTS.map(s => ({ id: s.id, name: s.name, code: s.code, components: s.components }));

    // Test 1 : Fichier Excel plat standard (tests/fixtures/emploi_du_temps.xlsx)
    const flatBuffer = fs.readFileSync('tests/fixtures/emploi_du_temps.xlsx');
    const flatPreview = await importer.extractFromSource({
        type: 'xlsx',
        buffer: flatBuffer,
        group: 'Groupe 2',
        referenceDate: '2026-10-05',
        subjects
    });
    assert(flatPreview.rows.length === 2, `2 cours trouvés pour Groupe 2 dans l'Excel plat (trouvé: ${flatPreview.rows.length})`);
    assert(flatPreview.rows[0].title.includes('Structures algébriques'), 'Premier cours: Structures algébriques');

    // Test 2 : Fichier Excel matriciel multi-filière IFRI (scratch/test_ifri_schedule.xlsx) avec profil étudiant IA (Groupe 2)
    const matrixBuffer = fs.readFileSync('scratch/test_ifri_schedule.xlsx');
    const matrixPreview = await importer.extractFromSource({
        type: 'xlsx',
        buffer: matrixBuffer,
        group: 'Groupe 2',
        filiere: 'IA',
        referenceDate: '2026-11-21',
        subjects
    });

    assert(matrixPreview.weekStart === '2026-11-23', `Début de semaine correct: ${matrixPreview.weekStart}`);
    assert(matrixPreview.weekEnd === '2026-11-29', `Fin de semaine correcte: ${matrixPreview.weekEnd}`);
    assert(matrixPreview.groupsFound.includes('IA'), 'Filière IA bien détectée parmi les filières');
    assert(matrixPreview.group === 'IA', `Groupe effectif choisi selon la filière étudiant: ${matrixPreview.group}`);
    assert(matrixPreview.rows.length === 2, `Exactement 2 séances filtrées pour la filière IA (trouvé: ${matrixPreview.rows.length})`);

    const r1 = matrixPreview.rows[0];
    assert(r1.date === '2026-11-23', `Séance 1 le 23 nov: ${r1.date}`);
    assert(r1.startTime === '14:00' && r1.endTime === '18:00', `Horaire séance 1 (14h-18h): ${r1.startTime}-${r1.endTime}`);
    assert(r1.teacher === 'M. Peace TAHI', `Enseignant séance 1: ${r1.teacher}`);
    assert(r1.hoursDone === 12 && r1.hoursTotal === 15, `Heures séance 1 (12h/15h): ${r1.hoursDone}/${r1.hoursTotal}`);

    const r2 = matrixPreview.rows[1];
    assert(r2.date === '2026-11-24', `Séance 2 le 24 nov: ${r2.date}`);
    assert(r2.startTime === '14:00' && r2.endTime === '17:00', `Horaire séance 2 (14h-17h): ${r2.startTime}-${r2.endTime}`);
    assert(r2.teacher === 'M. Peace TAHI', `Enseignant séance 2: ${r2.teacher}`);
    assert(r2.hoursDone === 15 && r2.hoursTotal === 15, `Heures séance 2 (15h/15h): ${r2.hoursDone}/${r2.hoursTotal}`);

    console.log(`\n🎉 TOUS LES ${passed}/${total} TESTS EXCEL ONT RÉUSSI !`);
}

run().catch(err => {
    console.error("Erreur test excel:", err);
    process.exit(1);
});
