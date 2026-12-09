import test from 'node:test';
import assert from 'node:assert';
import { ProgramEngine, DEFAULT_PROGRAM_ID } from './src/engines/ProgramEngine.js';
import { AcademicEngine } from './src/engines/AcademicEngine.js';
import { ProjectEngine } from './src/engines/ProjectEngine.js';
import { LanguageEngine } from './src/engines/LanguageEngine.js';
import { SchedulerEngine } from './src/engines/SchedulerEngine.js';
import { PlanningEngine } from './src/engines/PlanningEngine.js';
import { CourseRevisionScheduler } from './src/engines/CourseRevisionScheduler.js';
import { parseProgramManagementIntent } from './src/ai/ChatIntentParser.js';

class MemoryStorage {
    constructor() { this.store = new Map(); }
    async loadData(key) { return this.store.has(key) ? JSON.parse(JSON.stringify(this.store.get(key))) : null; }
    async saveData(key, val) { this.store.set(key, JSON.parse(JSON.stringify(val))); return true; }
}

test('=== PROGRAMMES DYNAMIQUES, ARCHIVES & SYNCHRO BIDIRECTIONNELLE ===', async (t) => {
    const storage = new MemoryStorage();
    const academicEngine = new AcademicEngine(storage);
    const projectEngine = new ProjectEngine(storage);
    const languageEngine = new LanguageEngine(storage);
    const scheduler = new SchedulerEngine(storage);
    const planningEngine = new PlanningEngine(storage);
    const programEngine = new ProgramEngine(storage, {
        academicEngine,
        projectEngine,
        languageEngine,
        scheduler
    });
    const revScheduler = new CourseRevisionScheduler({
        planningEngine,
        storage,
        programEngine
    });

    await t.test('1. Migration initiale préserve le Programme 111h par défaut', async () => {
        const active = await programEngine.getActiveProgram();
        assert(active, 'Programme actif initialisé');
        assert.strictEqual(active.id, DEFAULT_PROGRAM_ID);
        assert.strictEqual(active.objectives.length, 5);
        assert.strictEqual(active.dailyMinutesTarget, 180);
    });

    let janProg = null;
    await t.test('2. Création d’un nouveau programme archive l’ancien et route chaque objectif vers École/Langues/Vie', async () => {
        janProg = await programEngine.createProgram({
            title: 'Programme Janvier – Février 2027',
            startDate: '2027-01-05',
            endDate: '2027-02-28',
            objectives: [
                { title: 'Certification Python Avancé', section: 'academic_cert', dailyMinutes: 45, deadline: '2027-02-28' },
                { title: 'Portfolio GitHub v2', section: 'academic_project', dailyMinutes: 0, deadline: '2027-02-15' },
                { title: 'Espagnol : Bases A1', section: 'languages', dailyMinutes: 30, deadline: '2027-02-28' },
                { title: 'Clean Code', section: 'life_book', dailyMinutes: 20, deadline: '2027-02-20' }
            ]
        }, { archivePrevious: true, syncTargets: true });

        assert.strictEqual(janProg.status, 'active');
        assert.strictEqual(janProg.objectives.length, 4);

        const archived = await programEngine.getArchivedPrograms();
        assert.strictEqual(archived.length, 1);
        assert.strictEqual(archived[0].id, DEFAULT_PROGRAM_ID);
        assert.strictEqual(archived[0].status, 'archived');

        const certs = await academicEngine.getCertifications();
        assert(certs.some(c => c.title === 'Certification Python Avancé'), 'Certification créée dans École');

        const projs = await projectEngine.getProjects();
        assert(projs.some(p => p.title === 'Portfolio GitHub v2'), 'Projet créé dans École');

        const langs = await languageEngine.getLanguages();
        assert(langs.some(l => /espagnol/i.test(l.name)), 'Langue créée dans Langues');

        const books = await projectEngine.getBooks();
        assert(books.some(b => b.title === 'Clean Code'), 'Livre créé dans Vie');
    });

    await t.test('3. Synchronisation bidirectionnelle : la progression dans École & Vie remonte sur le Programme', async () => {
        const certs = await academicEngine.getCertifications();
        const pyCert = certs.find(c => c.title === 'Certification Python Avancé');
        pyCert.status = 'completed';
        pyCert.progress = 100;
        await academicEngine.saveCertification(pyCert);

        const books = await projectEngine.getBooks();
        const ccBook = books.find(b => b.title === 'Clean Code');
        ccBook.status = 'finished';
        await projectEngine.saveBook(ccBook);

        const snap = programEngine.computeProgramSnapshot(await programEngine.getActiveProgram(), {
            certifications: await academicEngine.getCertifications(),
            projects: await projectEngine.getProjects(),
            userLanguages: await languageEngine.getLanguages(),
            books: await projectEngine.getBooks(),
            userHabits: await scheduler.getHabits(),
            goals: await projectEngine.getGoals()
        }, new Date('2027-01-15'));

        const pyObj = snap.objectives.find(o => o.title === 'Certification Python Avancé');
        const bookObj = snap.objectives.find(o => o.title === 'Clean Code');
        assert.strictEqual(pyObj.progressPercent, 100);
        assert.strictEqual(bookObj.progressPercent, 100);
        assert.strictEqual(snap.schedulableObjectivesCount, 3, 'Seuls les 3 objectifs avec min/j > 0 sont planifiables');
        assert.strictEqual(snap.dailyScheduledMinutes, 95);
    });

    await t.test('4. Planification flexible : ne bloque que les objectifs ayant min/j > 0', async () => {
        const res = await revScheduler.scheduleDailyProgram180({ dateStr: '2027-01-15', replaceExisting: true });
        assert.strictEqual(res.success, true);
        assert.strictEqual(res.count, 3, 'Portfolio (0 min/j) ignoré lors de la planification horaire');
        assert.strictEqual(res.totalMinutes, 95);
        assert(!res.scheduled.some(ev => ev.title === 'Portfolio GitHub v2'));
    });

    await t.test('5. Réactivation d’un programme archivé re-bascule sans perte', async () => {
        await programEngine.activateProgram(DEFAULT_PROGRAM_ID);
        const active = await programEngine.getActiveProgram();
        const archived = await programEngine.getArchivedPrograms();
        assert.strictEqual(active.id, DEFAULT_PROGRAM_ID);
        assert(archived.some(a => a.id === janProg.id), 'Janvier-Février est archivé à son tour');
    });

    await t.test('6. Détection d’intentions Coach IA pour programmes & objectifs', async () => {
        const refDate = new Date('2026-12-09T09:00:00');
        const cmd1 = parseProgramManagementIntent(
            'Crée un nouveau programme Mars-Avril du 2027-03-01 au 2027-04-30 avec certification Cloud 40 min/j, lire Pragmatic Programmer et anglais 30 min/j',
            refDate
        );
        assert(cmd1, 'Création de programme détectée');
        assert.strictEqual(cmd1.action, 'create_program');
        assert.strictEqual(cmd1.startDate, '2027-03-01');
        assert.strictEqual(cmd1.endDate, '2027-04-30');
        assert.strictEqual(cmd1.objectives.length, 3);
        assert.strictEqual(cmd1.objectives[0].section, 'academic_cert');
        assert.strictEqual(cmd1.objectives[0].dailyMinutes, 40);
        assert.strictEqual(cmd1.objectives[1].section, 'life_book');
        assert.strictEqual(cmd1.objectives[2].section, 'languages');

        const cmd2 = parseProgramManagementIntent(
            'Ajoute l’objectif Projet Robotique 50 min/j à mon programme',
            refDate
        );
        assert(cmd2 && cmd2.action === 'add_program_objective');
        assert.strictEqual(cmd2.objective.section, 'academic_project');
        assert.strictEqual(cmd2.objective.dailyMinutes, 50);

        const cmd3 = parseProgramManagementIntent('Montre mes programmes archivés', refDate);
        assert(cmd3 && cmd3.action === 'list_programs');
    });
});
