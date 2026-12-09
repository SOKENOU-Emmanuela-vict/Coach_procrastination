import test from 'node:test';
import assert from 'node:assert';
import { CultureEngine } from './src/engines/CultureEngine.js';
import { DEFAULT_CULTURE_RESOURCES, CULTURE_THEMES, CULTURE_STARTER_QUESTIONS } from './src/data/CulturalLibrary.js';
import { LifeView } from './src/ui/LifeView.js';

class MemoryStorage {
    constructor() { this.store = new Map(); }
    async loadData(key) { return this.store.has(key) ? JSON.parse(JSON.stringify(this.store.get(key))) : null; }
    async saveData(key, val) { this.store.set(key, JSON.parse(JSON.stringify(val))); return true; }
}

test('=== BIBLIOTHÈQUE DE CULTURE INTELLECTUELLE (VIE / LECTURES) ===', async (t) => {
    const storage = new MemoryStorage();
    const cultureEngine = new CultureEngine(storage);

    await t.test('1. Catalogue complet : 6 thèmes, 5 incontournables, 5 questions, URLs propres sans utm_source', async () => {
        const list = await cultureEngine.getResources();
        assert.strictEqual(CULTURE_THEMES.length, 6);
        assert.strictEqual(CULTURE_STARTER_QUESTIONS.length, 5);
        assert.strictEqual(list.length, DEFAULT_CULTURE_RESOURCES.length);

        // Chaque thème contient exactement 5 sites
        for (const theme of CULTURE_THEMES) {
            const matches = list.filter(r => Array.isArray(r.themes) && r.themes.includes(theme.key));
            assert.strictEqual(matches.length, 5, `Le thème ${theme.title} contient 5 ressources (trouvé ${matches.length})`);
        }

        // Exactement 5 incontournables
        const featured = list.filter(r => r.featured);
        assert.strictEqual(featured.length, 5, '5 ressources incontournables marquées');

        // Aucun tracking utm_source résiduel & toutes les URLs en https://
        for (const res of list) {
            assert(res.url.startsWith('https://'), `URL valide pour ${res.title}`);
            assert(!res.url.includes('utm_source'), `Pas de utm_source pour ${res.title}`);
        }
    });

    await t.test('2. CRUD, favoris, exploration et blocage URL dangereuse', async () => {
        const toggledFav = await cultureEngine.toggleFavorite('cult_nature');
        assert.strictEqual(toggledFav.favorite, true);

        const toggledExp = await cultureEngine.toggleExplored('cult_aeon');
        assert.strictEqual(toggledExp.explored, true);

        await assert.rejects(
            () => cultureEngine.saveResource({ title: 'Bad', url: 'javascript:alert(1)' }),
            /URL invalide/
        );

        const added = await cultureEngine.saveResource({
            title: 'Collège de France',
            url: 'https://www.college-de-france.fr/',
            lang: 'FR',
            themes: ['connaissance'],
            description: 'Cours et conférences scientifiques en libre accès.'
        });
        assert.strictEqual(added.custom, true);
        assert((await cultureEngine.getResources()).some(r => r.id === added.id));

        await cultureEngine.deleteResource(added.id);
        assert(!(await cultureEngine.getResources()).some(r => r.id === added.id));
    });

    await t.test('3. Rendu LifeView avec liens cliquables sécurisés et filtres', async () => {
        const mockEl = {
            innerHTML: '',
            querySelector: () => null,
            querySelectorAll: () => []
        };
        const view = new LifeView(mockEl, {
            cultureEngine,
            scheduler: { getHabits: async () => [] },
            projectEngine: { getGoals: async () => [], getBooks: async () => [] }
        });

        await view.render({});
        assert(mockEl.innerHTML.includes('id="life-culture-card"'), 'Carte Bibliothèque Culturelle rendue dans Vie');
        assert(mockEl.innerHTML.includes('https://aeon.co/'), 'Lien cliquable Aeon présent');
        assert(mockEl.innerHTML.includes('https://www.quantamagazine.org/'), 'Lien cliquable Quanta présent');
        assert(mockEl.innerHTML.includes('Ouvrir le site'), 'Bouton Ouvrir le site présent');
        assert(mockEl.innerHTML.includes('Pourquoi avons-nous une conscience ?'), 'Questions d’entrée affichées');
    });
});
