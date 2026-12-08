import { IndexedDBProvider } from './src/services/IndexedDBProvider.js';
import { ProjectEngine } from './src/engines/ProjectEngine.js';
import { SchedulerEngine } from './src/engines/SchedulerEngine.js';
import { PlanningEngine } from './src/engines/PlanningEngine.js';
import { AcademicEngine } from './src/engines/AcademicEngine.js';
import { Book } from './src/models/Book.js';
import { Project } from './src/models/Project.js';
import { Event } from './src/models/Event.js';
import { Habit } from './src/models/Habit.js';
import { Goal } from './src/models/Goal.js';

// Setup mock window & localStorage
const store = new Map();
globalThis.window = {
    localStorage: {
        getItem: (k) => store.get(k) || null,
        setItem: (k, v) => store.set(k, String(v)),
        removeItem: (k) => store.delete(k),
        clear: () => store.clear(),
        key: (i) => Array.from(store.keys())[i],
        get length() { return store.size; }
    }
};

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
    if (condition) {
        console.log(`  ✅ ${message}`);
        testsPassed++;
    } else {
        console.error(`  ❌ ${message}`);
        testsFailed++;
    }
}

async function runTests() {
    console.log("==================================================");
    console.log("SUITE DE VALIDATION PERSISTANCE DES DONNÉES MANUELLES");
    console.log("==================================================");

    // SESSION 1 : Création et modifications manuelles
    console.log("\n--- PHASE 1 : CRÉATIONS ET MODIFICATIONS MANUELLES ---");
    const storage1 = new IndexedDBProvider();
    const projEng1 = new ProjectEngine(storage1);
    const schedEng1 = new SchedulerEngine(storage1);
    const planEng1 = new PlanningEngine(storage1);
    const acadEng1 = new AcademicEngine(storage1);

    // 1. Livres : ajout manuel d'un nouveau livre
    const myCustomBook = new Book({
        title: "Introduction à l'IA Générative",
        author: "Professeur IA",
        totalPages: 400,
        pagesRead: 75,
        status: "reading",
        notes: "Comprendre les LLM et le RAG",
        fileUrl: "/books/MonLivre.pdf"
    });
    const savedBook = await projEng1.saveBook(myCustomBook);
    assert(savedBook && savedBook.id, "Livre personnalisé sauvegardé avec un identifiant");

    // 2. Livres : modification d'un livre existant
    const allBooks1 = await projEng1.getBooks();
    const covey = allBooks1.find(b => b.id === 'book_covey_7habits');
    assert(covey !== undefined, "Livre par défaut Covey trouvé");
    covey.pagesRead = 180;
    covey.status = 'reading';
    covey.notes = "Victoire privée d'abord";
    await projEng1.saveBook(covey);

    // 3. Projets : sélection manuelle de l'Idée 3 (Eau impropre)
    const allProjects1 = await projEng1.getProjects();
    const grandProj = allProjects1.find(p => p.id === 'proj_grand_programme_2026');
    assert(grandProj && grandProj.ideationStudies, "Grand projet nov-déc trouvé avec ses 3 idées");
    grandProj.ideationStudies.forEach(i => {
        i.chosen = (i.id === 'idea_3');
    });
    await projEng1.saveProject(grandProj);

    // 4. Projets : ajout manuel d'un projet personnel
    const customProject = new Project({
        title: "Mon Prototype IoT Eau",
        type: "project",
        status: "active",
        duration: "2 mois",
        notes: "Capteurs de turbidité et pH ESP32"
    });
    const savedProject = await projEng1.saveProject(customProject);
    assert(savedProject && savedProject.id, "Projet personnalisé créé");

    // 5. Habitudes : ajout manuel
    const customHabit = new Habit({
        id: "hab_anglais_daily",
        title: "30 min d'écoute podcast anglais",
        frequency: "daily",
        category: "langue"
    });
    await schedEng1.saveHabit(customHabit);

    // 6. Objectifs : ajout manuel
    const customGoal = new Goal({
        id: "goal_read_3_books",
        title: "Lire 3 livres d'ici fin décembre",
        target: 3,
        progress: 1,
        deadline: "2026-12-31"
    });
    await projEng1.saveGoal(customGoal);

    // 7. Événement planning manuel
    const customEvent = new Event({
        id: "evt_custom_code_review",
        title: "Session Revue de Code Projet",
        date: "2026-11-26",
        startTime: "14:00",
        endTime: "16:00",
        type: "project",
        lockStatus: "locked",
        source: "manual"
    });
    await planEng1.saveEvent(customEvent);

    // SESSION 2 : SIMULATION D'UN NOUVEAU DÉMARRAGE DU BROWSER / RECHARGEMENT DE PAGE
    console.log("\n--- PHASE 2 : VÉRIFICATION APRÈS RECHARGEMENT DU NAVIGATEUR ---");
    const storage2 = new IndexedDBProvider();
    const projEng2 = new ProjectEngine(storage2);
    const schedEng2 = new SchedulerEngine(storage2);
    const planEng2 = new PlanningEngine(storage2);

    // Vérification Livres
    const reloadedBooks = await projEng2.getBooks();
    const reloadedCustomBook = reloadedBooks.find(b => b.title === "Introduction à l'IA Générative");
    assert(reloadedCustomBook !== undefined, "Le livre personnalisé est conservé après rechargement");
    assert(reloadedCustomBook && reloadedCustomBook.pagesRead === 75, "Les pages lues du livre personnalisé (75) sont conservées");
    assert(reloadedCustomBook && reloadedCustomBook.author === "Professeur IA", "L'auteur du livre personnalisé est conservé");

    const reloadedCovey = reloadedBooks.find(b => b.id === 'book_covey_7habits');
    assert(reloadedCovey && reloadedCovey.pagesRead === 180, "La modification des pages de Covey (180p) est conservée (pas écrasée par le défaut)");
    assert(reloadedCovey && reloadedCovey.notes === "Victoire privée d'abord", "Les notes modifiées sur Covey sont conservées");

    // Vérification Projets
    const reloadedProjects = await projEng2.getProjects();
    const reloadedGrandProj = reloadedProjects.find(p => p.id === 'proj_grand_programme_2026');
    const chosenIdea = reloadedGrandProj?.ideationStudies?.find(i => i.chosen);
    assert(chosenIdea && chosenIdea.id === 'idea_3', "L'idée sélectionnée (Idée 3 : Eau impropre) est restée validée après rechargement");

    const reloadedCustomProj = reloadedProjects.find(p => p.title === "Mon Prototype IoT Eau");
    assert(reloadedCustomProj !== undefined, "Le projet personnalisé est conservé après rechargement");

    // Vérification Habitudes
    const reloadedHabits = await schedEng2.getHabits();
    const reloadedHabit = reloadedHabits.find(h => h.id === "hab_anglais_daily");
    assert(reloadedHabit !== undefined, "L'habitude personnalisée est conservée");

    // Vérification Objectifs
    const reloadedGoals = await projEng2.getGoals();
    const reloadedGoal = reloadedGoals.find(g => g.id === "goal_read_3_books");
    assert(reloadedGoal !== undefined, "L'objectif personnalisé est conservé");

    // Vérification Événements Planning
    const reloadedEvents = await planEng2.getEvents();
    const reloadedEvent = reloadedEvents.find(e => e.id === "evt_custom_code_review");
    assert(reloadedEvent !== undefined, "L'événement de planning manuel est conservé");
    assert(reloadedEvent && reloadedEvent.source === "manual", "L'événement manuel conserve son type et ses métadonnées");

    // Vérification suppression d'un livre
    console.log("\n--- PHASE 3 : SUPPRESSION D'UN LIVRE ---");
    await projEng2.deleteBook(reloadedCustomBook.id);
    const booksAfterDelete = await projEng2.getBooks();
    const shouldBeGone = booksAfterDelete.find(b => b.id === reloadedCustomBook.id);
    assert(shouldBeGone === undefined, "Le livre supprimé n'apparaît plus dans getBooks()");

    // Après un autre rechargement : la suppression est-elle bien persistée ?
    const storage3 = new IndexedDBProvider();
    const projEng3 = new ProjectEngine(storage3);
    const booksAfterReload = await projEng3.getBooks();
    const shouldBeGoneReload = booksAfterReload.find(b => b.id === reloadedCustomBook.id);
    assert(shouldBeGoneReload === undefined, "La suppression du livre est persistée après rechargement");

    console.log("\n==================================================");
    console.log(`RÉSULTAT : ${testsPassed} passés, ${testsFailed} échoués`);
    console.log("==================================================");

    if (testsFailed > 0) {
        process.exit(1);
    }
}

runTests().catch(err => {
    console.error("Erreur fatale:", err);
    process.exit(1);
});
