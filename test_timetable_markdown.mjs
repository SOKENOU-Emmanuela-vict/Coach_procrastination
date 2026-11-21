import { TimetableImportEngine } from './src/engines/TimetableImportEngine.js';
import { CURRICULUM_SUBJECTS } from './src/data/AcademicCurriculum.js';

let failures = 0;
function assert(cond, msg) {
    if (cond) console.log(`✅ PASS: ${msg}`);
    else {
        console.error(`❌ FAIL: ${msg}`);
        failures++;
        process.exitCode = 1;
    }
}

const tableText = `| | Lundi 23 nov. | Mardi 24 nov. | Mercredi 25 nov. | Jeudi 26 nov. | Vendredi 27 nov. | Samedi 28 nov. |
| 8h à 13h | SI Management de la sécurité du système d’information (05H/20H) Salle à préciser M. Vladimir HOUZANME | | SI Management de la sécurité du système d’information (10H/20H) Salle à préciser M. Vladimir HOUZANME | IM Programmation C# (05H/20H) Salle à préciser M. Lemec AHOUANDJINOU | SI Management de la sécurité du système d’information (15H/20H) Salle à préciser M. Vladimir HOUZANME IM Programmation C# (10H/20H) Salle à préciser M. Lemec AHOUANDJINOU | GL&IM Programmation graphique, événementielle et Java entreprise + Projet de validation des acquis (15H/30H) Salle à préciser M. Quentin CHOUKPIN |
| 14h à 19h | SI Administration systèmes et réseaux sous Linux (17H/20H) 14h à 18h Salle à préciser M. Natus FAGLA IA Concepts théoriques en statistiques et probabilités en apprentissage automatique (12H/15H) 14h-18h Salle à préciser M. Peace TAHI | IA Concepts théoriques en statistiques et probabilités en apprentissage automatique (15/15H) 14h-17h Salle à préciser M. Peace TAHI | Activités artistiques, culturelles et sportives SEIoT Capteurs et actionneurs (20H/25H) Salle à préciser M. Johannes HOUNSINOU | | SEIoT Capteurs et actionneurs (25H/25H) Salle à préciser M. Johannes HOUNSINOU SI Administration systèmes et réseaux sous Linux (20H/20H) 14h à 17h Salle à préciser M. Natus FAGLA | |`;

async function testMarkdownParsing() {
    console.log("=== TEST IMPORT EMPLOI DU TEMPS FORMAT GRILLE MARKDOWN ===");

    const importer = new TimetableImportEngine();
    const subjects = CURRICULUM_SUBJECTS.map(s => ({
        id: s.id,
        name: s.name,
        code: s.code,
        components: s.components
    }));

    const preview = await importer.extractFromSource({
        type: 'text',
        text: tableText,
        group: 'IA',
        referenceDate: '2026-11-21',
        subjects,
        semesterId: 'sem_s3_26'
    });

    assert(preview.weekStart === '2026-11-23', `1. Date de début de semaine correcte (2026-11-23) : ${preview.weekStart}`);
    assert(preview.weekEnd === '2026-11-29', `2. Date de fin de semaine correcte (2026-11-29) : ${preview.weekEnd}`);
    assert(preview.groupsFound.includes('IA'), `3. Groupe IA détecté : ${preview.groupsFound.join(', ')}`);
    assert(preview.rows.length === 2, `4. Exactement 2 séances filtrées pour la filière IA : ${preview.rows.length}`);

    const r1 = preview.rows.find(r => r.date === '2026-11-23');
    assert(r1 && r1.startTime === '14:00' && r1.endTime === '18:00', `5. Séance du lundi 23 nov de 14h à 18h`);
    assert(r1 && r1.hoursDone === 12 && r1.hoursTotal === 15, `6. Heures lues : 12h / 15h`);
    assert(r1 && r1.teacher.includes('Peace TAHI'), `7. Enseignant lu : ${r1?.teacher}`);
    assert(r1 && r1.subjectName === 'Statistiques et probabilités', `8. Rapprochement avec la matière du cursus : ${r1?.subjectName}`);

    const r2 = preview.rows.find(r => r.date === '2026-11-24');
    assert(r2 && r2.startTime === '14:00' && r2.endTime === '17:00', `9. Séance du mardi 24 nov de 14h à 17h`);
    assert(r2 && r2.hoursDone === 15 && r2.hoursTotal === 15, `10. Dernière séance (15h/15h)`);

    console.log(`\n=== RÉSULTATS : ${10 - failures}/10 TESTS PASSÉS ===`);
}

testMarkdownParsing().catch(err => {
    console.error(err);
    process.exit(1);
});
