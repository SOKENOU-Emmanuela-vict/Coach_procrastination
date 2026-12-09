/**
 * Détection par règles (sans LLM) des messages du chat qui pilotent la boucle académique :
 *  - annonce d'une évaluation : « j'ai examen de structures algébriques le 15/10 », « CC de POO jeudi »,
 *    « devoir de stats le 20 octobre », « interro d'IA demain » ;
 *  - réponse à « As-tu des notes à me donner pour X ? » : « 14/20 », « 14 », « j'ai eu 12,5 » ;
 *  - note annoncée spontanément : « j'ai eu 14/20 en algèbre » ;
 *  - « pas encore » / « pas de note » (le coach redemandera plus tard).
 */

const norm = (text) => String(text || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const MONTHS = { janvier: 1, janv: 1, fevrier: 2, fevr: 2, fev: 2, mars: 3, avril: 4, avr: 4, mai: 5, juin: 6, juillet: 7, juil: 7,
    aout: 8, septembre: 9, sept: 9, octobre: 10, oct: 10, novembre: 11, nov: 11, decembre: 12, dec: 12 };
const WEEKDAYS = { dimanche: 0, lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };

// Type d'évaluation (ordre : le plus spécifique d'abord)
const KINDS = [
    { re: /\b(partiel|partiels)\b/, type: 'Partiel' },
    { re: /\b(rattrapage)\b/, type: 'Rattrapage' },
    { re: /\b(cc|controle continu|controle|devoir surveille|ds)\b/, type: 'CC' },
    { re: /\b(interro|interrogation|test)\b/, type: 'Interrogation' },
    { re: /\b(devoir|dm)\b/, type: 'Devoir' },
    { re: /\b(tp note|projet note|soutenance)\b/, type: 'Projet' },
    { re: /\b(expose|exposes|presentation|presentations|oral|oraux)\b/, type: 'Exposé' },
    { re: /\b(examen|examens|exam|exams|evaluation|epreuve|compo|composition)\b/, type: 'Examen' }
];

/**
 * Date relative ou absolue trouvée dans le texte (normalisé), par rapport à `today` (Date locale).
 * L'année est déduite : une date déjà passée de plus de 30 jours est reportée à l'année suivante.
 * @returns {{ date: string, raw: string } | null}
 */
export function parseFrenchDate(t, today = new Date()) {
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const withYear = (d, m, y) => {
        let year = y ? (y < 100 ? 2000 + y : y) : base.getFullYear();
        let dt = new Date(year, m - 1, d);
        if (dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
        if (!y && (base - dt) > 30 * 86400000) dt = new Date(year + 1, m - 1, d);
        return dt;
    };
    let m = t.match(/\b(\d{1,2})\s*[\/.\-]\s*(\d{1,2})(?:\s*[\/.\-]\s*(\d{2,4}))?\b/);
    if (m) {
        const dt = withYear(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null);
        if (dt) return { date: fmt(dt), raw: m[0] };
    }
    m = t.match(/\b(\d{1,2})(?:er)?\s+(janvier|janv|fevrier|fevr|fev|mars|avril|avr|mai|juin|juillet|juil|aout|septembre|sept|octobre|oct|novembre|nov|decembre|dec)\.?(?:\s+(\d{4}))?\b/);
    if (m) {
        const dt = withYear(Number(m[1]), MONTHS[m[2]], m[3] ? Number(m[3]) : null);
        if (dt) return { date: fmt(dt), raw: m[0] };
    }
    if (/\bapres demain\b/.test(t)) { const d = new Date(base); d.setDate(d.getDate() + 2); return { date: fmt(d), raw: 'après-demain' }; }
    if (/\bdemain\b/.test(t)) { const d = new Date(base); d.setDate(d.getDate() + 1); return { date: fmt(d), raw: 'demain' }; }
    if (/\baujourd hui\b|\bce matin\b|\bcet apres midi\b|\bce soir\b/.test(t)) return { date: fmt(base), raw: "aujourd'hui" };
    m = t.match(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)(\s+prochain)?\b/);
    if (m) {
        const target = WEEKDAYS[m[1]];
        const d = new Date(base);
        let delta = (target - d.getDay() + 7) % 7;
        if (delta === 0) delta = 7; // « lundi » dit un lundi = lundi prochain
        if (m[2] && delta < 7 && /semaine prochaine/.test(t) === false) { /* « jeudi prochain » = le prochain jeudi */ }
        d.setDate(d.getDate() + delta);
        return { date: fmt(d), raw: m[0] };
    }
    return null;
}

/**
 * « j'ai examen de X le 15/10 » → { type: 'Examen', subjectPhrase: 'x', date: '2026-10-15', rawDate }
 * Exige un mot d'évaluation ET une matière ; la date peut manquer (date: null → le coach la demandera).
 * Les questions (« quand est mon examen ? ») et les demandes de planification ne sont pas des annonces.
 */
export function parseExamAnnouncement(text, today = new Date()) {
    const t = norm(text);
    if (!t || t.length > 240) return null;
    if (/\b(peux[- ]tu|pourrais[- ]tu|fais[- ]moi|organise[- ]moi|fais le planning|fais mon planning|faire mon planning|plan de revision|planning de revision)\b/.test(t)) return null;
    const kind = KINDS.find(k => k.re.test(t));
    if (!kind) return null;
    if (/\?\s*$/.test(String(text).trim()) && !/\b(j ai|on a|nous avons|il y a)\b/.test(t)) return null;
    if (/\b(planifie|planifier|aide moi|revise|reviser|revision|revisions)\b/.test(t) && !/\b(j ai|on a|nous avons|il y a|prevu|aura)\b/.test(t)) return null;
    if (/\b(j ai eu|note|notes|\d+(?:[.,]\d+)?\s*\/\s*20)\b/.test(t) && !/\b(le|du|ce|demain|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)\b/.test(t)) return null;

    const dateInfo = parseFrenchDate(t, today);
    // Matière : ce qui suit « examen de / d' / en / sur » jusqu'à la date ou la fin
    const kw = t.match(new RegExp(`${kind.re.source}\\s*(?:\\d+\\s*)?(?:de la |de l |du |des |de |d |en |sur |pour )?(.*)$`));
    let phrase = kw ? kw[kw.length - 1] : '';
    if (dateInfo) phrase = phrase.split(dateInfo.raw)[0];
    phrase = phrase
        .replace(/\b(le|la|les|ce|cette|prochain|prochaine|semaine|qui vient|a|au|pour|vers|dans|jours?|heures?|h)\b\s*$/g, ' ')
        .replace(/\b(le|ce)\s*$/g, ' ')
        .replace(/\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|apres demain|aujourd hui)\b.*$/, ' ')
        .replace(/\b\d{1,2}\s*h\s*\d{0,2}\b.*$/, ' ')
        .replace(/[^a-z0-9+ ]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    phrase = phrase.replace(/\s+(le|la|les|du|de|ce|cette|en)$/, '').trim();
    if (!phrase || phrase.length < 2) return null;
    return { type: kind.type, subjectPhrase: phrase, date: dateInfo ? dateInfo.date : null, rawDate: dateInfo ? dateInfo.raw : null };
}

/**
 * Note dans une réponse courte : « 14/20 », « 14 », « 12,5 », « j'ai eu 15 sur 20 ».
 * @returns {{ score: number, max: number } | null}
 */
export function parseGradeAnswer(text) {
    const t = norm(text);
    if (!t || t.length > 120) return null;
    let m = t.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:\/|sur)\s*(\d{1,3})\b/);
    if (m) {
        const score = Number(m[1].replace(',', '.')), max = Number(m[2]);
        if (max > 0 && score >= 0 && score <= max) return { score, max };
        return null;
    }
    m = t.match(/^(?:(?:j ai eu|j ai|eu|note|ma note|c est|j ai obtenu|obtenu)\s+)?(\d{1,2}(?:[.,]\d{1,2})?)(?:\s*(?:pts?|points?))?\s*(?:[.!]|$)/);
    if (m) {
        const score = Number(m[1].replace(',', '.'));
        if (score >= 0 && score <= 20) return { score, max: 20 };
    }
    return null;
}

/**
 * Note annoncée avec la matière : « j'ai eu 14/20 en algèbre », « 15 en POO ».
 * @returns {{ score, max, subjectPhrase } | null}
 */
export function parseGradeStatement(text) {
    const t = norm(text);
    if (!t || t.length > 200) return null;
    const m = t.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:(?:\/|sur)\s*(\d{1,3}))?\s*(?:en|au|a l|a la|de|d)\s+([a-z0-9+ ]{2,})$/);
    if (!m) return null;
    if (!/\b(j ai eu|eu|note|obtenu|j ai)\b/.test(t) && !m[2]) return null;
    const score = Number(m[1].replace(',', '.'));
    const max = m[2] ? Number(m[2]) : 20;
    if (!(max > 0) || score < 0 || score > max) return null;
    const phrase = m[3].replace(/\b(examen|exam|cc|devoir|partiel|interro|interrogation)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!phrase) return null;
    return { score, max, subjectPhrase: phrase };
}

/** « pas encore », « pas de note », « non pas encore »… */
export function isNotYetAnswer(text) {
    const t = norm(text);
    if (!t || t.length > 80) return false;
    return /\b(pas encore|pas de notes?|pas eu de notes?|aucune note|pas recu|pas les notes|toujours pas|non)\b/.test(t);
}

/** « j'ai lu 20 pages du livre Dune », « j'ai lu 5 pages » */
export function parseBookProgress(text) {
    const t = norm(text);
    const m = t.match(/\b(lu|avancer? de)\s+(\d+)\s+(pages?|chapitres?)(?:\s+(?:de|du|dans|sur)\s+(.+))?/);
    if (!m) return null;
    return {
        amount: parseInt(m[2], 10),
        unit: m[3].startsWith('page') ? 'pages' : 'chapters',
        titlePhrase: m[4] ? m[4].replace(/\s+(ce|le|la|les|livre)\s*$/, '').trim() : null
    };
}

/** « ajoute faire les courses », « rappelle moi de faire le ménage », « il faut que je fasse les vitres » */
export function parsePersonalTaskCreation(text) {
    const t = norm(text);
    if (!t || t.length > 100) return null;
    if (t.includes('?') || /\b(planning|programme|reviser|revisions|revision|examen|examens|devoir|cours|emploi du temps|coach|expos[ée]|aide moi|peux[- ]tu|pourrais[- ]tu)\b/.test(t)) {
        return null;
    }
    const m = t.match(/\b(ajoute|rappelle moi de|il faut que je|je dois|penser a)\s+(.+)\b/);
    if (!m) return null;
    const isTaskContext = t.includes('tache') || t.includes('taches') || m[1].includes('rappelle') || m[1].includes('faut que') || m[1].includes('dois') || m[1].includes('penser a');
    if (!isTaskContext) return null;
    let title = m[2].replace(/\b(a mes taches|dans mes taches|une tache)\b/g, '').trim();
    if (!title || title.length < 2) return null;
    return { title };
}

/** « j'ai fini la tâche X », « j'ai terminé de faire les courses » */
export function parseTaskCompletion(text) {
    const t = norm(text);
    const m = t.match(/\b(fini|termine|acheve)(?:e|s|es)?\s*(?:de|la tache|le projet)?\s+(.+)\b/);
    if (!m) return null;
    let title = m[2].trim();
    if (!title || title.length < 2) return null;
    return { title };
}

/** « change l'échéance de X au 15/10 », « repousse X à demain » */
export function parseItemUpdate(text, today = new Date()) {
    const t = norm(text);
    const m = t.match(/\b(change|modifie|repousse|decale)\s+(?:l echeance de |la date de )?(?:la tache |le projet |le livre |l objectif )?(.+?)\s+(?:au|a|le|jusqu au)\s+(.+)\b/);
    if (!m) return null;
    let title = m[2].trim();
    let dateStr = m[3].trim();
    // parseFrenchDate a besoin du contexte pour bien matcher
    const dateInfo = parseFrenchDate(t, today); // On passe la phrase entière pour que la date soit extraite
    if (!title || !dateInfo) return null;
    
    // Nettoyer le titre (enlever la date matchée de la fin si elle a fuité)
    title = title.replace(dateInfo.raw, '').trim();
    return { titlePhrase: title, newDate: dateInfo.date };
}

/** « supprime la tâche X », « supprime le projet Y » */
export function parseItemDeletion(text) {
    const t = norm(text);
    const m = t.match(/\b(supprime|efface|retire|enleve)\s+(?:la tache |le projet |le livre |l objectif |l element )?(.+)\b/);
    if (!m) return null;
    let title = m[2].replace(/\b(s il te plait|stp)\b/g, '').trim();
    if (!title || title.length < 2) return null;
    return { titlePhrase: title };
}

/**
 * Détection des questions sur les cours et documents (RAG local et distant) :
 *  - « quels documents j'ai ? » / « mes documents »
 *  - « résume le document <titre> » / « aperçu du document <titre> »
 *  - « que dit mon cours de <matière> sur <sujet> ? » / « que dit mon cours sur <sujet> ? »
 *  - « cherche <mot> dans mes cours » / « cherche <mot> »
 * @param {string} text
 * @returns {{ type: string, topic?: string, subjectPhrase?: string, titlePhrase?: string } | null}
 */
export function parseCourseQuery(text) {
    if (!text) return null;
    const raw = String(text).trim();
    const t = norm(raw);
    if (!t) return null;

    // 1. « quels documents j'ai ? », « mes documents », « quels sont mes documents », « liste mes documents »
    if (/\b(quels? (?:sont )?mes documents|quels? documents? (?:j ai|ai je)|qu est ce que j ai comme documents|liste (?:de )?mes documents|mes documents)\b/.test(t) || t === 'documents' || t === 'mes documents ?') {
        return { type: 'list_documents' };
    }

    // 2. « résume le document <titre> », « résume <titre> », « résumé du document <titre> », « aperçu du document <titre> »
    const mResume = t.match(/\b(?:resume|resume moi|resumer|apercu de|apercu du|resume du document|resume le document)\s+(?:du document |le document |document )?(.+)$/);
    if (mResume && !t.includes('mon cours sur') && !t.includes('cherche')) {
        const titlePhrase = mResume[1].replace(/[?!.]+$/, '').trim();
        if (titlePhrase.length >= 2) {
            return { type: 'summarize_document', titlePhrase, rawQuery: raw };
        }
    }

    // 3. « que dit mon cours de <matière> sur <sujet> ? », « que dit mon cours d'<matière> sur <sujet> ? », « que dit mon cours sur <sujet> ? »
    const mQueDit = t.match(/\bque dit (?:mon |le )?cours\s*(?:d |de |du |des )?([a-z0-9+ ]+?)?\s*sur\s+(.+)$/);
    if (mQueDit) {
        const subjectPhrase = mQueDit[1] ? mQueDit[1].trim() : null;
        let topic = mQueDit[2].replace(/[?!.]+$/, '').trim();
        // Nettoyer les articles initiaux (le, la, les, l')
        topic = topic.replace(/^(?:l |le |la |les |des |du |de |d )/, '').trim();
        return { type: 'course_query', subjectPhrase, topic, rawQuery: raw };
    }

    // 4. « cherche <mot> dans mes cours », « cherche <mot> dans mes documents », « cherche <mot> », « recherche <mot> dans mes cours »
    const mCherche = t.match(/\b(?:cherche|chercher|recherche|rechercher|trouve|trouver)\s+(.+?)(?:\s+dans\s+(?:mes |les )?(?:cours|documents))?$/);
    if (mCherche) {
        let topic = mCherche[1].replace(/\s+dans (?:mes |les )?(?:cours|documents).*$/, '').replace(/[?!.]+$/, '').trim();
        topic = topic.replace(/^(?:l |le |la |les |des |du |de |d )/, '').trim();
        if (topic.length >= 2 && !topic.startsWith('a ') && !topic.startsWith('de ')) {
            return { type: 'course_search', topic, rawQuery: raw };
        }
    }

    return null;
}

/**
 * Détection des demandes de planification automatique des révisions de cours :
 * « planifie mes révisions », « programme mes révisions », « révisions de la semaine », « cale mes révisions »
 */
export function parseCourseRevisionIntent(text) {
    const t = norm(text);
    if (!t || t.length > 150) return false;
    return /\b(planifie|programme|cale|organise|pose|ajoute|mets|genere)\s+(?:mes\s+|les\s+|un\s+programme\s+de\s+)?r[ée]visions?\b/.test(t)
        || /\b(?:programme\s+de\s+|plan\s+de\s+)?r[ée]visions?\s+(?:de\s+la\s+semaine|des\s+cours|automatique)\b/.test(t)
        || t === 'revisions' || t === 'mes revisions' || t === 'reviser mes cours';
}

/**
 * Détection des demandes de planification du Programme 3h (180 min strict) :
 * « programme 3h », « planifie mon programme », « mes 3 heures », « programme intensif »
 */
export function parseDailyProgramIntent(text) {
    const t = norm(text);
    if (!t || t.length > 150) return false;
    return /\b(programme\s+(?:3\s*h|3\s*heures|intensif)|planifie\s+(?:mon\s+)?programme|mes\s+3\s*heures|3\s*h\s+par\s+jour|programme\s+du\s+jour)\b/.test(t)
        || t === 'programme 3h' || t === 'programme intensif' || t === 'mes 3h';
}

const fmtHHMM = (hStr, mStr) => {
    const h = parseInt(hStr, 10);
    const m = mStr ? parseInt(mStr, 10) : 0;
    if (isNaN(h) || h < 0 || h > 23 || isNaN(m) || m < 0 || m > 59) return null;
    return `${pad(h)}:${pad(m)}`;
};

/**
 * Extrait startTime / endTime depuis une expression horaire française (« jusqu'à 15h », « de 12h30 à 15h », « jusu'à 15h »).
 */
export function parseTimeRangeFromText(text) {
    const t = norm(text);
    if (!t) return { startTime: null, endTime: null };

    let startTime = null;
    let endTime = null;

    const rangeMatch = t.match(/\bde\s+(\d{1,2})\s*(?:h|:)\s*(\d{0,2})\s*(?:a|au|jusqu\s*a|jusqua|-)\s*(\d{1,2})\s*(?:h|:)\s*(\d{0,2})\b/);
    if (rangeMatch) {
        startTime = fmtHHMM(rangeMatch[1], rangeMatch[2]);
        endTime = fmtHHMM(rangeMatch[3], rangeMatch[4]);
        return { startTime, endTime };
    }

    const endMatch = t.match(/\b(?:jusqu\s*a|jusqua|jusu\s*a|jusua|jusque|avant|fini(?:r|s)?\s+a)\s*(\d{1,2})\s*(?:h|:)\s*(\d{0,2})\b/);
    if (endMatch) {
        endTime = fmtHHMM(endMatch[1], endMatch[2]);
    }

    const startMatch = t.match(/\b(?:a\s+partir\s+de|des|depuis)\s+(\d{1,2})\s*(?:h|:)\s*(\d{0,2})\b/);
    if (startMatch) {
        startTime = fmtHHMM(startMatch[1], startMatch[2]);
    }

    return { startTime, endTime };
}

/**
 * Détecte une précision horaire courte en suivi de conversation (ex. « jusqu'à 15h », « jusu'à 15h », « de 13h à 15h »).
 */
export function parseFocusedTimeOnly(text) {
    const t = norm(text);
    if (!t || t.length > 60) return null;
    const range = parseTimeRangeFromText(t);
    if (!range.endTime && !range.startTime) return null;
    if (/\b(revis|examen|note|livre|projet)\b/.test(t)) return null;
    return range;
}

/**
 * Détection des demandes ciblées de révision par blocs adaptés sur une journée :
 * Ex : « programme ma journée sur des blocs d'heure de révisions de structure algébriques pour cette journée jusqu'à 15h »
 */
export function parseFocusedRevisionDayIntent(text, today = new Date()) {
    const t = norm(text);
    if (!t) return null;

    const hasScheduleAction = /\b(programm\w*|planifi\w*|cal\w*|organis\w*|prepar\w*|gener\w*|mets|fais|reparti\w*)\b/.test(t)
        || /\bblocs?\s+(?:d\s*heure|horaires?|de\s+revisions?)\b/.test(t);
    const hasRevisionCue = /\b(revis\w*|etud\w*|bachot\w*|travaill\w*)\b/.test(t);
    if (!hasScheduleAction || !hasRevisionCue) return null;

    const mSubj = t.match(/\b(?:revisions?|reviser|etudier|travailler|bachoter)\s+(?:de|d|du|des|sur|en|pour|la\s+matiere)?\s*([^.!?\n()]+?)(?:\s+(?:pour\s+(?:cette\s+journee|aujourd\s*hui|demain)|aujourd\s*hui|cette\s+journee|demain|jusqu\s*a|jusqua|jusu\s*a|avant|a\s+partir\s+de|de\s+\d{1,2}\s*h|avec\s+(?:des\s+)?pauses?|sans\s+pauses?|en\s+blocs?|par\s+blocs?)|[.,!?\n()]|$)/);
    if (!mSubj) return null;

    let subjectPhrase = mSubj[1]
        .replace(/^(?:la|le|les|des|du|de|d|un|une)\s+/, '')
        .replace(/\b(s\s*il\s*te\s*plait|stp|ce\s+jour)\b/g, '')
        .trim();

    if (!subjectPhrase || subjectPhrase.length < 3) return null;
    if (/^(la\s+semaine|mes\s+cours|les\s+cours|cours|mon\s+examen|ma\s+journee|aujourd\s*hui|demain)$/.test(subjectPhrase)) {
        return null;
    }

    const { startTime, endTime } = parseTimeRangeFromText(t);
    const dateInfo = parseFrenchDate(t, today);

    return {
        subjectPhrase,
        date: dateInfo ? dateInfo.date : fmt(new Date(today.getFullYear(), today.getMonth(), today.getDate())),
        startTime,
        endTime,
        includeBreaks: !/\bsans\s+pauses?\b/.test(t)
    };
}

/**
 * Détection des demandes de suppression des blocs générés autour de l'emploi du temps
 * (Programme 3h, révisions auto, blocs ciblés), en gardant intacts les cours & examens :
 * Ex : « supprime tous les autres programmes autour », « supprime le programme autour de l'emploi du temps »
 */
export function parseClearAroundTimetableIntent(text, today = new Date()) {
    const t = norm(text);
    if (!t) return null;

    const hasDeleteVerb = /\b(supprim\w*|effac\w*|enlev\w*|retir\w*|vid\w*|nettoi\w*|garde\s+(?:uniquement|seulement|strictement)|ne\s+garde\s+que)\b/.test(t);
    const hasProgramTarget = /\b(autres?\s+programmes?|programmes?\s+autour|programme\s*3\s*h|autour\s+de\s+l?\s*emploi|autour\s+des\s+cours|autour\s+du\s+planning|ce\s+qui\s+est\s+autour|tout\s+autour|tous\s+les\s+blocs|uniquement\s+l?\s*emploi\s+du\s+temps|seulement\s+l?\s*emploi\s+du\s+temps|strictement\s+l?\s*emploi|que\s+mes\s+cours)\b/.test(t)
        || (/\b(supprim\w*|effac\w*|enlev\w*|retir\w*)\b/.test(t) && /\b(programme|programmes|revisions?|blocs?)\b/.test(t) && /\b(autour|emploi\s+du\s+temps|cours|edt)\b/.test(t));

    if (!hasDeleteVerb || !hasProgramTarget) return null;

    const isTodayOnly = /\b(aujourd\s*hui|du\s+jour|pour\s+aujourd\s*hui|ce\s+jour)\b/.test(t) && !/\bsemaine\b/.test(t);
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return {
        scope: isTodayOnly ? 'today' : 'week',
        date: fmt(base)
    };
}

function inferProgramSectionFromText(chunkText) {
    const n = norm(chunkText);
    if (/\b(certif\w*|formation\w*|cisco|kaggle|nvidia|coursera|udemy|badge|mooc)\b/.test(n)) return 'academic_cert';
    if (/\b(projet\w*|prototype|portfolio|application|site\s+web|github)\b/.test(n)) return 'academic_project';
    if (/\b(langue\w*|anglais|espagnol|allemand|italien|japonais|chinois|arabe|english)\b/.test(n)) return 'languages';
    if (/\b(livre\w*|lire|lecture\w*|roman\w*|book)\b/.test(n)) return 'life_book';
    if (/\b(habitude\w*|sport|fitness|courir|meditat\w*|sommeil|routine\s+matinale)\b/.test(n)) return 'life_habit';
    if (/\b(matiere\w*|cours|revision\w*|examen\w*|ecue|ue|algo\w*|reseau\w*|maths?|physique)\b/.test(n)) return 'academic_subject';
    return 'bureau_goal';
}

function parseProgramObjectiveChunk(rawChunk, defaultEnd) {
    let txt = String(rawChunk || '').trim();
    if (!txt) return null;
    let dailyMinutes = 0;
    const minMatch = txt.match(/(\d+)\s*(?:min(?:utes?)?(?:\s*\/\s*j(?:our)?)?)\b/i);
    const hrMatch = !minMatch ? txt.match(/(\d+)\s*(?:h(?:eures?)?(?:\s*\/\s*j(?:our)?)?)\b/i) : null;
    if (minMatch) {
        dailyMinutes = Math.max(0, parseInt(minMatch[1], 10) || 0);
        txt = txt.replace(minMatch[0], ' ');
    } else if (hrMatch) {
        dailyMinutes = Math.max(0, (parseInt(hrMatch[1], 10) || 0) * 60);
        txt = txt.replace(hrMatch[0], ' ');
    }
    const section = inferProgramSectionFromText(txt);
    const title = txt
        .replace(/^(?:un\s+|une\s+|des\s+|de\s+la\s+|du\s+|l\s*'|objectif\s*:?\s*)/i, '')
        .replace(/[()]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!title || title.length < 2) return null;
    return {
        title,
        section,
        dailyMinutes,
        deadline: defaultEnd || null
    };
}

/**
 * Détecte les commandes de création/ajout de programme et d'objectifs via le Coach :
 * - « Crée un programme Janvier-Février du 2027-01-05 au 2027-02-28 avec certification Python 45 min/j et lire 2 livres »
 * - « Ajoute l'objectif Espagnol 30 min/j à mon programme »
 * - « Montre mes programmes archivés »
 */
export function parseProgramManagementIntent(text, today = new Date()) {
    const raw = String(text || '').trim();
    const t = norm(raw);
    if (!t) return null;

    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const isoDates = [...raw.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)].map(m => m[1]);

    const resolveMonthPair = () => {
        const months = {
            janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6,
            juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12
        };
        const mPair = t.match(/\b(?:de|du)\s+([a-z]+)\s+(?:a|au|jusqu\s*a)\s+([a-z]+)\b/);
        if (mPair && months[mPair[1]] && months[mPair[2]]) {
            const m1 = months[mPair[1]];
            const m2 = months[mPair[2]];
            let y1 = base.getFullYear();
            if (m1 < base.getMonth() + 1) y1 += 1;
            const y2 = m2 < m1 ? y1 + 1 : y1;
            const lastDay = new Date(y2, m2, 0).getDate();
            return {
                startDate: `${y1}-${pad(m1)}-01`,
                endDate: `${y2}-${pad(m2)}-${pad(lastDay)}`
            };
        }
        return null;
    };

    const isArchiveQuery = /\b(archives?|historique|anciens?\s+programmes?|quels?\s+programmes?)\b/.test(t)
        && /\b(programmes?|montre|affiche|liste|voir|quels)\b/.test(t);
    if (isArchiveQuery) {
        return { action: 'list_programs' };
    }

    const isAddObj = /\b(ajout\w*|met\w*|rajout\w*|integr\w*)\b/.test(t)
        && /\b(objectif\w*|but\w*)\b/.test(t)
        && /\bprogramme\b/.test(t);
    if (isAddObj) {
        let objBody = raw
            .replace(/^.*?(?:objectif\s*:?\s*)/i, '')
            .replace(/\s+(?:dans|a|au)\s+(?:mon\s+)?programme.*$/i, '')
            .trim();
        if (!objBody) objBody = raw;
        const parsed = parseProgramObjectiveChunk(objBody, null);
        if (parsed) {
            return { action: 'add_program_objective', objective: parsed };
        }
    }

    const isCreateProg = /\b(cre\w*|nouveau|demarr\w*|lanc\w*|fais\s+un|mets\s+en\s+place)\b/.test(t)
        && /\bprogramme\b/.test(t)
        && !/\b(3\s*h|3\s*heures|programme\s+d\s*aujourd\s*hui)\b/.test(t);
    if (isCreateProg) {
        const monthPair = resolveMonthPair();
        const startDate = isoDates[0] || (monthPair ? monthPair.startDate : fmt(base));
        const endDate = isoDates[1] || (monthPair ? monthPair.endDate : fmt(new Date(base.getFullYear(), base.getMonth() + 1, base.getDate())));

        let title = 'Nouveau Programme';
        const mTitle = raw.match(/programme\s+(?:appele|nomme|intitule)?\s*[«"]?([^«"\n,]+?)[»"]?(?=\s+(?:du|de|avec|:|\b\d{4}-\d{2}-\d{2}\b)|$)/i);
        if (mTitle && mTitle[1].trim().length >= 2) {
            const cand = mTitle[1].trim();
            title = /^programme\b/i.test(cand) ? cand : `Programme ${cand}`;
        }

        const withSplit = raw.split(/\bavec\b\s*:?\s*/i);
        const objRawList = withSplit.length > 1
            ? withSplit.slice(1).join(' ').split(/\s*(?:,|;|\bet\b|\+)\s*/i)
            : [];
        const objectives = objRawList
            .map(ch => parseProgramObjectiveChunk(ch, endDate))
            .filter(Boolean);

        return {
            action: 'create_program',
            title,
            startDate,
            endDate,
            objectives
        };
    }

    return null;
}
