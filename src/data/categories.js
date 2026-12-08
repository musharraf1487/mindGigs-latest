/**
 * categories.js — the single source of truth for expert categories.
 *
 * Every surface that shows, filters, or assigns a category imports from here:
 * the onboarding wizard, the expert dashboard's Settings tab, the experts
 * directory's filter pills, and scripts/recategorizeExperts.js.
 *
 * Previously each of those carried its own list. Onboarding wrote one of seven
 * buckets (Tech / Health / Finance / Law / Coaching / Creative / Business)
 * while the directory filtered on a different nine (AI, Developers, Marketers,
 * Designers, Lawyers, Consultants, Coaches…) glued together by an ad-hoc alias
 * map — so "Coaches" matched nothing at all, and a physiotherapist, a
 * pathologist, a highway engineer and a music producer were all funnelled into
 * whichever of the seven fit least badly.
 */

/**
 * The full taxonomy, in display order. Related fields sit next to each other so
 * the directory's pill row reads as groups rather than an alphabet soup.
 *
 * The directory only renders the pills that actually have experts behind them,
 * so this list can stay ahead of the roster without cluttering the UI.
 */
export const EXPERT_CATEGORIES = [
  // Technology
  'AI & Data',
  'Software Development',
  'Cybersecurity',
  'Product & UX',
  // Business
  'Business & Strategy',
  'Marketing & Growth',
  'Sales',
  'Finance & Investing',
  'Operations & Supply Chain',
  'International Trade',
  'Real Estate',
  'Legal & Compliance',
  'HR & Recruiting',
  'Career Development',
  // People & growth
  'Coaching & Leadership',
  'Personal Development',
  'Mental Health & Wellbeing',
  'Spirituality & Faith',
  // Health
  'Health & Medicine',
  'Fitness & Nutrition',
  // Creative
  'Design & Branding',
  'Writing & Publishing',
  'Content & Social Media',
  'Music & Audio',
  'Film & Photography',
  'Fashion & Beauty',
  // Knowledge & craft
  'Education & Academia',
  'Engineering',
  'Science & Environment',
  'Languages',
  'Food & Hospitality',
  'Travel & Lifestyle',
  'Sports & Performance',
  'Gaming & Esports',
];

/**
 * Old category values (and the directory's old filter-pill labels) mapped onto
 * the taxonomy above. Kept indefinitely: a user doc written before this change
 * still says "Tech", and nothing rewrites a doc just because someone looked at
 * it. Anything unrecognised passes through untouched rather than being dropped,
 * so a hand-set category an admin typed in Firestore survives.
 */
export const LEGACY_CATEGORY_ALIASES = {
  Tech: 'Software Development',
  Technology: 'Software Development',
  Developers: 'Software Development',
  Development: 'Software Development',
  AI: 'AI & Data',
  Data: 'AI & Data',
  Business: 'Business & Strategy',
  Consultants: 'Business & Strategy',
  Consulting: 'Business & Strategy',
  Marketers: 'Marketing & Growth',
  Marketing: 'Marketing & Growth',
  Creative: 'Design & Branding',
  Designers: 'Design & Branding',
  Design: 'Design & Branding',
  Coaches: 'Coaching & Leadership',
  Coaching: 'Coaching & Leadership',
  Lawyers: 'Legal & Compliance',
  Law: 'Legal & Compliance',
  Legal: 'Legal & Compliance',
  Finance: 'Finance & Investing',
  Health: 'Health & Medicine',
  Wellness: 'Mental Health & Wellbeing',
  Fitness: 'Fitness & Nutrition',
  Education: 'Education & Academia',
};

/** Maps a stored category onto the current taxonomy. Null-safe. */
export function normalizeCategory(raw) {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (EXPERT_CATEGORIES.includes(value)) return value;
  return LEGACY_CATEGORY_ALIASES[value] || value;
}

/**
 * URL slug for a category — "AI & Data" -> "ai-data".
 *
 * The directory lives at /experts/{slug}, so this is what turns the taxonomy
 * into addressable pages. Deliberately the same transform as src/utils/slug.js
 * rather than an import: this file is also loaded by scripts/generateSitemap.js
 * under plain Node, and keeping it self-contained means the sitemap and the app
 * can never disagree about what a category's URL is.
 *
 * Ampersands collapse with their surrounding spaces, so "Health & Medicine"
 * gives "health-medicine" and not "health--medicine".
 */
export function categorySlug(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Reverses categorySlug against the taxonomy. Returns the canonical category
 * name, or null when the slug matches nothing.
 *
 * Null is what makes /experts/not-a-real-category fall back to the unfiltered
 * directory instead of rendering an empty page for a filter nobody can see.
 * Built fresh on each call rather than cached in a module-level Map — this runs
 * once per navigation, and a stale map is a worse bug than the work it saves.
 */
export function categoryFromSlug(slug) {
  const target = categorySlug(slug);
  if (!target) return null;
  return EXPERT_CATEGORIES.find((c) => categorySlug(c) === target) || null;
}

/**
 * A few concrete things people hire each kind of expert for. Used to build the
 * category directory's intro copy (categoryBlurb) so /experts/{slug} reads as a
 * real landing page for "book a {category} expert" rather than 34 pages that
 * differ only by a swapped noun. Kept specific and distinct per category — that
 * difference is what keeps the pages out of thin/duplicate-content territory.
 * Self-contained (no imports): this file is also loaded under plain Node by the
 * sitemap script, and by the SSR pre-render.
 */
export const CATEGORY_TOPICS = {
  'AI & Data': ['machine learning', 'generative AI and LLMs', 'data strategy', 'analytics', 'MLOps'],
  'Software Development': ['system architecture', 'code review', 'web and mobile apps', 'DevOps', 'technical interview prep'],
  'Cybersecurity': ['penetration testing', 'security audits', 'threat modeling', 'compliance', 'incident response'],
  'Product & UX': ['product strategy', 'user research', 'UX and UI design', 'roadmapping', 'finding product-market fit'],
  'Business & Strategy': ['business strategy', 'go-to-market', 'operations', 'fundraising', 'scaling a startup'],
  'Marketing & Growth': ['growth marketing', 'SEO', 'paid acquisition', 'brand positioning', 'content strategy'],
  'Sales': ['sales strategy', 'pipeline building', 'cold outreach', 'closing deals', 'B2B sales'],
  'Finance & Investing': ['investing', 'financial planning', 'valuation', 'fundraising', 'personal finance'],
  'Operations & Supply Chain': ['supply chain', 'logistics', 'process optimization', 'procurement', 'inventory management'],
  'International Trade': ['importing and exporting', 'customs and tariffs', 'trade compliance', 'global sourcing', 'cross-border logistics'],
  'Real Estate': ['property investing', 'buying and selling', 'rentals and landlording', 'commercial real estate', 'market analysis'],
  'Legal & Compliance': ['contracts', 'business formation', 'intellectual property', 'compliance', 'employment questions'],
  'HR & Recruiting': ['hiring and recruiting', 'talent strategy', 'compensation', 'culture and retention', 'HR policy'],
  'Career Development': ['career coaching', 'resume and LinkedIn reviews', 'interview prep', 'salary negotiation', 'changing careers'],
  'Coaching & Leadership': ['executive coaching', 'leadership development', 'team management', 'communication', 'decision-making'],
  'Personal Development': ['productivity', 'habits and goal-setting', 'confidence', 'time management', 'life planning'],
  'Mental Health & Wellbeing': ['stress and burnout', 'anxiety', 'mindfulness', 'work-life balance', 'emotional resilience'],
  'Spirituality & Faith': ['meditation', 'mindfulness', 'faith and purpose', 'spiritual guidance', 'inner growth'],
  'Health & Medicine': ['general health guidance', 'wellness', 'nutrition', 'preventive care', 'understanding treatment options'],
  'Fitness & Nutrition': ['personal training', 'nutrition and meal planning', 'weight loss', 'strength training', 'habit change'],
  'Design & Branding': ['brand identity', 'logo and visual design', 'UX/UI design', 'design systems', 'portfolio reviews'],
  'Writing & Publishing': ['writing and editing', 'publishing', 'copywriting', 'book proposals', 'self-publishing'],
  'Content & Social Media': ['content strategy', 'growing an audience', 'short-form video', 'creator monetization', 'social media marketing'],
  'Music & Audio': ['music production', 'mixing and mastering', 'songwriting', 'audio engineering', 'releasing music'],
  'Film & Photography': ['filmmaking', 'photography', 'video editing', 'lighting and composition', 'building a portfolio'],
  'Fashion & Beauty': ['personal styling', 'fashion design', 'beauty and makeup', 'building a brand', 'wardrobe planning'],
  'Education & Academia': ['tutoring', 'academic research', 'admissions and applications', 'study strategy', 'thesis and dissertation help'],
  'Engineering': ['mechanical, civil and electrical engineering', 'design reviews', 'technical problem-solving', 'CAD', 'project planning'],
  'Science & Environment': ['research methods', 'sustainability', 'climate and environment', 'lab and field work', 'science communication'],
  'Languages': ['language learning', 'conversation practice', 'translation', 'fluency and accent', 'exam preparation'],
  'Food & Hospitality': ['cooking and recipes', 'restaurant operations', 'menu development', 'hospitality management', 'starting a food business'],
  'Travel & Lifestyle': ['trip planning', 'travel on points', 'relocating abroad', 'remote work and nomad life', 'lifestyle design'],
  'Sports & Performance': ['athletic training', 'performance coaching', 'sports strategy', 'recovery', 'the mental game'],
  'Gaming & Esports': ['competitive gaming', 'streaming and content', 'esports coaching', 'game development', 'building a following'],
};

/**
 * Intro paragraph for a category directory page. A real sentence built from the
 * category's own topics, so each /experts/{slug} page has distinct, on-topic
 * copy for "book a {category} expert". Returns '' for an unknown category, so
 * callers fall back to the generic directory blurb. Null-safe.
 */
export function categoryBlurb(name) {
  const cat = normalizeCategory(name);
  const topics = cat ? CATEGORY_TOPICS[cat] : null;
  if (!cat || !topics || !topics.length) return '';
  const list = topics.slice(0, 4);
  const tail = list.length > 1
    ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
    : list[0];
  return `Book a 1:1 video session with a verified ${cat} expert for help with ${tail}. `
    + 'Compare real profiles, sessions and pricing, then book in minutes — no agencies, no retainers.';
}

/**
 * Keywords per category. Deliberately specific: single generic words like
 * "ai", "it" or "app" used to be matched as substrings, which is why almost
 * every expert on the platform ended up tagged Tech — "ai" is inside "explain",
 * "domain", "certified"… Matching is now whole-word (see buildMatcher), and
 * multi-word phrases score higher than single words, so "supply chain finance"
 * outranks a stray "finance".
 */
const CATEGORY_KEYWORDS = {
  'AI & Data': [
    'ai', 'artificial intelligence', 'machine learning', 'deep learning', 'llm',
    'large language model', 'generative ai', 'gen ai', 'agentic', 'agentic ai',
    'nlp', 'natural language processing', 'data science', 'data scientist',
    'data analytics', 'data analysis', 'data engineering', 'computer vision',
    'neural network', 'tensorflow', 'pytorch', 'scikit-learn', 'scikit learn',
    'rag', 'prompt engineering', 'embeddings', 'mlops', 'big data',
    'predictive modelling', 'predictive modeling', 'chatgpt', 'openai',
    'ai engineer', 'ai engineering', 'ai strategy', 'ai transformation',
  ],
  'Software Development': [
    'software', 'software engineer', 'software development', 'developer',
    'programming', 'programmer', 'coding', 'javascript', 'typescript', 'python',
    'react', 'node.js', 'nodejs', 'backend', 'frontend', 'full stack',
    'full-stack', 'fullstack', 'devops', 'rest api', 'apis', 'microservices',
    'database', 'sql', 'mobile app', 'app development', 'web development',
    'web developer', 'website development', 'saas', 'cloud computing', 'aws',
    'azure', 'docker', 'kubernetes', 'fastapi', 'django', 'laravel', 'php',
    'wordpress', 'shopify', 'automation', 'scripting', 'code review',
  ],
  'Cybersecurity': [
    'cybersecurity', 'cyber security', 'information security', 'infosec',
    'penetration testing', 'pen testing', 'ethical hacking', 'threat modelling',
    'threat modeling', 'incident response', 'iso 27001', 'soc 2',
    'vulnerability assessment', 'network security', 'security audit',
  ],
  'Product & UX': [
    'product management', 'product manager', 'product owner', 'product strategy',
    'product discovery', 'ux', 'ux research', 'user experience',
    'user research', 'usability', 'wireframing', 'prototyping', 'roadmapping',
    'agile', 'scrum', 'sprint planning', 'mvp',
  ],
  'Business & Strategy': [
    'business strategy', 'business consulting', 'management consulting',
    'startup', 'startups', 'entrepreneur', 'entrepreneurship', 'founder',
    'co-founder', 'ceo', 'coo', 'business development', 'business model',
    'fundraising', 'pitch deck', 'venture', 'scale-up', 'scale up',
    'go to market', 'go-to-market', 'b2b', 'corporate governance',
    'executive advisory', 'strategic planning', 'market entry',
    'organizational governance', 'business management',
  ],
  'Marketing & Growth': [
    'marketing', 'digital marketing', 'marketing strategy', 'seo',
    'search engine optimization', 'search engine marketing', 'sem', 'ppc',
    'google ads', 'meta ads', 'facebook ads', 'linkedin ads', 'amazon ads',
    'amazon ppc', 'amazon kdp', 'acos', 'email marketing', 'growth marketing',
    'growth hacking', 'demand generation', 'lead generation', 'advertising',
    'ad campaign', 'campaign strategy', 'conversion rate', 'funnel',
    'affiliate marketing', 'content marketing', 'social media marketing',
    'ecommerce', 'e-commerce', 'book launch', 'book promotion', 'book marketing',
    'author platform', 'brand positioning', 'positioning',
  ],
  'Sales': [
    'sales', 'selling', 'sales training', 'sales performance', 'cold calling',
    'prospecting', 'closing deals', 'account executive', 'crm', 'pipeline',
    'objection handling', 'persuasion', 'negotiation skills', 'b2b sales',
    'retail sales', 'sales enablement',
  ],
  'Finance & Investing': [
    'finance', 'financial', 'financial advisory', 'investment', 'investing',
    'trade finance', 'supply chain finance', 'accounting', 'tax', 'taxation',
    'bookkeeping', 'auditing', 'wealth management', 'portfolio', 'stocks',
    'equities', 'trading', 'crypto', 'cryptocurrency', 'banking',
    'private equity', 'venture capital', 'fintech', 'valuation', 'cfo',
    'insurance', 'factoring', 'receivables', 'budgeting', 'retirement planning',
    'capital markets', 'economics', 'macro-economic', 'macroeconomic',
  ],
  'Operations & Supply Chain': [
    'supply chain', 'supply chain management', 'logistics', 'procurement',
    'inventory management', 'warehouse', 'sourcing', 'vendor management',
    'vendor qualification', 'tendering', 'tender', 'operations management',
    'operational resilience', 'manufacturing', 'lean', 'six sigma', 'sap',
    'erp', 'project management', 'process improvement', 'fleet management',
    'materials management',
  ],
  'International Trade': [
    'international trade', 'customs', 'customs regulations', 'tariff',
    'import', 'export', 'wto', 'trade policy', 'trade compliance',
    'cross-border trade', 'incoterms', 'trade facilitation', 'free trade',
    'trade agreement', 'international relations',
  ],
  'Real Estate': [
    'real estate', 'property investment', 'property management', 'realtor',
    'mortgage', 'landlord', 'letting', 'rental property', 'conveyancing',
    'construction management', 'property development',
  ],
  'Legal & Compliance': [
    'law', 'legal', 'lawyer', 'attorney', 'litigation', 'contract law',
    'intellectual property', 'patent', 'trademark', 'copyright', 'compliance',
    'regulatory', 'arbitration', 'immigration law', 'criminal law',
    'corporate law', 'solicitor', 'barrister', 'paralegal', 'gdpr',
    'legal advisory', 'dispute resolution',
  ],
  'HR & Recruiting': [
    'human resources', 'hr', 'recruiting', 'recruitment', 'talent acquisition',
    'hiring', 'employer branding', 'compensation', 'people operations',
    'team management', 'performance management', 'workplace culture',
    'diversity and inclusion', 'employee engagement', 'hr policy',
  ],
  'Career Development': [
    'career coaching', 'career development', 'career change', 'career guidance',
    'resume', 'cv writing', 'interview preparation', 'interview coaching',
    'job search', 'linkedin profile', 'personal branding', 'promotion strategy',
    'internship', 'graduate careers',
  ],
  'Coaching & Leadership': [
    'coach', 'coaching', 'life coach', 'executive coach', 'executive coaching',
    'business coaching', 'leadership', 'leadership development', 'mentor',
    'mentoring', 'mentorship', 'team building', 'public speaking',
    'corporate training', 'motivational speaker', 'keynote', 'nlp coach',
    'hypnotist', 'high performance', 'accountability', 'facilitation',
    'relationship coach',
  ],
  'Personal Development': [
    'personal development', 'self improvement', 'self-improvement',
    'personal growth', 'habits', 'habit', 'productivity', 'procrastination',
    'burnout', 'discipline', 'goal setting', 'self-image', 'self image',
    'confidence', 'motivation', 'mindset', 'time management', 'journaling',
    'behavioral psychology', 'behavioural psychology', 'deliberate practice',
    'affirmations', 'visualization', 'visualisation', 'energy management',
    'decision-making', 'decision making', 'self-belief', 'self belief',
  ],
  'Mental Health & Wellbeing': [
    'therapy', 'therapist', 'counselling', 'counseling', 'psychotherapy',
    'clinical psychology', 'psychiatrist', 'anxiety', 'depression',
    'stress management', 'mindfulness', 'meditation', 'emotional intelligence',
    'emotional eating', 'trauma', 'wellbeing', 'well-being', 'burnout recovery',
    'grief', 'addiction recovery',
  ],
  'Spirituality & Faith': [
    'spirituality', 'spiritual coaching', 'islamic', 'quran', 'tajweed',
    'faith-based', 'religious studies', 'theology', 'church', 'sufi',
    'mysticism', 'prayer', 'pastoral care',
  ],
  'Health & Medicine': [
    'doctor', 'physician', 'medical', 'medicine', 'clinical', 'patient care',
    'physiotherapy', 'physiotherapist', 'rehabilitation', 'pathologist',
    'pathology', 'surgeon', 'nurse', 'nursing', 'dentist', 'dental',
    'pharmacist', 'pharmacy', 'diagnosis', 'healthcare', 'anatomy',
    'injury prevention', 'musculoskeletal', 'posture', 'public health',
    'radiology', 'paediatrics', 'pediatrics', 'cardiology',
  ],
  'Fitness & Nutrition': [
    'fitness', 'personal training', 'personal trainer', 'gym', 'workout',
    'strength training', 'bodybuilding', 'weight loss', 'weight gain',
    'muscle building', 'nutrition', 'diet', 'diet planning', 'dietitian',
    'meal plan', 'macros', 'yoga', 'pilates', 'calisthenics', 'crossfit',
    'body transformation',
  ],
  'Design & Branding': [
    'graphic design', 'graphic designer', 'logo design', 'logo designer',
    'brand identity', 'branding', 'brand designer', 'visual identity',
    'illustration', 'packaging design', 'typography', 'adobe', 'figma',
    'canva', 'ui design', 'web design', 'social media design',
    'art direction', 'designer', 'design systems', 'interior design',
  ],
  'Writing & Publishing': [
    'author', 'writing', 'writer', 'ghostwriting', 'ghost writing',
    'ghostwriter', 'ghostwritten', 'copywriting', 'copywriter', 'editing',
    'editor', 'proofreading', 'publishing', 'publisher', 'self-publishing',
    'manuscript', 'nonfiction', 'non-fiction', 'fiction', 'storytelling',
    'screenwriting', 'technical writing', 'bestseller', 'bestselling',
    'book', 'books',
  ],
  'Content & Social Media': [
    'content creation', 'content creator', 'influencer', 'social media',
    'instagram', 'tiktok', 'youtube', 'youtuber', 'blogging', 'blogger',
    'newsletter', 'community building', 'podcasting', 'creator economy',
    'audience growth', 'ugc',
  ],
  'Music & Audio': [
    'music', 'musician', 'music production', 'music producer', 'songwriting',
    'songwriter', 'lyricist', 'beat maker', 'mixing', 'mastering',
    'sound design', 'sound designer', 'audio engineering', 'singer',
    'composer', 'guitar', 'piano', 'vocals', 'field recordist', 'dj',
  ],
  'Film & Photography': [
    'filmmaking', 'filmmaker', 'cinematography', 'videography', 'video editing',
    'video production', 'photography', 'photographer', 'lightroom',
    'premiere pro', 'after effects', 'colour grading', 'color grading',
    'documentary', 'motion graphics', 'animation',
  ],
  'Fashion & Beauty': [
    'fashion', 'fashion design', 'styling', 'stylist', 'beauty', 'makeup',
    'skincare', 'modelling', 'modeling', 'textile', 'tailoring', 'grooming',
  ],
  'Education & Academia': [
    'professor', 'lecturer', 'teaching', 'teacher', 'tutor', 'tutoring',
    'academic', 'academia', 'research paper', 'phd', 'thesis', 'dissertation',
    'curriculum', 'university', 'exam preparation', 'scholarship',
    'peer review', 'capacity building', 'training programme',
  ],
  'Engineering': [
    'civil engineering', 'mechanical engineering', 'electrical engineering',
    'structural engineering', 'highway design', 'highway engineer',
    'transportation engineering', 'traffic engineering', 'traffic signal',
    'road safety', 'urban mobility', 'urban planning', 'autocad', 'sap2000',
    'construction', 'architecture', 'surveying', 'hvac', 'industrial engineering',
    'intelligent transport', 'geotechnical',
  ],
  'Science & Environment': [
    'hydrology', 'hydrological', 'environmental', 'climate change',
    'sustainability', 'geology', 'biology', 'chemistry', 'physics',
    'geographic information systems', 'gis', 'remote sensing',
    'water resources', 'renewable energy', 'energy transition', 'agriculture',
    'agronomy', 'esg', 'conservation', 'meteorology', 'metrological',
  ],
  'Languages': [
    'language learning', 'english teacher', 'ielts', 'toefl', 'spanish',
    'french', 'german', 'arabic', 'mandarin', 'translation', 'translator',
    'interpreter', 'accent coaching', 'linguistics',
  ],
  'Food & Hospitality': [
    'chef', 'cooking', 'culinary', 'restaurant', 'hospitality', 'baking',
    'barista', 'catering', 'hotel management', 'food business', 'sommelier',
    'menu design',
  ],
  'Travel & Lifestyle': [
    'travel', 'tourism', 'digital nomad', 'relocation', 'expat',
    'travel planning', 'lifestyle design', 'minimalism',
  ],
  'Sports & Performance': [
    'sports', 'athlete', 'football', 'soccer', 'cricket', 'tennis',
    'basketball', 'golf', 'martial arts', 'swimming', 'running', 'cycling',
    'sports performance', 'sports coaching', 'sports psychology',
  ],
  'Gaming & Esports': [
    'gaming', 'game development', 'game design', 'unity', 'unreal engine',
    'esports', 'streamer', 'twitch', 'level design',
  ],
};

// Whole-word matchers, compiled once. Phrases tolerate any run of whitespace or
// punctuation between words ("Ghost Writing", "ghost-writing", "ghostwriting"
// are three different strings in real profiles).
const MATCHERS = Object.entries(CATEGORY_KEYWORDS).map(([category, keywords]) => ({
  category,
  keywords: keywords.map((kw) => ({
    // Longer phrases are stronger signals than a single common word.
    weight: Math.min(kw.split(/\s+/).length, 3),
    regex: new RegExp(
      `(?<![a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]*')}(?![a-z0-9])`,
      'gi'
    ),
  })),
}));

// Where a phrase appears matters more than how often. Tags and headline are
// what an expert chose to say about themselves in a few words; a bio wanders.
const FIELD_WEIGHTS = { headline: 5, tags: 4, offers: 2, bio: 1 };
const MAX_HITS_PER_KEYWORD = 3;

function countMatches(text, regex) {
  if (!text) return 0;
  regex.lastIndex = 0;
  const matches = text.match(regex);
  return matches ? Math.min(matches.length, MAX_HITS_PER_KEYWORD) : 0;
}

/**
 * Picks the best-fitting category for an expert from whatever they've written.
 *
 * @param {object} profile
 * @param {string}          profile.headline
 * @param {string|string[]} profile.tags
 * @param {string}          profile.bio      HTML is fine — tags are stripped.
 * @param {string[]}        profile.offers   Session/product/book titles.
 * @returns {string|null} A category from EXPERT_CATEGORIES, or null when the
 *   profile is too empty to say anything — better an unset category than a
 *   confidently wrong one.
 */
export function detectCategory({ headline = '', tags = '', bio = '', offers = [] } = {}) {
  const fields = {
    headline: String(headline || ''),
    tags: Array.isArray(tags) ? tags.join(' , ') : String(tags || ''),
    bio: String(bio || '').replace(/<[^>]*>/g, ' '),
    offers: (offers || []).filter(Boolean).join(' , '),
  };
  if (!Object.values(fields).some((v) => v.trim())) return null;

  let best = null;
  let bestScore = 0;
  for (const { category, keywords } of MATCHERS) {
    let score = 0;
    for (const { regex, weight } of keywords) {
      for (const [field, fieldWeight] of Object.entries(FIELD_WEIGHTS)) {
        const hits = countMatches(fields[field], regex);
        if (hits) score += hits * weight * fieldWeight;
      }
    }
    // Ties keep the earlier category, i.e. EXPERT_CATEGORIES order decides.
    if (score > bestScore) {
      bestScore = score;
      best = category;
    }
  }
  return bestScore > 0 ? best : null;
}

/** Every offer title on a user doc, for detectCategory's `offers` field. */
export function offerTitlesFromProfile(profile = {}) {
  return [
    ...(profile.sessionsList || []),
    ...(profile.subscriptionsList || []),
    ...(profile.productsList || []),
    ...(profile.customOfferingsList || []),
    ...(profile.booksList || []),
  ].map((o) => o?.title).filter(Boolean);
}

/**
 * Offering categories — the KIND of a custom offering (what it is), distinct
 * from EXPERT_CATEGORIES above (the field the expert works in). The expert picks
 * one of these — or types their own — in the Custom Offerings editor, and the
 * public profile groups the cards under a pill tab-bar driven by them. Stored on
 * the offering's existing `type` field.
 *
 * This is a STARTER list, not a closed one: the editor allows a custom value, so
 * an expert is never boxed in. The public profile orders known categories by
 * this list first, then any custom ones, then uncategorised ("Other") last.
 */
export const OFFERING_CATEGORIES = [
  'Coaching & Consultation',
  'Publishing',
  'Authorship',
];

/** The bucket an offering falls under — its `type`, or 'Other' when unset. */
export function offeringCategoryOf(offering) {
  const t = String(offering?.type || '').trim();
  return t || 'Other';
}

/**
 * The ordered, de-duplicated list of categories present among a set of
 * offerings.
 *
 * `preferredOrder` is the expert's own arrangement (saved from the Custom
 * Offerings dashboard as `offeringCategoryOrder`): any category still present is
 * placed first, in that order. Everything the expert hasn't explicitly ordered
 * falls back to the default — preset categories in OFFERING_CATEGORIES order,
 * then custom ones alphabetically, then 'Other' last.
 */
export function orderedOfferingCategories(offerings = [], preferredOrder = []) {
  const present = new Set(offerings.map(offeringCategoryOf));
  const ordered = [];
  for (const c of (Array.isArray(preferredOrder) ? preferredOrder : [])) {
    if (present.has(c) && !ordered.includes(c)) ordered.push(c);
  }
  const remaining = [...present].filter((c) => !ordered.includes(c));
  const presets = OFFERING_CATEGORIES.filter((c) => remaining.includes(c));
  const custom = remaining
    .filter((c) => c !== 'Other' && !OFFERING_CATEGORIES.includes(c))
    .sort((a, b) => a.localeCompare(b));
  const other = remaining.includes('Other') ? ['Other'] : [];
  return [...ordered, ...presets, ...custom, ...other];
}

/**
 * The full set of section tabs shown on a public profile — 1:1 Sessions, each
 * custom-offering category, Digital Products, Books, Highlights — arranged by
 * the expert's saved order. This is what both the public profile tab-bar and
 * the dashboard "tab order" control render, so the two can never drift.
 *
 * A tab only appears when its section has at least one *listed* item (pass the
 * already-filtered arrays). Every tab — the fixed sections included, not just
 * the categories — can be reordered: `preferredOrder` is an array of order
 * TOKENS, where a category is its own name and a fixed section is its sentinel
 * key (`__sessions`, `__products`, `__books`, `__highlights`). It's the same
 * `offeringCategoryOrder` field as before, just widened to also carry the
 * section sentinels; a legacy array of only category names still works, and any
 * tab the saved order doesn't mention falls back to its default slot (Sessions,
 * categories, Products, Books, Highlights).
 *
 * Returns tab descriptors `{ key, label, kind, cat?, token }`:
 *   - `key`   — unique React key / active-tab id (categories are `cat:<name>`)
 *   - `token` — what to persist in the order array for this tab
 */
export function orderedProfileTabs(sections = {}, preferredOrder = []) {
  const {
    sessions = [], customOfferings = [], products = [], books = [], highlights = [],
  } = sections;
  const order = Array.isArray(preferredOrder) ? preferredOrder : [];

  const sectionTabs = {
    __sessions: sessions.length ? { key: '__sessions', label: '1:1 Sessions', kind: 'sessions', token: '__sessions' } : null,
    __products: products.length ? { key: '__products', label: 'Digital Products', kind: 'products', token: '__products' } : null,
    __books: books.length ? { key: '__books', label: 'Books', kind: 'books', token: '__books' } : null,
    __highlights: highlights.length ? { key: '__highlights', label: 'Highlights', kind: 'highlights', token: '__highlights' } : null,
  };
  const catTab = (c) => ({ key: `cat:${c}`, label: c, kind: 'category', cat: c, token: c });
  const hasSectionTokens = order.some((t) => typeof t === 'string' && t.startsWith('__'));

  // Legacy / default layout: the fixed sections keep their pinned slots
  // (Sessions first, then Products, Books, Highlights last) and only the
  // categories are arranged by the saved order. This is exactly how every
  // profile already looks; it holds until the expert rearranges tabs with the
  // new control, whose first save writes the section sentinels below.
  if (!hasSectionTokens) {
    return [
      sectionTabs.__sessions,
      ...orderedOfferingCategories(customOfferings, order).map(catTab),
      sectionTabs.__products,
      sectionTabs.__books,
      sectionTabs.__highlights,
    ].filter(Boolean);
  }

  // Unified order: every tab — fixed sections included — is placed by the saved
  // token order; any present tab the order doesn't name falls in afterwards, in
  // the default left-to-right order.
  const catList = orderedOfferingCategories(customOfferings);
  const pool = new Map();
  if (sectionTabs.__sessions) pool.set('__sessions', sectionTabs.__sessions);
  for (const c of catList) pool.set(c, catTab(c));
  if (sectionTabs.__products) pool.set('__products', sectionTabs.__products);
  if (sectionTabs.__books) pool.set('__books', sectionTabs.__books);
  if (sectionTabs.__highlights) pool.set('__highlights', sectionTabs.__highlights);

  const defaultTokens = [
    ...(sectionTabs.__sessions ? ['__sessions'] : []),
    ...catList,
    ...(sectionTabs.__products ? ['__products'] : []),
    ...(sectionTabs.__books ? ['__books'] : []),
    ...(sectionTabs.__highlights ? ['__highlights'] : []),
  ];

  const result = [];
  const used = new Set();
  for (const tok of order) {
    if (pool.has(tok) && !used.has(tok)) { result.push(pool.get(tok)); used.add(tok); }
  }
  for (const tok of defaultTokens) {
    if (!used.has(tok)) { result.push(pool.get(tok)); used.add(tok); }
  }
  return result;
}
