import { DEFAULT_CULTURE_RESOURCES, CULTURE_THEMES, CULTURE_STARTER_QUESTIONS } from '../data/CulturalLibrary.js';
import { sanitizeUrl } from '../utils/security.js';

export const CULTURE_STORAGE_KEY = 'culture_library';

export class CultureEngine {
    constructor(storage) {
        this.storage = storage;
    }

    async getResources() {
        let saved = await this.storage.loadData(CULTURE_STORAGE_KEY);
        if (!Array.isArray(saved) || saved.length === 0) {
            saved = DEFAULT_CULTURE_RESOURCES.map(r => ({
                ...r,
                favorite: Boolean(r.featured),
                explored: false,
                custom: false
            }));
            await this.storage.saveData(CULTURE_STORAGE_KEY, saved);
            return saved;
        }

        // Compléter proprement si de nouvelles ressources de référence sont ajoutées
        let dirty = false;
        const byId = new Set(saved.map(item => item && item.id).filter(Boolean));
        for (const seed of DEFAULT_CULTURE_RESOURCES) {
            if (!byId.has(seed.id)) {
                saved.push({
                    ...seed,
                    favorite: Boolean(seed.featured),
                    explored: false,
                    custom: false
                });
                dirty = true;
            }
        }
        if (dirty) {
            await this.storage.saveData(CULTURE_STORAGE_KEY, saved);
        }
        return saved;
    }

    async saveResource(resourceData) {
        const list = await this.getResources();
        const safeUrl = sanitizeUrl(resourceData.url, '');
        if (!safeUrl || !/^https?:\/\//i.test(safeUrl)) {
            throw new Error("URL invalide : utilise une adresse http:// ou https:// valide.");
        }
        const id = resourceData.id || `cult_custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
        const existingIdx = list.findIndex(r => r.id === id);
        const entry = {
            id,
            title: String(resourceData.title || '').trim() || 'Ressource',
            url: safeUrl,
            lang: String(resourceData.lang || 'FR').trim() || 'FR',
            themes: Array.isArray(resourceData.themes) && resourceData.themes.length > 0
                ? resourceData.themes
                : [resourceData.theme || 'connaissance'],
            description: String(resourceData.description || '').trim(),
            featured: existingIdx >= 0 ? Boolean(list[existingIdx].featured) : Boolean(resourceData.featured),
            featuredNote: existingIdx >= 0 ? list[existingIdx].featuredNote : (resourceData.featuredNote || ''),
            favorite: resourceData.favorite !== undefined
                ? Boolean(resourceData.favorite)
                : (existingIdx >= 0 ? Boolean(list[existingIdx].favorite) : false),
            explored: resourceData.explored !== undefined
                ? Boolean(resourceData.explored)
                : (existingIdx >= 0 ? Boolean(list[existingIdx].explored) : false),
            custom: existingIdx >= 0 ? Boolean(list[existingIdx].custom) : true
        };
        if (existingIdx >= 0) {
            list[existingIdx] = { ...list[existingIdx], ...entry };
        } else {
            list.push(entry);
        }
        await this.storage.saveData(CULTURE_STORAGE_KEY, list);
        return entry;
    }

    async toggleFavorite(id) {
        const list = await this.getResources();
        const item = list.find(r => r.id === id);
        if (!item) return null;
        item.favorite = !item.favorite;
        await this.storage.saveData(CULTURE_STORAGE_KEY, list);
        return item;
    }

    async toggleExplored(id) {
        const list = await this.getResources();
        const item = list.find(r => r.id === id);
        if (!item) return null;
        item.explored = !item.explored;
        await this.storage.saveData(CULTURE_STORAGE_KEY, list);
        return item;
    }

    async deleteResource(id) {
        const list = await this.getResources();
        const next = list.filter(r => r.id !== id);
        await this.storage.saveData(CULTURE_STORAGE_KEY, next);
        return next;
    }

    static getThemes() {
        return CULTURE_THEMES;
    }

    static getStarterQuestions() {
        return CULTURE_STARTER_QUESTIONS;
    }
}
