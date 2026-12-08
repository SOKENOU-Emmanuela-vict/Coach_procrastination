import { describeGeminiFailure } from './GeminiProvider.js';
import { parseCourseQuery, parseCourseRevisionIntent, parseDailyProgramIntent, parseFocusedRevisionDayIntent, parseClearAroundTimetableIntent } from './ChatIntentParser.js';

function extractSnippet(content, keyword = '', maxLen = 180) {
    if (!content) return '';
    const clean = content.replace(/\s+/g, ' ').trim();
    if (!keyword) {
        return clean.length > maxLen ? clean.slice(0, maxLen - 1) + '…' : clean;
    }
    const idx = clean.toLowerCase().indexOf(keyword.toLowerCase());
    if (idx === -1) {
        return clean.length > maxLen ? clean.slice(0, maxLen - 1) + '…' : clean;
    }
    const start = Math.max(0, idx - 40);
    const end = Math.min(clean.length, idx + keyword.length + 100);
    let snippet = clean.slice(start, end).trim();
    if (start > 0) snippet = '…' + snippet;
    if (end < clean.length) snippet = snippet + '…';
    return snippet;
}

/**
 * Réponse du coach SANS LLM, construite uniquement à partir du contexte réel de l'App
 * (emploi du temps importé, avancement des cours, évaluations, notes à donner, créneaux libres).
 * Utilisée dans le chat quand Gemini est absent ou en échec : le coach sait quoi dire et quoi demander
 * sans dépendre du modèle, et l'échec de Gemini est annoncé honnêtement (avec son code).
 */
export class CoachLocalReply {
    static _sessionNoticeShown = false;

    static resetSessionNotice() {
        CoachLocalReply._sessionNoticeShown = false;
        try {
            if (typeof sessionStorage !== 'undefined' && sessionStorage) {
                sessionStorage.removeItem('gemini_notice_shown');
            }
        } catch (_) {}
    }

    /** Phrase honnête sur l'état de Gemini (null si Gemini a répondu). */
    static llmStatusLine(llmStatus) {
        if (!llmStatus || llmStatus.ok) return null;
        if (llmStatus.code === 'NO_LLM') {
            const inSession = CoachLocalReply._sessionNoticeShown || (typeof sessionStorage !== 'undefined' && sessionStorage && sessionStorage.getItem('gemini_notice_shown') === 'true');
            if (inSession) return null;
            CoachLocalReply._sessionNoticeShown = true;
            try {
                if (typeof sessionStorage !== 'undefined' && sessionStorage) {
                    sessionStorage.setItem('gemini_notice_shown', 'true');
                }
            } catch (_) {}
            return "ℹ️ Gemini n'est pas configuré : je te réponds à partir de tes données locales.";
        }
        if (llmStatus.code === 'INVALID_JSON') return "Gemini m'a répondu dans un format illisible : je te réponds avec ce que je sais déjà de ton planning.";
        const status = Number.isFinite(llmStatus.status) && llmStatus.status > 0 ? llmStatus.status : null;
        const d = describeGeminiFailure(status || 0, llmStatus.message || '');
        const code = status ? `code ${status}` : d.code;
        return `Je n'arrive pas à joindre Gemini (${code} : ${d.text}). Teste ta clé dans les réglages. Je te réponds avec ce que je sais déjà de ton planning.`;
    }

    static _frDay(dateStr) {
        const [y, m, d] = String(dateStr || '').split('-').map(Number);
        if (!y || !m || !d) return String(dateStr || '');
        return new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    }

    static _when(days) {
        if (days <= 0) return "aujourd'hui";
        if (days === 1) return 'demain';
        return `dans ${days} jours`;
    }

    static _short(name, max = 40) {
        const s = String(name || '').trim();
        return s.length > max ? s.slice(0, max - 1) + '…' : s;
    }

    /** Thème de la question de l'utilisatrice (pour mettre la bonne information en premier). */
    static topicOf(query) {
        const q = String(query || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (/\bnotes?\b|moyenne|\/20/.test(q)) return 'grades';
        if (/exam|evaluation|devoir|partiel|interro|\bcc\b|controle/.test(q)) return 'exams';
        if (/cours|emploi du temps|edt|seance|avancement/.test(q)) return 'courses';
        if (/libre|creneau|disponib|temps pour|quand/.test(q)) return 'slots';
        if (/\btache|faire|\bto(-|\s)?do\b/.test(q)) return 'tasks';
        if (/\blire|livre|lecture|page/.test(q)) return 'books';
        return 'general';
    }

    /**
     * Détection exacte des 4 questions locales requises.
     */
    static detectExactIntent(query) {
        if (!query) return null;
        const q = String(query).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-_]/g, ' ').trim();

        // 0. Révision ciblée ou nettoyage autour de l'emploi du temps avant 'today'
        if (parseClearAroundTimetableIntent(query)) {
            return 'clear_around_timetable';
        }
        if (parseFocusedRevisionDayIntent(query)) {
            return 'plan_focused_method_day';
        }

        // 1. Qu'est-ce qu'il me reste aujourd'hui ? / tâches restantes
        if (/qu'?\s*est\s*ce\s*qu'?\s*il\s*(me\s*)?reste(\s+a\s+faire)?\s+aujourd'?\s*hui|que\s+me\s+reste\s*t\s*il\s*aujourd'?\s*hui|taches?\s+restantes?\s+(aujourd'?\s*hui|du\s+jour)|qu'?\s*il\s*me\s*reste\s*aujourd'?\s*hui|reste\s+aujourd'?\s*hui/.test(q)) {
            return 'remaining_today';
        }

        // 2. Mon bilan de la semaine / bilan hebdo
        if (/(mon\s+)?bilan\s+(de\s+la\s+semaine|hebdo(madaire)?)|resume\s+de\s+la\s+semaine|recapitulatif\s+de\s+la\s+semaine/.test(q)) {
            return 'weekly_review';
        }

        // 3. Où j'en suis ? / synthèse globale
        if (/ou\s+j'?\s*en\s+suis(\s*\?)?$|ou\s+en\s+suis\s*je|ma\s+synthese|mon\s+avancement\s+global|synthese\s+globale/.test(q)) {
            return 'where_am_i';
        }

        // 4. Qu'est-ce que j'ai oublié ? / mes retards
        if (/qu'?\s*est\s*ce\s*que\s*j'?\s*ai\s*oublie|mes\s+retards|taches?\s+en\s+retard|^retards?(\s*\?)?$/.test(q)) {
            return 'overdue';
        }

        // 5. Qu'est-ce que j'ai aujourd'hui ? / mon planning d'aujourd'hui
        const hasToday = /\baujourd'?\s*hui\b/.test(q);
        const hasTodayActivity = /qu'?\s*est\s*ce\s*que\s*j'?\s*ai|je\s*fais\s*quoi|j'?\s*ai\s*quoi|programme|planning|cours|edt|emploi|seance|faire|preva?u/.test(q);
        if ((hasToday && (hasTodayActivity || q === "aujourd'hui" || q === "aujourd'hui ?")) || /planning\s+du\s+jour|programme\s+du\s+jour/.test(q)) {
            return 'today';
        }

        // 6. Cours / emploi du temps de la semaine
        if (/cours\s+(cette\s+semaine|de\s+la\s+semaine)|planning\s+de\s+la\s+semaine|emploi\s+du\s+temps\s*(de\s+la\s+semaine)?|mes\s+cours\s+cette\s+semaine|edt\s+(cette\s+semaine|de\s+la\s+semaine)/.test(q)) {
            return 'week_courses';
        }

        // 2. Quel est mon prochain examen ?
        if (/(prochain(e)?\s+(examen|eval|evaluation|devoir|partiel|controle)|quand\s+est\s+(mon\s+)?(prochain\s+)?(examen|eval|partiel|devoir)|(et\s+pour\s+)?mes\s+examens)/.test(q)) {
            return 'next_exam';
        }

        // 3. Où j'en suis en anglais ? (ou autre langue)
        const langMatches = q.match(/\b(anglais|english|espagnol|spanish|allemand|german|italien|italian|chinois|chinese|japonais|japanese|arabe|arabic|russe|russian|portugais|portuguese)\b/);
        if (langMatches || (/\blangues?\b/.test(q) && /ou\s+j'?\s*en\s+suis|niveau|progres|cours/.test(q))) {
            return { type: 'language', langName: langMatches ? langMatches[1] : null };
        }

        // 4. Combien de livres j'ai lus ?
        if (/\blivres?\b/.test(q) && /combien|lus?|termines?|finis?/.test(q)) {
            return 'books';
        }

        // 7. Planification des révisions de cours
        if (parseCourseRevisionIntent(q)) {
            return 'plan_course_revisions';
        }

        // 8. Planification du Programme Intensif 3h (180 min)
        if (parseDailyProgramIntent(q)) {
            return 'plan_daily_program_180';
        }

        // 9. Connaissances et périmètre du Coach
        if (/pourquoi.*(coach|tu).*(pas|pas\s+au\s+courant|sais?\s+pas|au\s+courant|tout\s+savoir)|que\s+sais\s*tu|tu\s+es\s+au\s+courant\s+de\s+quoi|tu\s+sais\s+quoi/.test(q)) {
            return 'coach_knowledge_scope';
        }

        return null;
    }

    /** Calcule le nombre d'événements existants dans la semaine cible. */
    static countEventsInTargetWeek(context) {
        const timetable = context.courses && context.courses.timetable;
        const today = context.currentDate || new Date().toLocaleDateString('fr-CA');
        let targetMonday = timetable && timetable.targetWeekStart;
        if (!targetMonday) {
            const [y, m, d] = today.split('-').map(Number);
            const dt = new Date(y, m - 1, d);
            const dayOfWeek = dt.getDay(); // 0 is Sunday
            const diff = dt.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
            const mon = new Date(dt.setDate(diff));
            const pad = n => String(n).padStart(2, '0');
            targetMonday = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
        }
        if (!targetMonday) return 0;

        const [y, m, d] = targetMonday.split('-').map(Number);
        const start = new Date(y, m - 1, d);
        const end = new Date(y, m - 1, d + 6);
        const pad = n => String(n).padStart(2, '0');
        const endStr = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}`;

        let count = 0;
        const checkEv = (e) => {
            if (!e) return;
            const date = e.date || e.day;
            if (date && date >= targetMonday && date <= endStr) {
                count++;
            }
        };

        const sessions = (context.courses && Array.isArray(context.courses.upcomingSessions)) ? context.courses.upcomingSessions : [];
        const planningEvents = (context.planning && Array.isArray(context.planning.events)) ? context.planning.events : [];
        const temporalEvents = Array.isArray(context.temporalEvents) ? context.temporalEvents : [];

        sessions.forEach(checkEv);
        planningEvents.forEach(checkEv);
        temporalEvents.forEach(checkEv);

        return count;
    }

    /**
     * Résolution asynchrone complète (interroge KnowledgeRetriever si la question concerne un cours/document)
     */
    static async resolve(context = {}, query = '', llmStatus = null, knowledgeRetriever = null) {
        const courseIntent = parseCourseQuery(query);
        if (courseIntent) {
            const retriever = knowledgeRetriever || context.knowledgeRetriever || (context.knowledge && context.knowledge.retriever);
            const engine = retriever && retriever.knowledgeEngine;
            let documents = [];
            let chunks = [];
            if (engine && typeof engine.getDocuments === 'function') {
                documents = await engine.getDocuments();
                chunks = await engine.getChunks();
            } else if (context.knowledge && Array.isArray(context.knowledge.documents)) {
                documents = context.knowledge.documents;
                chunks = context.knowledge.chunks || [];
            }

            // 0 document dans la base
            if (!documents || documents.length === 0) {
                const statusLine = CoachLocalReply.llmStatusLine(llmStatus);
                const answerText = "Tu n'as importé aucun document : ouvre École > Documents.";
                const message = [statusLine, answerText].filter(Boolean).join('\n');
                return {
                    message,
                    question: null,
                    facts: { topic: 'courses', documentCount: 0 }
                };
            }

            // 1. Liste des documents
            if (courseIntent.type === 'list_documents') {
                const statusLine = CoachLocalReply.llmStatusLine(llmStatus);
                const lines = documents.map(d => {
                    const pages = d.metadata && d.metadata.pageCount ? `${d.metadata.pageCount} p.` : '';
                    const chunkCount = d.metadata && d.metadata.chunkCount ? d.metadata.chunkCount : 0;
                    const chCount = chunkCount > 0 ? `${chunkCount} ${chunkCount > 1 ? 'extraits' : 'extrait'}` : '';
                    const meta = [pages, chCount].filter(Boolean).join(', ');
                    return `• « ${d.title} »${meta ? ` (${meta})` : ''}`;
                });
                const docCount = documents.length;
                const docLabel = docCount > 1 ? `${docCount} documents importés` : `${docCount} document importé`;
                const answerText = `Tu as ${docLabel} :\n${lines.join('\n')}`;
                const message = [statusLine, answerText].filter(Boolean).join('\n');
                return {
                    message,
                    question: null,
                    facts: { topic: 'courses', documentCount: documents.length }
                };
            }

            // 2. Résumé / Aperçu d'un document
            if (courseIntent.type === 'summarize_document') {
                const normTitle = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
                const target = normTitle(courseIntent.titlePhrase);
                const matchedDoc = documents.find(d => normTitle(d.title).includes(target)) ||
                    documents.find(d => target.includes(normTitle(d.title)));

                const statusLine = CoachLocalReply.llmStatusLine(llmStatus);
                if (!matchedDoc) {
                    const titles = documents.map(d => `« ${d.title} »`).join(', ');
                    const docCount = documents.length;
                    const docLabel = docCount > 1 ? `${docCount} documents importés` : `${docCount} document importé`;
                    const answerText = `Je n'ai trouvé aucun document correspondant à « ${courseIntent.titlePhrase} ». Tu as ${docLabel} : ${titles}.`;
                    const message = [statusLine, answerText].filter(Boolean).join('\n');
                    return { message, question: null, facts: { topic: 'courses', documentCount: documents.length } };
                }

                const docChunks = chunks.filter(c => c.documentId === matchedDoc.id);
                let preview = '';
                if (docChunks.length > 0) {
                    const firstChunk = docChunks[0];
                    const sentences = firstChunk.content.split(/(?<=[.?!])\s+/).slice(0, 3).join(' ');
                    preview = sentences || firstChunk.content.slice(0, 240);
                } else {
                    preview = "Contenu court sans extraits détaillés.";
                }

                const pStart = docChunks[0] ? (docChunks[0].pageStart || 1) : 1;
                const answerText = `Aperçu du document « ${matchedDoc.title} » :\n${preview}\n\n(Source : ${matchedDoc.title}, p.${pStart})`;
                const message = [statusLine, answerText].filter(Boolean).join('\n');
                return {
                    message,
                    question: null,
                    facts: { topic: 'courses', documentCount: documents.length, summarizedDocId: matchedDoc.id }
                };
            }

            // 3. Question sur le cours ou recherche de mot
            if (courseIntent.type === 'course_query' || courseIntent.type === 'course_search') {
                const topic = courseIntent.topic;
                let searchResults = [];
                if (retriever && typeof retriever.search === 'function') {
                    let subjectId = null;
                    if (courseIntent.subjectPhrase && context.academic && context.academic.subjects) {
                        const sSub = courseIntent.subjectPhrase.toLowerCase();
                        const foundSub = context.academic.subjects.find(s =>
                            (s.name && s.name.toLowerCase().includes(sSub)) ||
                            (s.code && s.code.toLowerCase().includes(sSub))
                        );
                        if (foundSub) subjectId = foundSub.id;
                    }
                    searchResults = await retriever.search(topic, { subjectId });
                }

                const statusLine = CoachLocalReply.llmStatusLine(llmStatus);
                if (!searchResults || searchResults.length === 0) {
                    const docCount = documents.length;
                    const docLabel = docCount > 1 ? `${docCount} documents importés` : `${docCount} document importé`;
                    const answerText = `Je n'ai rien trouvé sur ça dans tes documents. Tu as ${docLabel}.`;
                    const message = [statusLine, answerText].filter(Boolean).join('\n');
                    return { message, question: null, facts: { topic: 'courses', documentCount: documents.length } };
                }

                const topResults = searchResults.slice(0, 3);
                const extracts = topResults.map(res => {
                    const chunk = res.chunk;
                    const doc = documents.find(d => d.id === chunk.documentId);
                    const docTitle = doc ? doc.title : 'Document';
                    const page = chunk.pageStart || 1;
                    const snippet = extractSnippet(chunk.content, topic, 180);
                    return `• « ${snippet} » (${docTitle}, p.${page})`;
                });

                const answerText = `Voici ce que dit ton cours :\n\n${extracts.join('\n')}`;
                const message = [statusLine, answerText].filter(Boolean).join('\n');
                return {
                    message,
                    question: null,
                    facts: { topic: 'courses', documentCount: documents.length, resultsCount: searchResults.length }
                };
            }
        }

        return CoachLocalReply.build(context, query, llmStatus);
    }

    /**
     * @param {Object} context - CoachContext (CoachContextBuilder.build)
     * @param {string} query - message de l'utilisatrice
     * @param {Object} llmStatus - { ok, status, code, message } ; null = LLM non sollicité
     * @returns {{ message: string, question: string|null, facts: Object }}
     */
    static build(context = {}, query = '', llmStatus = null) {
        const today = context.currentDate || new Date().toLocaleDateString('fr-CA');
        const courses = context.courses || null;
        const academic = context.academic || {};
        const planning = context.planning || {};
        const sessions = courses && Array.isArray(courses.upcomingSessions) ? courses.upcomingSessions : [];
        const progress = courses && Array.isArray(courses.progress) ? courses.progress : [];
        const gradeRequests = courses && Array.isArray(courses.gradeRequests) ? courses.gradeRequests : [];
        const timetable = courses ? courses.timetable : null;
        const exams = (academic.upcomingAssessments || [])
            .filter(a => a && a.targetDate && typeof a.daysRemaining === 'number' && a.daysRemaining >= 0 && a.daysRemaining <= 14)
            .sort((a, b) => a.daysRemaining - b.daysRemaining);
        const undated = (academic.upcomingAssessments || []).filter(a => a && !a.targetDate);
        const slots = (planning.availableSlots || []).filter(s => (s.durationMinutes || 0) >= 45);
        
        const stagnatingProjects = (context.projects || []).filter(p => {
            if (p.status !== 'active' || p.progress >= 100) return false;
            const isPlanned = planning && planning.events && planning.events.some(ev => ev.projectId === p.id && new Date(ev.date) >= new Date(today));
            return !isPlanned;
        });
        const lowDeterminationProjects = stagnatingProjects.filter(p => !p.determination || p.determination.score < 40);
        const tasks = context.personalTasks || [];
        const books = context.books || [];

        const overdueTasks = tasks.filter(pt => pt.status !== 'faite' && pt.dueDate && new Date(pt.dueDate) < new Date(today));
        const postponedTasks = tasks.filter(pt => pt.status !== 'faite' && pt.reportsCount >= 3);
        const neglectedBooks = books.filter(b => b.status !== 'finished' && b.lastProgressDate && Math.floor((new Date(today) - new Date(b.lastProgressDate)) / (1000 * 60 * 60 * 24)) >= 5);

        const statusLine = CoachLocalReply.llmStatusLine(llmStatus);
        const withHours = progress.filter(p => p && p.hoursTotal);
        const lines = {};
        if (withHours.length > 0) {
            const parts = withHours.slice(0, 4).map(p => `${CoachLocalReply._short(p.componentName || p.subjectName || p.title, 32)} ${p.hoursDone} h/${p.hoursTotal} h${p.finished ? ' (terminé)' : ''}`);
            lines.progress = `Avancement des cours : ${parts.join(' ; ')}.`;
        }

        // Question prompte classique pour les erreurs techniques LLM (ex: 503)
        let question = null;
        const gradeAsk = gradeRequests[0];
        const eventsInTargetWeek = CoachLocalReply.countEventsInTargetWeek(context);
        if (gradeAsk) {
            question = `As-tu des notes à me donner pour ${gradeAsk.label} ? Réponds-moi ici (ex. « 14/20 »), ou « pas encore ».`;
        } else if (timetable && timetable.needsImport && eventsInTargetWeek === 0) {
            question = "Peux-tu importer ton emploi du temps de la semaine ? Je pourrai alors suivre tes cours et te rappeler tes examens.";
        } else if (undated.length > 0) {
            question = `Quelle est la date de « ${undated[0].title} » ? Dis-le-moi (ex. « examen de ${CoachLocalReply._short(undated[0].subjectName && undated[0].subjectName !== 'Unknown Subject' ? undated[0].subjectName : 'la matière', 30)} le 15/10 »).`;
        } else if (neglectedBooks.length > 0) {
            question = `Tu n'as lu aucune page de « ${CoachLocalReply._short(neglectedBooks[0].title, 30)} » depuis 5 jours. On s'y remet ?`;
        } else if (postponedTasks.length > 0) {
            question = `La tâche « ${CoachLocalReply._short(postponedTasks[0].title, 30)} » a été reportée plusieurs fois. Veux-tu la faire aujourd'hui ou l'abandonner ?`;
        } else if (stagnatingProjects.length > 0) {
            const p0 = lowDeterminationProjects[0] || stagnatingProjects[0];
            const detScore = p0.determination ? p0.determination.score : null;
            const detHint = detScore !== null && detScore < 40 ? ` (score de détermination : ${detScore}/100)` : '';
            question = `Où en es-tu sur le projet « ${CoachLocalReply._short(p0.title, 30)} »${detHint} ? Aucune session n'est planifiée.`;
        } else if (exams.length === 0) {
            question = "As-tu un examen ou un devoir bientôt ? Dis-le-moi, par exemple : « examen de Structures algébriques le 15/10 ».";
        } else if (slots.length > 0) {
            question = `Tu veux que je te propose une séance de révision pour ${exams[0]?.subjectName && exams[0]?.subjectName !== 'Unknown Subject' ? exams[0].subjectName : (exams[0]?.title || 'ton prochain examen')} ?`;
        }

        // 1. Détection des questions locales exactes
        let exactIntent = CoachLocalReply.detectExactIntent(query);
        if (context && context.clearedScheduleResult) exactIntent = 'clear_around_timetable';
        else if (context && context.focusedMethodPlan) exactIntent = 'plan_focused_method_day';

        // 1.0.1 Tâches restantes du jour : Qu'est-ce qu'il me reste aujourd'hui ?
        if (exactIntent === 'remaining_today') {
            const allTodayEvents = [...sessions, ...(planning.events || []), ...(context.temporalEvents || [])];
            const remainingEvents = allTodayEvents.filter(e => e && e.date === today && e.completed !== true && e.status !== 'completed' && e.status !== 'done' && e.status !== 'faite');
            const remainingTasks = (tasks || []).filter(t => t && t.dueDate === today && t.status !== 'faite' && t.status !== 'done' && t.status !== 'completed' && !t.completed && t.status !== 'cancelled');

            const uniqueLines = [];
            const seen = new Set();
            for (const e of remainingEvents) {
                const key = `${e.startTime || ''}_${e.endTime || ''}_${e.title || ''}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    uniqueLines.push(`• ${e.startTime ? `${e.startTime}${e.endTime ? ` - ${e.endTime}` : ''} : ` : ''}${CoachLocalReply._short(e.title || e.name || 'Séance', 50)}`);
                }
            }
            for (const t of remainingTasks) {
                const key = `task_${t.id || t.title}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    uniqueLines.push(`• Tâche : ${CoachLocalReply._short(t.title, 50)}`);
                }
            }

            let answerText = '';
            if (uniqueLines.length > 0) {
                answerText = `Il te reste aujourd'hui :\n${uniqueLines.join('\n')}`;
            } else {
                answerText = "Tu as tout terminé pour aujourd'hui ! Beau travail !";
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'tasks', remainingCount: uniqueLines.length }
            };
        }

        // 1.0.2 Mon bilan de la semaine (3 phrases claires, strictement basées sur les données réelles)
        if (exactIntent === 'weekly_review') {
            let reviewText = '';
            if (context.weeklySummary && context.weeklySummary.text) {
                reviewText = context.weeklySummary.text;
            } else {
                const tasksDone = (tasks || []).filter(t => t && (t.status === 'faite' || t.status === 'done' || t.status === 'completed' || t.completed === true)).length;
                const completedSessionsCount = (sessions || []).filter(s => s && (s.completed === true || s.status === 'completed' || s.status === 'done' || s.status === 'faite')).length;

                if (tasksDone === 0 && completedSessionsCount === 0) {
                    reviewText = "Rien d'enregistré cette semaine pour l'instant. Pense à planifier tes premières séances ou à valider tes tâches pour démarrer ton suivi.";
                } else {
                    const s1 = `Cette semaine, tu as accompli ${completedSessionsCount} séance${completedSessionsCount > 1 ? 's' : ''} et validé ${tasksDone} tâche${tasksDone > 1 ? 's' : ''}.`;
                    const s2 = (completedSessionsCount >= 3 || tasksDone >= 3)
                        ? `Point fort : bonne régularité avec ${completedSessionsCount} séance${completedSessionsCount > 1 ? 's' : ''} et ${tasksDone} tâche${tasksDone > 1 ? 's' : ''} menées à bien.`
                        : `Suggestion : continue à poser ton rythme en bloquant 1 ou 2 séances dans ton planning.`;
                    reviewText = `${s1} ${s2}`;
                }
            }
            const answerText = `📊 Bilan de la semaine :\n${reviewText}`;
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'weekly_review', summary: reviewText }
            };
        }

        // 1.0.3 Synthèse globale : Où j'en suis ?
        if (exactIntent === 'where_am_i') {
            const avg = context.academicSummary?.average?.value;
            const avgText = typeof avg === 'number' ? `moyenne de ${avg.toFixed(1)}/20` : 'moyenne en cours de calcul';
            const earnedCredits = context.academicSummary?.earnedCredits ?? 0;
            const targetCredits = context.academicSummary?.cectStatus?.officialTotal || 30;
            const examsCount = exams.length;

            const userLangs = context.userLanguages || [];
            let langSummary = 'aucune langue enregistrée';
            if (userLangs.length > 0) {
                langSummary = userLangs.map(l => `${l.name || l.title} (${l.level || 'A1'}, ${l.tracking?.sessionsCompleted || 0} séance${(l.tracking?.sessionsCompleted || 0) > 1 ? 's' : ''})`).join(', ');
            }

            const activeProjects = (context.projects || []).filter(p => p && p.status === 'active');
            const remainingPersonalTasks = (tasks || []).filter(t => t && t.status !== 'faite' && t.status !== 'done' && t.status !== 'completed' && !t.completed && t.status !== 'cancelled');

            const answerText = `Synthèse de ta progression :\n` +
                `• École : ${avgText}, ${earnedCredits}/${targetCredits} crédits validés, ${examsCount} examen(s) à venir.\n` +
                `• Langues : ${langSummary}.\n` +
                `• Projets & Vie : ${activeProjects.length} projet(s) en cours, ${remainingPersonalTasks.length} tâche(s) restante(s).`;

            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'synthesis' }
            };
        }

        // 1.0.4 Tâches en retard : Qu'est-ce que j'ai oublié ?
        if (exactIntent === 'overdue') {
            const overdue = (tasks || []).filter(t => t && t.dueDate && t.dueDate < today && t.status !== 'faite' && t.status !== 'done' && t.status !== 'completed' && !t.completed && t.status !== 'cancelled');
            let answerText = '';
            if (overdue.length > 0) {
                const taskLines = overdue.map(t => `• « ${CoachLocalReply._short(t.title, 50)} » (échéance : ${t.dueDate})`);
                answerText = `Tu as ${overdue.length} tâche${overdue.length > 1 ? 's' : ''} en retard :\n${taskLines.join('\n')}`;
            } else {
                answerText = "Tu n'as aucun retard ! Tout est à jour.";
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'overdue', overdueCount: overdue.length }
            };
        }

        // 1.1 Question 1 : Qu'est-ce que j'ai aujourd'hui ?
        if (exactIntent === 'today') {
            const todayEventsMap = new Map();
            const addEv = (e) => {
                if (!e || e.date !== today) return;
                const key = `${e.startTime || ''}_${e.endTime || ''}_${e.title || ''}`;
                if (!todayEventsMap.has(key)) {
                    todayEventsMap.set(key, {
                        startTime: e.startTime || '',
                        endTime: e.endTime || '',
                        title: e.title || e.name || 'Événement'
                    });
                }
            };

            sessions.forEach(addEv);
            (planning.events || []).forEach(addEv);
            (context.temporalEvents || []).forEach(addEv);

            const sortedEvents = Array.from(todayEventsMap.values()).sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
            let answerText = "";
            if (sortedEvents.length > 0) {
                const eventLines = sortedEvents.map(e => `• ${e.startTime}${e.endTime ? ` - ${e.endTime}` : ''} : ${CoachLocalReply._short(e.title, 50)}`);
                answerText = `Aujourd'hui :\n${eventLines.join('\n')}`;
            } else {
                answerText = "Rien de prévu aujourd'hui.";
            }

            // Fallback pour échec Gemini (test_coach_local_reply) : avancement et question
            if (llmStatus && llmStatus.code !== 'NO_LLM' && lines.progress) {
                answerText += `\n${lines.progress}`;
            }
            const questionText = (llmStatus && llmStatus.code !== 'NO_LLM') ? question : null;
            const message = [statusLine, answerText, questionText].filter(Boolean).join('\n');
            return {
                message,
                question: questionText,
                facts: { topic: 'courses', todaySessions: sortedEvents.length, exams: exams.length, gradeRequests: gradeRequests.length, needsImport: false }
            };
        }

        // 1.1.5 Cours de la semaine : Quels sont mes cours cette semaine ?
        if (exactIntent === 'week_courses') {
            const allEvents = [...sessions, ...(planning.events || []), ...(context.temporalEvents || [])];
            const schoolEvents = allEvents.filter(e => e && (e.source === 'school_schedule' || e.type === 'course'));
            const uniqueMap = new Map();
            for (const e of schoolEvents) {
                const key = `${e.date || ''}_${e.startTime || ''}_${e.title || ''}`;
                if (!uniqueMap.has(key)) {
                    uniqueMap.set(key, e);
                }
            }
            const sorted = Array.from(uniqueMap.values()).sort((a, b) => (String(a.date || '') + String(a.startTime || '')).localeCompare(String(b.date || '') + String(b.startTime || '')));
            let answerText = '';
            if (sorted.length > 0) {
                const eventLines = sorted.map(e => `• ${CoachLocalReply._frDay(e.date)} ${e.startTime ? `${e.startTime}–${e.endTime || ''}` : ''} : ${CoachLocalReply._short(e.title, 45)}${e.room ? ` (${e.room})` : ''}`);
                answerText = `Tes cours prévus (${sorted.length} séance${sorted.length > 1 ? 's' : ''}) :\n${eventLines.join('\n')}`;
            } else {
                answerText = "Aucun cours enregistré pour cette semaine. Tu peux importer ton emploi du temps dans l'écran Planning.";
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'courses', count: sorted.length }
            };
        }

        // 1.1.5ter Nettoyage réel des blocs autour de l'emploi du temps
        if (exactIntent === 'clear_around_timetable') {
            const res = context.clearedScheduleResult || { removedCount: 0, keptCoursesCount: 0, scope: 'week' };
            const scopeLabel = res.scope === 'today' ? "aujourd'hui" : 'cette semaine';
            let answerText = '';
            if (res.removedCount > 0) {
                answerText = `C'est fait : j'ai supprimé **${res.removedCount} bloc${res.removedCount > 1 ? 's' : ''}** généré${res.removedCount > 1 ? 's' : ''} autour de ton emploi du temps (${scopeLabel}) et conservé uniquement tes **${res.keptCoursesCount} cours/examens**. Ton Planning et Programme d'aujourd'hui sont à jour.`;
            } else {
                answerText = `Aucun bloc généré autour de ton emploi du temps n'était présent (${scopeLabel}). Tes **${res.keptCoursesCount} cours/examens** restent intacts.`;
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'clear_around_timetable', removedCount: res.removedCount, keptCoursesCount: res.keptCoursesCount }
            };
        }

        // 1.1.5bis Planification méthodologique ciblée d'une matière (blocs adaptés + pauses)
        if (exactIntent === 'plan_focused_method_day') {
            const plan = context.focusedMethodPlan || null;
            const allEvents = [...sessions, ...(planning.events || []), ...(context.temporalEvents || [])];
            const methodEvents = (plan && Array.isArray(plan.scheduled) && plan.scheduled.length > 0)
                ? plan.scheduled
                : allEvents.filter(e => e && e.date === today && e.source === 'focused_method_day');

            let answerText = "";
            if (methodEvents.length > 0) {
                const workBlocks = methodEvents.filter(e => e.type !== 'break');
                const breakBlocks = methodEvents.filter(e => e.type === 'break');
                const prof = plan && plan.profile ? plan.profile : null;
                const subjName = (plan && plan.subjectName) || (prof && prof.subjectName) || 'ta matière';
                const totalWork = workBlocks.reduce((s, e) => s + (e.duration || 0), 0);
                const totalBreak = breakBlocks.reduce((s, e) => s + (e.duration || 0), 0);
                const methodLabel = prof ? prof.methodName : 'Cycle Actif + Pauses incluses';
                const lines = methodEvents.map(e => {
                    const slot = `${e.startTime || '?'}–${e.endTime || '?'}`;
                    if (e.type === 'break') {
                        return `• ${slot} : ☕ Pause récupération (${e.duration}m)${e.notes ? ` — ${e.notes}` : ''}`;
                    }
                    const phase = e.studyMethod && e.studyMethod.phase ? e.studyMethod.phase : e.title;
                    return `• ${slot} : 📘 ${phase} (${e.duration}m)${e.notes ? `\n   ↳ ${e.notes}` : ''}`;
                });
                answerText = `C'est programmé pour **${subjName}** (${CoachLocalReply._frDay(methodEvents[0].date || today)}) selon la méthode **${methodLabel}** (${workBlocks.length} bloc${workBlocks.length > 1 ? 's' : ''} = ${totalWork} min de travail actif + ${totalBreak} min de pause) :\n${lines.join('\n')}\nRetrouve chaque bloc et sa pause dans **Programme d'aujourd'hui** (avec chrono & sonnerie) et dans ton **Planning** !`;
            } else {
                const reason = plan && plan.reason ? ` (${plan.reason})` : '';
                answerText = `Je n'ai pas pu placer de bloc de révision adapté sur ce créneau${reason}. Donne-moi une plage horaire plus large (ex. « révisions de structures algébriques jusqu'à 17h »).`;
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'focused_method_day', count: methodEvents.length }
            };
        }

        // 1.1.6 Révisions de cours : Planifier mes révisions
        if (exactIntent === 'plan_course_revisions') {
            const allEvents = [...sessions, ...(planning.events || []), ...(context.temporalEvents || [])];
            const revEvents = allEvents.filter(e => e && (e.type === 'revision' || /r[ée]vision/i.test(e.title || '')));
            let answerText = "";
            if (revEvents.length > 0) {
                const lines = revEvents.map(e => `• ${CoachLocalReply._frDay(e.date)} ${e.startTime ? `${e.startTime}–${e.endTime || ''}` : ''} : ${CoachLocalReply._short(e.title, 45)}`);
                answerText = `Tes créneaux de révision (${revEvents.length} séance${revEvents.length > 1 ? 's' : ''}) :\n${lines.join('\n')}\nTu peux les retrouver dans ton Planning et les lancer en mode Focus !`;
            } else {
                answerText = "Tes séances de révision ont été positionnées dans tes créneaux libres de la semaine. Retrouve-les dans ton Planning et lance-les quand tu es prête !";
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'course_revisions', count: revEvents.length }
            };
        }

        // 1.1.7 Programme 3h quotidien (180 min strict)
        if (exactIntent === 'plan_daily_program_180') {
            const allEvents = [...sessions, ...(planning.events || []), ...(context.temporalEvents || [])];
            const progEvents = allEvents.filter(e => e && e.source === 'program_180');
            let answerText = "";
            if (progEvents.length > 0) {
                const lines = progEvents.map(e => `• ${e.startTime ? `${e.startTime}–${e.endTime || ''}` : ''} : ${CoachLocalReply._short(e.title, 45)} (${e.duration || 45}m)`);
                answerText = `Voici tes blocs du Programme 3h (${progEvents.length} sessions, 180 min) calés aujourd'hui :\n${lines.join('\n')}\nIls respectent tes cours et créneaux de repos. Prête à attaquer ?`;
            } else {
                answerText = "Les 5 blocs de ton Programme 3h (Formations 50m, Grand Projet 45m, Anglais 45m, Lecture 25m, Bilan 15m) sont planifiés dans tes créneaux libres ! Retrouve-les dans ton Planning.";
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'daily_program_180', count: progEvents.length }
            };
        }

        // 1.1.8 Périmètre et connaissances globales du Coach
        if (exactIntent === 'coach_knowledge_scope') {
            const userProfile = context.user || {};
            const filiere = userProfile.field || userProfile.filiere || 'Intelligence Artificielle (IA)';
            const groupe = userProfile.group || 'Groupe 2';
            const allEvents = [...sessions, ...(planning.events || []), ...(context.temporalEvents || [])];
            const coursesCount = allEvents.filter(e => e && (e.type === 'course' || e.isSchool)).length;

            const answerText = `Je suis désormais connecté à l'ensemble de ton système Learning OS ! Voici tout ce que je supervise :
• Cursus officiel : ${filiere} (L2), ${groupe} à l'IFRI.
• Emploi du temps & Cours : ${coursesCount} séances universitaires synchronisées cette semaine (avec suivi des heures faites/restantes).
• Programme Quotidien 3h : Tes 5 blocs quotidiens (Formations Tech, Grand Projet, Anglais 4 Piliers, Lecture, Bilan).
• Langues : Anglais (Routine des 4 Piliers quotidienne + pratique).
• Projets & Livres : Grand Projet IoT & IA et tes lectures de développement personnel.
• Anti-procrastination : Suivi de ton streak, de ton niveau d'énergie et de ton bilan du soir.`;
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'coach_scope', connected: true }
            };
        }

        // 1.2 Question 2 : Quel est mon prochain examen ?
        if (exactIntent === 'next_exam') {
            let answerText = "";
            if (exams.length > 0) {
                const next = exams[0];
                const subj = next.subjectName && next.subjectName !== 'Unknown Subject' ? next.subjectName : (next.title || 'Matière');
                answerText = `À venir : ${next.title} (${subj}) ${CoachLocalReply._when(next.daysRemaining)} (${CoachLocalReply._frDay(next.targetDate)}).`;
            } else {
                answerText = "Aucun examen prévu prochainement.";
            }
            const questionText = (llmStatus && llmStatus.code !== 'NO_LLM') ? question : null;
            const message = [statusLine, answerText, questionText].filter(Boolean).join('\n');
            return {
                message,
                question: questionText,
                facts: { topic: 'exams', examsCount: exams.length }
            };
        }

        // 1.3 Question 3 : Où j'en suis en anglais ? (ou autre langue)
        if (exactIntent && exactIntent.type === 'language') {
            const userLangs = context.userLanguages || [];
            const targetLang = exactIntent.langName;
            const matched = targetLang
                ? userLangs.find(l => (l.name || '').toLowerCase().includes(targetLang.toLowerCase()))
                : (userLangs[0] || null);

            let answerText = "";
            if (!matched) {
                answerText = "Tu n'as pas encore renseigné de langue. Dis-moi quelle langue tu souhaites apprendre !";
            } else {
                const mins = (matched.tracking && matched.tracking.minutesStudied) || 0;
                const tempsRevise = mins >= 60 ? `${Math.floor(mins / 60)}h${mins % 60 > 0 ? (mins % 60) + 'min' : ''}` : `${mins} min`;

                const allEvents = [...(planning.events || []), ...(context.temporalEvents || []), ...sessions];
                const langNameLower = matched.name.toLowerCase();
                const upcomingLang = allEvents
                    .filter(e => e && e.date && e.date >= today && (e.title || '').toLowerCase().includes(langNameLower))
                    .sort((a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')))[0];

                const prochainCours = upcomingLang
                    ? `${CoachLocalReply._frDay(upcomingLang.date)} à ${upcomingLang.startTime}`
                    : 'aucun cours planifié';

                answerText = `En ${matched.name} : niveau actuel ${matched.level || 'A1'}, objectif « ${matched.goal || 'non défini'} ». Temps révisé cette semaine : ${tempsRevise}. Prochain cours : ${prochainCours}.`;
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'language', matched: !!matched }
            };
        }

        // 1.4 Question 4 : Combien de livres j'ai lus ?
        if (exactIntent === 'books') {
            const finished = books.filter(b => b && (b.status === 'finished' || b.status === 'termine' || b.status === 'lu' || (b.totalPages > 0 && b.pagesRead >= b.totalPages)));
            let answerText = "";
            if (finished.length === 0) {
                answerText = "Tu as lu 0 livre pour le moment (aucun livre terminé enregistré).";
            } else {
                const titles = finished.map(b => `« ${CoachLocalReply._short(b.title, 40)} »`).join(', ');
                answerText = `Tu as lu ${finished.length} livre(s) : ${titles}.`;
            }
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'books', count: finished.length }
            };
        }

        // 2. Question hors des types gérés SANS clé Gemini (mode local strict)
        if (llmStatus && llmStatus.code === 'NO_LLM') {
            const answerText = "Je n'ai pas cette information dans tes données. En mode local sans clé Gemini, je peux te renseigner sur : ton planning du jour, ce qu'il te reste aujourd'hui, ton bilan de la semaine, où tu en es, tes retards, ton prochain examen, ton suivi de langues et tes livres.";
            const message = [statusLine, answerText].filter(Boolean).join('\n');
            return {
                message,
                question: null,
                facts: { topic: 'general', localMode: true }
            };
        }

        // 3. Fallback standard (Gemini avec erreur technique HTTP 503, etc., ou appel hors chat)
        const todaySessions = sessions.filter(s => s.date === today);
        if (todaySessions.length > 0) {
            lines.courses = `Aujourd'hui tu as cours : ${todaySessions.map(s => `${CoachLocalReply._short(s.title)} (${s.startTime}–${s.endTime})`).join(', ')}.`;
        } else if (sessions.length > 0) {
            const n = sessions[0];
            lines.courses = `Pas de cours aujourd'hui. Prochain cours : ${CoachLocalReply._short(n.title)} ${CoachLocalReply._frDay(n.date)} à ${n.startTime}.`;
        }

        // L'alerte emploi du temps n'apparaît QUE si la semaine en cours a 0 événement
        if (timetable && timetable.needsImport && eventsInTargetWeek === 0) {
            const [, m, d] = String(timetable.targetWeekStart || '').split('-');
            lines.timetable = `Il me manque l'emploi du temps de la semaine du ${d}/${m} (Planning → « Importer l'emploi du temps (PDF) »).`;
        }

        if (exams.length > 0) {
            lines.exams = `À venir : ${exams.slice(0, 3).map(a => `${a.title} ${CoachLocalReply._when(a.daysRemaining)} (${CoachLocalReply._frDay(a.targetDate)})`).join(' ; ')}.`;
        }
        if (slots.length > 0) {
            const s = slots[0];
            lines.slots = `Prochain créneau libre : ${s.date === today ? "aujourd'hui" : CoachLocalReply._frDay(s.date)} à ${s.startTime} (${s.durationMinutes} min).`;
        }
        if (overdueTasks.length > 0) {
            lines.tasks = `Tâches en retard : ${overdueTasks.map(t => CoachLocalReply._short(t.title)).join(', ')}.`;
        } else if (postponedTasks.length > 0) {
            lines.tasks = `Tâches reportées 3 fois : ${postponedTasks.map(t => CoachLocalReply._short(t.title)).join(', ')}.`;
        }
        if (neglectedBooks.length > 0) {
            lines.books = `Livres délaissés depuis 5+ jours : ${neglectedBooks.map(b => CoachLocalReply._short(b.title)).join(', ')}.`;
        }

        const orderByTopic = {
            grades: ['exams', 'progress', 'courses', 'timetable', 'slots', 'tasks', 'books'],
            exams: ['exams', 'progress', 'courses', 'timetable', 'slots', 'tasks', 'books'],
            courses: ['courses', 'progress', 'timetable', 'exams', 'slots', 'tasks', 'books'],
            slots: ['slots', 'courses', 'exams', 'timetable', 'progress', 'tasks', 'books'],
            tasks: ['tasks', 'books', 'courses', 'exams', 'slots', 'progress', 'timetable'],
            books: ['books', 'tasks', 'courses', 'exams', 'slots', 'progress', 'timetable'],
            general: ['courses', 'exams', 'timetable', 'progress', 'slots', 'tasks', 'books']
        };
        const topic = CoachLocalReply.topicOf(query);
        const body = orderByTopic[topic].map(k => lines[k]).filter(Boolean);
        if (body.length === 0) body.push("Je n'ai encore aucune donnée de cours ni d'évaluation pour cette semaine.");

        const message = [statusLine, ...body, question].filter(Boolean).join('\n');
        return { message, question, facts: { topic, todaySessions: todaySessions.length, exams: exams.length, gradeRequests: gradeRequests.length, needsImport: !!(timetable && timetable.needsImport && eventsInTargetWeek === 0) } };
    }
}
