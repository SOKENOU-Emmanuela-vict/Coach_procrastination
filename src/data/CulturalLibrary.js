/**
 * Bibliothèque de Culture Intellectuelle (ressources francophones et anglophones)
 * organisée par grands thèmes + 5 incontournables + 5 questions d'entrée.
 */
export const CULTURE_THEMES = [
    { key: 'humain', icon: 'bi-person-heart', title: "L'être humain", subtitle: 'Cerveau, conscience, émotions, mémoire, psychologie' },
    { key: 'existence', icon: 'bi-compass', title: "L'existence", subtitle: 'Vie, mort, bonheur, liberté, identité, sens de la vie' },
    { key: 'connaissance', icon: 'bi-lightbulb', title: 'La connaissance', subtitle: 'Intelligence, vérité, science, croyances, perception' },
    { key: 'societe', icon: 'bi-bank', title: 'La société', subtitle: 'Cultures, civilisation, pouvoir, relations humaines, anthropologie' },
    { key: 'univers', icon: 'bi-stars', title: "L'univers", subtitle: "Physique, cosmologie, origine de la vie, temps et espace" },
    { key: 'futur', icon: 'bi-cpu', title: 'Le futur', subtitle: "Intelligence artificielle, transhumanisme, génétique, évolution de l'humanité" }
];

export const DEFAULT_CULTURE_RESOURCES = [
    // 1. L'être humain
    {
        id: 'cult_mcgill',
        title: 'Le cerveau à tous les niveaux – McGill',
        url: 'https://lecerveau.mcgill.ca/intermediaire.php/flash/i/i_11/i_11_p/i_11_p_hor/flash/i/i_03/i_03_cr/i_03_cr_dou/i_03_cr_dou.html',
        lang: 'FR',
        themes: ['humain'],
        description: 'Neurosciences, mémoire, rêves, émotions, conscience.',
        featured: true,
        featuredNote: "Pour comprendre l'être humain"
    },
    {
        id: 'cult_neurosapiens',
        title: 'Neurosapiens',
        url: 'https://www.neurosapiens.fr/',
        lang: 'FR',
        themes: ['humain'],
        description: 'Cerveau, comportements et psychologie.',
        featured: false
    },
    {
        id: 'cult_psychology_today',
        title: 'Psychology Today',
        url: 'https://www.psychologytoday.com/',
        lang: 'EN',
        themes: ['humain'],
        description: 'Psychologie, relations humaines, personnalité et comportements.',
        featured: false
    },
    {
        id: 'cult_stanford_consciousness',
        title: 'Stanford Encyclopedia – Consciousness',
        url: 'https://plato.stanford.edu/entries/consciousness/',
        lang: 'EN',
        themes: ['humain'],
        description: 'Les grandes théories philosophiques de la conscience.',
        featured: false
    },
    {
        id: 'cult_stanford_neuro_consciousness',
        title: 'The Neuroscience of Consciousness',
        url: 'https://plato.stanford.edu/archives/sum2024/entries/consciousness-neuroscience/index.html',
        lang: 'EN',
        themes: ['humain'],
        description: "Comment les neurosciences tentent d'expliquer la conscience.",
        featured: false
    },

    // 2. L'existence
    {
        id: 'cult_aeon',
        title: 'Aeon',
        url: 'https://aeon.co/',
        lang: 'EN',
        themes: ['existence'],
        description: "Grands questionnements sur l'existence et la condition humaine.",
        featured: true,
        featuredNote: 'Pour nourrir ta réflexion'
    },
    {
        id: 'cult_philomag',
        title: 'Philosophie Magazine',
        url: 'https://www.philomag.com/',
        lang: 'FR',
        themes: ['existence'],
        description: 'Philosophie, bonheur, mort, liberté et identité.',
        featured: false
    },
    {
        id: 'cult_stanford_freewill',
        title: 'Stanford – Free Will',
        url: 'https://plato.stanford.edu/entries/freewill/',
        lang: 'EN',
        themes: ['existence'],
        description: 'Le libre arbitre : sommes-nous réellement libres ?',
        featured: false
    },
    {
        id: 'cult_stanford_identity',
        title: 'Stanford – Personal Identity',
        url: 'https://plato.stanford.edu/entries/identity-personal/',
        lang: 'EN',
        themes: ['existence'],
        description: "Qu'est-ce qui fait que tu restes la même personne au fil du temps ?",
        featured: false
    },
    {
        id: 'cult_iep',
        title: 'Internet Encyclopedia of Philosophy',
        url: 'https://iep.utm.edu/',
        lang: 'EN',
        themes: ['existence'],
        description: 'Des articles approfondis sur les grandes questions philosophiques.',
        featured: false
    },

    // 3. La connaissance (+ partage vers société/univers pour The Conversation & Quanta)
    {
        id: 'cult_stanford_sep',
        title: 'Stanford Encyclopedia of Philosophy',
        url: 'https://plato.stanford.edu/',
        lang: 'EN',
        themes: ['connaissance'],
        description: 'Vérité, connaissance, conscience, intelligence et rationalité.',
        featured: true,
        featuredNote: 'Pour aller au fond des questions'
    },
    {
        id: 'cult_the_conversation',
        title: 'The Conversation',
        url: 'https://theconversation.com/',
        lang: 'FR/EN',
        themes: ['connaissance', 'societe'],
        description: 'Des chercheurs expliquent leurs découvertes et leurs analyses sur les sociétés humaines.',
        featured: false
    },
    {
        id: 'cult_quanta',
        title: 'Quanta Magazine',
        url: 'https://www.quantamagazine.org/',
        lang: 'EN',
        themes: ['connaissance', 'univers'],
        description: 'Découvertes scientifiques, physique fondamentale, cosmologie et mathématiques.',
        featured: true,
        featuredNote: 'Pour développer ta culture scientifique'
    },
    {
        id: 'cult_sciam',
        title: 'Scientific American',
        url: 'https://www.scientificamerican.com/',
        lang: 'EN',
        themes: ['connaissance'],
        description: 'Sciences, cognition, intelligence et découvertes.',
        featured: false
    },
    {
        id: 'cult_philpapers',
        title: 'PhilPapers',
        url: 'https://philpapers.org/',
        lang: 'EN',
        themes: ['connaissance'],
        description: 'Articles et publications de recherche en philosophie.',
        featured: false
    },

    // 4. La société
    {
        id: 'cult_arte',
        title: 'ARTE',
        url: 'https://www.arte.tv/fr/',
        lang: 'FR',
        themes: ['societe'],
        description: 'Documentaires sur les civilisations, les sociétés et les cultures.',
        featured: true,
        featuredNote: 'Pour découvrir le monde à travers les documentaires'
    },
    {
        id: 'cult_france_culture',
        title: 'France Culture',
        url: 'https://www.radiofrance.fr/franceculture',
        lang: 'FR',
        themes: ['societe'],
        description: 'Sociologie, anthropologie, histoire et philosophie.',
        featured: false
    },
    {
        id: 'cult_anthropology_net',
        title: 'Anthropology.net',
        url: 'https://www.anthropology.net/',
        lang: 'EN',
        themes: ['societe'],
        description: 'Anthropologie et évolution des sociétés humaines.',
        featured: false
    },
    {
        id: 'cult_smithsonian',
        title: 'Smithsonian Magazine',
        url: 'https://www.smithsonianmag.com/',
        lang: 'EN',
        themes: ['societe'],
        description: 'Histoire humaine, cultures, découvertes et civilisations.',
        featured: false
    },

    // 5. L'univers
    {
        id: 'cult_nasa_universe',
        title: 'NASA – Universe',
        url: 'https://science.nasa.gov/universe/',
        lang: 'EN',
        themes: ['univers'],
        description: 'Galaxies, trous noirs, matière noire et univers.',
        featured: false
    },
    {
        id: 'cult_nasa_cosmic',
        title: 'NASA – Cosmic History',
        url: 'https://science.nasa.gov/universe/overview/',
        lang: 'EN',
        themes: ['univers'],
        description: "Histoire et évolution de l'univers.",
        featured: false
    },
    {
        id: 'cult_esa',
        title: 'ESA – European Space Agency',
        url: 'https://www.esa.int/',
        lang: 'EN',
        themes: ['univers'],
        description: 'Exploration spatiale et découvertes astronomiques.',
        featured: false
    },
    {
        id: 'cult_iap',
        title: "Institut d'astrophysique de Paris",
        url: 'https://www.iap.fr/',
        lang: 'FR',
        themes: ['univers'],
        description: 'Recherche en astrophysique et cosmologie.',
        featured: false
    },

    // 6. Le futur
    {
        id: 'cult_mit_tr',
        title: 'MIT Technology Review',
        url: 'https://www.technologyreview.com/',
        lang: 'EN',
        themes: ['futur'],
        description: 'IA, biotechnologies et innovations.',
        featured: false
    },
    {
        id: 'cult_fli',
        title: 'Future of Life Institute',
        url: 'https://futureoflife.org/',
        lang: 'EN',
        themes: ['futur'],
        description: "Risques existentiels, IA et avenir de l'humanité.",
        featured: false
    },
    {
        id: 'cult_nature',
        title: 'Nature',
        url: 'https://www.nature.com/',
        lang: 'EN',
        themes: ['futur'],
        description: 'Recherche scientifique, génétique et biotechnologies.',
        featured: false
    },
    {
        id: 'cult_stanford_ai',
        title: 'Stanford – Artificial Intelligence',
        url: 'https://plato.stanford.edu/entries/artificial-intelligence/',
        lang: 'EN',
        themes: ['futur'],
        description: "Questions philosophiques sur l'intelligence artificielle.",
        featured: false
    },
    {
        id: 'cult_owid',
        title: 'Our World in Data',
        url: 'https://ourworldindata.org/',
        lang: 'EN',
        themes: ['futur'],
        description: "Évolution de l'humanité à travers les données et les recherches.",
        featured: false
    }
];

export const CULTURE_STARTER_QUESTIONS = [
    {
        id: 'q_conscience',
        question: 'Pourquoi avons-nous une conscience ?',
        resourceId: 'cult_stanford_consciousness'
    },
    {
        id: 'q_realite',
        question: 'Notre cerveau construit-il notre réalité ?',
        resourceId: 'cult_mcgill'
    },
    {
        id: 'q_libre_arbitre',
        question: 'Sommes-nous réellement maîtres de nos décisions ?',
        resourceId: 'cult_stanford_freewill'
    },
    {
        id: 'q_humain_animal',
        question: "Qu'est-ce qui différencie fondamentalement l'être humain des autres animaux ?",
        resourceId: 'cult_anthropology_net'
    },
    {
        id: 'q_ia_conscience',
        question: 'Une intelligence artificielle pourrait-elle un jour être consciente ?',
        resourceId: 'cult_stanford_ai'
    }
];
