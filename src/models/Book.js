export class Book {
    constructor(config = {}) {
        this.id = config.id || `book_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        this.title = config.title || '';
        this.domain = config.domain || 'lecture'; // ecole, langue, fitness, lecture, projet, perso
        this.author = config.author || '';
        this.totalPages = config.totalPages || 0;
        this.pagesRead = config.pagesRead || 0;
        this.totalChapters = config.totalChapters || 0;
        this.chaptersRead = config.chaptersRead || 0;
        this.status = config.status || 'to_read'; // to_read, reading, finished
        this.targetDate = config.targetDate || null;
        this.notes = config.notes || '';
        this.keyIdeas = Array.isArray(config.keyIdeas) ? config.keyIdeas : (config.keyIdeas ? [config.keyIdeas] : []);
        this.practicalApplications = Array.isArray(config.practicalApplications) ? config.practicalApplications : (config.practicalApplications ? [config.practicalApplications] : []);
        this.fileUrl = config.fileUrl || null;
        this.onlineUrl = config.onlineUrl || null;
        
        if (!config.status) this.updateProgress({});
    }

    get progress() {
        if (this.totalPages > 0) {
            return Math.round((this.pagesRead / this.totalPages) * 100);
        } else if (this.totalChapters > 0) {
            return Math.round((this.chaptersRead / this.totalChapters) * 100);
        }
        return this.status === 'finished' ? 100 : 0;
    }

    updateProgress({ pagesRead, chaptersRead }) {
        if (pagesRead !== undefined) this.pagesRead = pagesRead;
        if (chaptersRead !== undefined) this.chaptersRead = chaptersRead;
        
        if ((this.totalPages > 0 && this.pagesRead >= this.totalPages) ||
            (this.totalChapters > 0 && this.chaptersRead >= this.totalChapters)) {
            this.status = 'finished';
        } else if (this.pagesRead > 0 || this.chaptersRead > 0) {
            this.status = 'reading';
        }
    }

    toJSON() {
        return {
            id: this.id,
            title: this.title,
            domain: this.domain,
            author: this.author,
            totalPages: this.totalPages,
            pagesRead: this.pagesRead,
            totalChapters: this.totalChapters,
            chaptersRead: this.chaptersRead,
            status: this.status,
            targetDate: this.targetDate,
            notes: this.notes,
            keyIdeas: this.keyIdeas,
            practicalApplications: this.practicalApplications,
            fileUrl: this.fileUrl,
            onlineUrl: this.onlineUrl
        };
    }
}
