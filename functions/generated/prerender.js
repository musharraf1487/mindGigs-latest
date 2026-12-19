"use strict";
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
const EXPERT_CATEGORIES = [
  // Technology
  "AI & Data",
  "Software Development",
  "Cybersecurity",
  "Product & UX",
  // Business
  "Business & Strategy",
  "Marketing & Growth",
  "Sales",
  "Finance & Investing",
  "Operations & Supply Chain",
  "International Trade",
  "Real Estate",
  "Legal & Compliance",
  "HR & Recruiting",
  "Career Development",
  // People & growth
  "Coaching & Leadership",
  "Personal Development",
  "Mental Health & Wellbeing",
  "Spirituality & Faith",
  // Health
  "Health & Medicine",
  "Fitness & Nutrition",
  // Creative
  "Design & Branding",
  "Writing & Publishing",
  "Content & Social Media",
  "Music & Audio",
  "Film & Photography",
  "Fashion & Beauty",
  // Knowledge & craft
  "Education & Academia",
  "Engineering",
  "Science & Environment",
  "Languages",
  "Food & Hospitality",
  "Travel & Lifestyle",
  "Sports & Performance",
  "Gaming & Esports"
];
const LEGACY_CATEGORY_ALIASES = {
  Tech: "Software Development",
  Technology: "Software Development",
  Developers: "Software Development",
  Development: "Software Development",
  AI: "AI & Data",
  Data: "AI & Data",
  Business: "Business & Strategy",
  Consultants: "Business & Strategy",
  Consulting: "Business & Strategy",
  Marketers: "Marketing & Growth",
  Marketing: "Marketing & Growth",
  Creative: "Design & Branding",
  Designers: "Design & Branding",
  Design: "Design & Branding",
  Coaches: "Coaching & Leadership",
  Coaching: "Coaching & Leadership",
  Lawyers: "Legal & Compliance",
  Law: "Legal & Compliance",
  Legal: "Legal & Compliance",
  Finance: "Finance & Investing",
  Health: "Health & Medicine",
  Wellness: "Mental Health & Wellbeing",
  Fitness: "Fitness & Nutrition",
  Education: "Education & Academia"
};
function normalizeCategory(raw) {
  if (!raw)
    return null;
  const value = String(raw).trim();
  if (!value)
    return null;
  if (EXPERT_CATEGORIES.includes(value))
    return value;
  return LEGACY_CATEGORY_ALIASES[value] || value;
}
function categorySlug(name) {
  return String(name || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function categoryFromSlug(slug) {
  const target = categorySlug(slug);
  if (!target)
    return null;
  return EXPERT_CATEGORIES.find((c) => categorySlug(c) === target) || null;
}
const CATEGORY_TOPICS = {
  "AI & Data": ["machine learning", "generative AI and LLMs", "data strategy", "analytics", "MLOps"],
  "Software Development": ["system architecture", "code review", "web and mobile apps", "DevOps", "technical interview prep"],
  "Cybersecurity": ["penetration testing", "security audits", "threat modeling", "compliance", "incident response"],
  "Product & UX": ["product strategy", "user research", "UX and UI design", "roadmapping", "finding product-market fit"],
  "Business & Strategy": ["business strategy", "go-to-market", "operations", "fundraising", "scaling a startup"],
  "Marketing & Growth": ["growth marketing", "SEO", "paid acquisition", "brand positioning", "content strategy"],
  "Sales": ["sales strategy", "pipeline building", "cold outreach", "closing deals", "B2B sales"],
  "Finance & Investing": ["investing", "financial planning", "valuation", "fundraising", "personal finance"],
  "Operations & Supply Chain": ["supply chain", "logistics", "process optimization", "procurement", "inventory management"],
  "International Trade": ["importing and exporting", "customs and tariffs", "trade compliance", "global sourcing", "cross-border logistics"],
  "Real Estate": ["property investing", "buying and selling", "rentals and landlording", "commercial real estate", "market analysis"],
  "Legal & Compliance": ["contracts", "business formation", "intellectual property", "compliance", "employment questions"],
  "HR & Recruiting": ["hiring and recruiting", "talent strategy", "compensation", "culture and retention", "HR policy"],
  "Career Development": ["career coaching", "resume and LinkedIn reviews", "interview prep", "salary negotiation", "changing careers"],
  "Coaching & Leadership": ["executive coaching", "leadership development", "team management", "communication", "decision-making"],
  "Personal Development": ["productivity", "habits and goal-setting", "confidence", "time management", "life planning"],
  "Mental Health & Wellbeing": ["stress and burnout", "anxiety", "mindfulness", "work-life balance", "emotional resilience"],
  "Spirituality & Faith": ["meditation", "mindfulness", "faith and purpose", "spiritual guidance", "inner growth"],
  "Health & Medicine": ["general health guidance", "wellness", "nutrition", "preventive care", "understanding treatment options"],
  "Fitness & Nutrition": ["personal training", "nutrition and meal planning", "weight loss", "strength training", "habit change"],
  "Design & Branding": ["brand identity", "logo and visual design", "UX/UI design", "design systems", "portfolio reviews"],
  "Writing & Publishing": ["writing and editing", "publishing", "copywriting", "book proposals", "self-publishing"],
  "Content & Social Media": ["content strategy", "growing an audience", "short-form video", "creator monetization", "social media marketing"],
  "Music & Audio": ["music production", "mixing and mastering", "songwriting", "audio engineering", "releasing music"],
  "Film & Photography": ["filmmaking", "photography", "video editing", "lighting and composition", "building a portfolio"],
  "Fashion & Beauty": ["personal styling", "fashion design", "beauty and makeup", "building a brand", "wardrobe planning"],
  "Education & Academia": ["tutoring", "academic research", "admissions and applications", "study strategy", "thesis and dissertation help"],
  "Engineering": ["mechanical, civil and electrical engineering", "design reviews", "technical problem-solving", "CAD", "project planning"],
  "Science & Environment": ["research methods", "sustainability", "climate and environment", "lab and field work", "science communication"],
  "Languages": ["language learning", "conversation practice", "translation", "fluency and accent", "exam preparation"],
  "Food & Hospitality": ["cooking and recipes", "restaurant operations", "menu development", "hospitality management", "starting a food business"],
  "Travel & Lifestyle": ["trip planning", "travel on points", "relocating abroad", "remote work and nomad life", "lifestyle design"],
  "Sports & Performance": ["athletic training", "performance coaching", "sports strategy", "recovery", "the mental game"],
  "Gaming & Esports": ["competitive gaming", "streaming and content", "esports coaching", "game development", "building a following"]
};
function categoryBlurb(name) {
  const cat = normalizeCategory(name);
  const topics = cat ? CATEGORY_TOPICS[cat] : null;
  if (!cat || !topics || !topics.length)
    return "";
  const list = topics.slice(0, 4);
  const tail = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  return `Book a 1:1 video session with a verified ${cat} expert for help with ${tail}. Compare real profiles, sessions and pricing, then book in minutes — no agencies, no retainers.`;
}
const CATEGORY_KEYWORDS = {
  "AI & Data": [
    "ai",
    "artificial intelligence",
    "machine learning",
    "deep learning",
    "llm",
    "large language model",
    "generative ai",
    "gen ai",
    "agentic",
    "agentic ai",
    "nlp",
    "natural language processing",
    "data science",
    "data scientist",
    "data analytics",
    "data analysis",
    "data engineering",
    "computer vision",
    "neural network",
    "tensorflow",
    "pytorch",
    "scikit-learn",
    "scikit learn",
    "rag",
    "prompt engineering",
    "embeddings",
    "mlops",
    "big data",
    "predictive modelling",
    "predictive modeling",
    "chatgpt",
    "openai",
    "ai engineer",
    "ai engineering",
    "ai strategy",
    "ai transformation"
  ],
  "Software Development": [
    "software",
    "software engineer",
    "software development",
    "developer",
    "programming",
    "programmer",
    "coding",
    "javascript",
    "typescript",
    "python",
    "react",
    "node.js",
    "nodejs",
    "backend",
    "frontend",
    "full stack",
    "full-stack",
    "fullstack",
    "devops",
    "rest api",
    "apis",
    "microservices",
    "database",
    "sql",
    "mobile app",
    "app development",
    "web development",
    "web developer",
    "website development",
    "saas",
    "cloud computing",
    "aws",
    "azure",
    "docker",
    "kubernetes",
    "fastapi",
    "django",
    "laravel",
    "php",
    "wordpress",
    "shopify",
    "automation",
    "scripting",
    "code review"
  ],
  "Cybersecurity": [
    "cybersecurity",
    "cyber security",
    "information security",
    "infosec",
    "penetration testing",
    "pen testing",
    "ethical hacking",
    "threat modelling",
    "threat modeling",
    "incident response",
    "iso 27001",
    "soc 2",
    "vulnerability assessment",
    "network security",
    "security audit"
  ],
  "Product & UX": [
    "product management",
    "product manager",
    "product owner",
    "product strategy",
    "product discovery",
    "ux",
    "ux research",
    "user experience",
    "user research",
    "usability",
    "wireframing",
    "prototyping",
    "roadmapping",
    "agile",
    "scrum",
    "sprint planning",
    "mvp"
  ],
  "Business & Strategy": [
    "business strategy",
    "business consulting",
    "management consulting",
    "startup",
    "startups",
    "entrepreneur",
    "entrepreneurship",
    "founder",
    "co-founder",
    "ceo",
    "coo",
    "business development",
    "business model",
    "fundraising",
    "pitch deck",
    "venture",
    "scale-up",
    "scale up",
    "go to market",
    "go-to-market",
    "b2b",
    "corporate governance",
    "executive advisory",
    "strategic planning",
    "market entry",
    "organizational governance",
    "business management"
  ],
  "Marketing & Growth": [
    "marketing",
    "digital marketing",
    "marketing strategy",
    "seo",
    "search engine optimization",
    "search engine marketing",
    "sem",
    "ppc",
    "google ads",
    "meta ads",
    "facebook ads",
    "linkedin ads",
    "amazon ads",
    "amazon ppc",
    "amazon kdp",
    "acos",
    "email marketing",
    "growth marketing",
    "growth hacking",
    "demand generation",
    "lead generation",
    "advertising",
    "ad campaign",
    "campaign strategy",
    "conversion rate",
    "funnel",
    "affiliate marketing",
    "content marketing",
    "social media marketing",
    "ecommerce",
    "e-commerce",
    "book launch",
    "book promotion",
    "book marketing",
    "author platform",
    "brand positioning",
    "positioning"
  ],
  "Sales": [
    "sales",
    "selling",
    "sales training",
    "sales performance",
    "cold calling",
    "prospecting",
    "closing deals",
    "account executive",
    "crm",
    "pipeline",
    "objection handling",
    "persuasion",
    "negotiation skills",
    "b2b sales",
    "retail sales",
    "sales enablement"
  ],
  "Finance & Investing": [
    "finance",
    "financial",
    "financial advisory",
    "investment",
    "investing",
    "trade finance",
    "supply chain finance",
    "accounting",
    "tax",
    "taxation",
    "bookkeeping",
    "auditing",
    "wealth management",
    "portfolio",
    "stocks",
    "equities",
    "trading",
    "crypto",
    "cryptocurrency",
    "banking",
    "private equity",
    "venture capital",
    "fintech",
    "valuation",
    "cfo",
    "insurance",
    "factoring",
    "receivables",
    "budgeting",
    "retirement planning",
    "capital markets",
    "economics",
    "macro-economic",
    "macroeconomic"
  ],
  "Operations & Supply Chain": [
    "supply chain",
    "supply chain management",
    "logistics",
    "procurement",
    "inventory management",
    "warehouse",
    "sourcing",
    "vendor management",
    "vendor qualification",
    "tendering",
    "tender",
    "operations management",
    "operational resilience",
    "manufacturing",
    "lean",
    "six sigma",
    "sap",
    "erp",
    "project management",
    "process improvement",
    "fleet management",
    "materials management"
  ],
  "International Trade": [
    "international trade",
    "customs",
    "customs regulations",
    "tariff",
    "import",
    "export",
    "wto",
    "trade policy",
    "trade compliance",
    "cross-border trade",
    "incoterms",
    "trade facilitation",
    "free trade",
    "trade agreement",
    "international relations"
  ],
  "Real Estate": [
    "real estate",
    "property investment",
    "property management",
    "realtor",
    "mortgage",
    "landlord",
    "letting",
    "rental property",
    "conveyancing",
    "construction management",
    "property development"
  ],
  "Legal & Compliance": [
    "law",
    "legal",
    "lawyer",
    "attorney",
    "litigation",
    "contract law",
    "intellectual property",
    "patent",
    "trademark",
    "copyright",
    "compliance",
    "regulatory",
    "arbitration",
    "immigration law",
    "criminal law",
    "corporate law",
    "solicitor",
    "barrister",
    "paralegal",
    "gdpr",
    "legal advisory",
    "dispute resolution"
  ],
  "HR & Recruiting": [
    "human resources",
    "hr",
    "recruiting",
    "recruitment",
    "talent acquisition",
    "hiring",
    "employer branding",
    "compensation",
    "people operations",
    "team management",
    "performance management",
    "workplace culture",
    "diversity and inclusion",
    "employee engagement",
    "hr policy"
  ],
  "Career Development": [
    "career coaching",
    "career development",
    "career change",
    "career guidance",
    "resume",
    "cv writing",
    "interview preparation",
    "interview coaching",
    "job search",
    "linkedin profile",
    "personal branding",
    "promotion strategy",
    "internship",
    "graduate careers"
  ],
  "Coaching & Leadership": [
    "coach",
    "coaching",
    "life coach",
    "executive coach",
    "executive coaching",
    "business coaching",
    "leadership",
    "leadership development",
    "mentor",
    "mentoring",
    "mentorship",
    "team building",
    "public speaking",
    "corporate training",
    "motivational speaker",
    "keynote",
    "nlp coach",
    "hypnotist",
    "high performance",
    "accountability",
    "facilitation",
    "relationship coach"
  ],
  "Personal Development": [
    "personal development",
    "self improvement",
    "self-improvement",
    "personal growth",
    "habits",
    "habit",
    "productivity",
    "procrastination",
    "burnout",
    "discipline",
    "goal setting",
    "self-image",
    "self image",
    "confidence",
    "motivation",
    "mindset",
    "time management",
    "journaling",
    "behavioral psychology",
    "behavioural psychology",
    "deliberate practice",
    "affirmations",
    "visualization",
    "visualisation",
    "energy management",
    "decision-making",
    "decision making",
    "self-belief",
    "self belief"
  ],
  "Mental Health & Wellbeing": [
    "therapy",
    "therapist",
    "counselling",
    "counseling",
    "psychotherapy",
    "clinical psychology",
    "psychiatrist",
    "anxiety",
    "depression",
    "stress management",
    "mindfulness",
    "meditation",
    "emotional intelligence",
    "emotional eating",
    "trauma",
    "wellbeing",
    "well-being",
    "burnout recovery",
    "grief",
    "addiction recovery"
  ],
  "Spirituality & Faith": [
    "spirituality",
    "spiritual coaching",
    "islamic",
    "quran",
    "tajweed",
    "faith-based",
    "religious studies",
    "theology",
    "church",
    "sufi",
    "mysticism",
    "prayer",
    "pastoral care"
  ],
  "Health & Medicine": [
    "doctor",
    "physician",
    "medical",
    "medicine",
    "clinical",
    "patient care",
    "physiotherapy",
    "physiotherapist",
    "rehabilitation",
    "pathologist",
    "pathology",
    "surgeon",
    "nurse",
    "nursing",
    "dentist",
    "dental",
    "pharmacist",
    "pharmacy",
    "diagnosis",
    "healthcare",
    "anatomy",
    "injury prevention",
    "musculoskeletal",
    "posture",
    "public health",
    "radiology",
    "paediatrics",
    "pediatrics",
    "cardiology"
  ],
  "Fitness & Nutrition": [
    "fitness",
    "personal training",
    "personal trainer",
    "gym",
    "workout",
    "strength training",
    "bodybuilding",
    "weight loss",
    "weight gain",
    "muscle building",
    "nutrition",
    "diet",
    "diet planning",
    "dietitian",
    "meal plan",
    "macros",
    "yoga",
    "pilates",
    "calisthenics",
    "crossfit",
    "body transformation"
  ],
  "Design & Branding": [
    "graphic design",
    "graphic designer",
    "logo design",
    "logo designer",
    "brand identity",
    "branding",
    "brand designer",
    "visual identity",
    "illustration",
    "packaging design",
    "typography",
    "adobe",
    "figma",
    "canva",
    "ui design",
    "web design",
    "social media design",
    "art direction",
    "designer",
    "design systems",
    "interior design"
  ],
  "Writing & Publishing": [
    "author",
    "writing",
    "writer",
    "ghostwriting",
    "ghost writing",
    "ghostwriter",
    "ghostwritten",
    "copywriting",
    "copywriter",
    "editing",
    "editor",
    "proofreading",
    "publishing",
    "publisher",
    "self-publishing",
    "manuscript",
    "nonfiction",
    "non-fiction",
    "fiction",
    "storytelling",
    "screenwriting",
    "technical writing",
    "bestseller",
    "bestselling",
    "book",
    "books"
  ],
  "Content & Social Media": [
    "content creation",
    "content creator",
    "influencer",
    "social media",
    "instagram",
    "tiktok",
    "youtube",
    "youtuber",
    "blogging",
    "blogger",
    "newsletter",
    "community building",
    "podcasting",
    "creator economy",
    "audience growth",
    "ugc"
  ],
  "Music & Audio": [
    "music",
    "musician",
    "music production",
    "music producer",
    "songwriting",
    "songwriter",
    "lyricist",
    "beat maker",
    "mixing",
    "mastering",
    "sound design",
    "sound designer",
    "audio engineering",
    "singer",
    "composer",
    "guitar",
    "piano",
    "vocals",
    "field recordist",
    "dj"
  ],
  "Film & Photography": [
    "filmmaking",
    "filmmaker",
    "cinematography",
    "videography",
    "video editing",
    "video production",
    "photography",
    "photographer",
    "lightroom",
    "premiere pro",
    "after effects",
    "colour grading",
    "color grading",
    "documentary",
    "motion graphics",
    "animation"
  ],
  "Fashion & Beauty": [
    "fashion",
    "fashion design",
    "styling",
    "stylist",
    "beauty",
    "makeup",
    "skincare",
    "modelling",
    "modeling",
    "textile",
    "tailoring",
    "grooming"
  ],
  "Education & Academia": [
    "professor",
    "lecturer",
    "teaching",
    "teacher",
    "tutor",
    "tutoring",
    "academic",
    "academia",
    "research paper",
    "phd",
    "thesis",
    "dissertation",
    "curriculum",
    "university",
    "exam preparation",
    "scholarship",
    "peer review",
    "capacity building",
    "training programme"
  ],
  "Engineering": [
    "civil engineering",
    "mechanical engineering",
    "electrical engineering",
    "structural engineering",
    "highway design",
    "highway engineer",
    "transportation engineering",
    "traffic engineering",
    "traffic signal",
    "road safety",
    "urban mobility",
    "urban planning",
    "autocad",
    "sap2000",
    "construction",
    "architecture",
    "surveying",
    "hvac",
    "industrial engineering",
    "intelligent transport",
    "geotechnical"
  ],
  "Science & Environment": [
    "hydrology",
    "hydrological",
    "environmental",
    "climate change",
    "sustainability",
    "geology",
    "biology",
    "chemistry",
    "physics",
    "geographic information systems",
    "gis",
    "remote sensing",
    "water resources",
    "renewable energy",
    "energy transition",
    "agriculture",
    "agronomy",
    "esg",
    "conservation",
    "meteorology",
    "metrological"
  ],
  "Languages": [
    "language learning",
    "english teacher",
    "ielts",
    "toefl",
    "spanish",
    "french",
    "german",
    "arabic",
    "mandarin",
    "translation",
    "translator",
    "interpreter",
    "accent coaching",
    "linguistics"
  ],
  "Food & Hospitality": [
    "chef",
    "cooking",
    "culinary",
    "restaurant",
    "hospitality",
    "baking",
    "barista",
    "catering",
    "hotel management",
    "food business",
    "sommelier",
    "menu design"
  ],
  "Travel & Lifestyle": [
    "travel",
    "tourism",
    "digital nomad",
    "relocation",
    "expat",
    "travel planning",
    "lifestyle design",
    "minimalism"
  ],
  "Sports & Performance": [
    "sports",
    "athlete",
    "football",
    "soccer",
    "cricket",
    "tennis",
    "basketball",
    "golf",
    "martial arts",
    "swimming",
    "running",
    "cycling",
    "sports performance",
    "sports coaching",
    "sports psychology"
  ],
  "Gaming & Esports": [
    "gaming",
    "game development",
    "game design",
    "unity",
    "unreal engine",
    "esports",
    "streamer",
    "twitch",
    "level design"
  ]
};
Object.entries(CATEGORY_KEYWORDS).map(([category, keywords]) => ({
  category,
  keywords: keywords.map((kw) => ({
    // Longer phrases are stronger signals than a single common word.
    weight: Math.min(kw.split(/\s+/).length, 3),
    regex: new RegExp(
      `(?<![a-z0-9])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[\s-]+/g, "[\\s-]*")}(?![a-z0-9])`,
      "gi"
    )
  }))
}));
const CURRENCIES = {
  USD: { code: "USD", stripe: "usd", symbol: "$", label: "US Dollar", position: "before", space: false, minorUnits: 100 },
  GBP: { code: "GBP", stripe: "gbp", symbol: "£", label: "Pound Sterling", position: "before", space: false, minorUnits: 100 },
  EUR: { code: "EUR", stripe: "eur", symbol: "€", label: "Euro", position: "before", space: false, minorUnits: 100 },
  CAD: { code: "CAD", stripe: "cad", symbol: "C$", label: "Canadian Dollar", position: "before", space: false, minorUnits: 100 },
  SAR: { code: "SAR", stripe: "sar", symbol: "SR", label: "Saudi Riyal", position: "before", space: true, minorUnits: 100 },
  AED: { code: "AED", stripe: "aed", symbol: "AED", label: "UAE Dirham", position: "before", space: true, minorUnits: 100 },
  PKR: { code: "PKR", stripe: "pkr", symbol: "Rs", label: "Pakistani Rupee", position: "before", space: true, minorUnits: 100 },
  INR: { code: "INR", stripe: "inr", symbol: "₹", label: "Indian Rupee", position: "before", space: false, minorUnits: 100 }
};
const DEFAULT_CURRENCY = "USD";
function currencyOf(source) {
  if (!source)
    return CURRENCIES[DEFAULT_CURRENCY];
  const code = typeof source === "string" ? source : source.currency || source.code;
  if (!code)
    return CURRENCIES[DEFAULT_CURRENCY];
  return CURRENCIES[String(code).toUpperCase()] || CURRENCIES[DEFAULT_CURRENCY];
}
const KNOWN_SYMBOLS = Object.values(CURRENCIES).map((c) => c.symbol);
const LEADING_SYMBOL = new RegExp(
  `^(?:${KNOWN_SYMBOLS.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*`
);
function parsePriceCents(priceStr) {
  const num = parseFloat(String(priceStr ?? "").replace(/[^0-9.]/g, ""));
  return isNaN(num) ? 0 : Math.round(num * 100);
}
function formatOfferPrice(price2, currency) {
  if (price2 === null || price2 === void 0 || price2 === "")
    return "";
  const cur = currencyOf(currency);
  const str = String(price2).trim().replace(LEADING_SYMBOL, "");
  const match = str.match(/^(\d[\d,]*)(\.\d+)?(.*)$/);
  if (!match)
    return str;
  const [, intPart, decPart = "", suffix = ""] = match;
  const withCommas = intPart.replace(/,/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = `${withCommas}${decPart}${suffix}`;
  const gap = cur.space ? " " : "";
  return cur.position === "after" ? `${body}${gap}${cur.symbol}` : `${cur.symbol}${gap}${body}`;
}
function safeExternalUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed)
    return null;
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:")
      return null;
    if (!url.hostname)
      return null;
    return url.toString();
  } catch {
    return null;
  }
}
const MUTED$1 = "#64748B";
const FONT_STACKS = {
  system: "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif",
  serif: "Georgia,'Times New Roman',Times,serif",
  mono: "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace",
  georgia: "Georgia,'Times New Roman',serif",
  helvetica: "Helvetica,Arial,sans-serif",
  verdana: "Verdana,Geneva,sans-serif",
  trebuchet: "'Trebuchet MS',Helvetica,sans-serif"
};
const TEXT_BLOCK_DEFAULTS = {
  fontFamily: "",
  // '' = inherit the email's font
  fontSize: 16,
  fontWeight: 400,
  lineHeight: 1.7,
  color: "",
  // '' = inherit the email's text colour
  align: "left",
  background: "",
  paddingY: 8,
  paddingX: 32
};
const FONT_WEIGHTS = [
  { value: 300, label: "Light" },
  { value: 400, label: "Normal" },
  { value: 500, label: "Medium" },
  { value: 600, label: "Semibold" },
  { value: 700, label: "Bold" }
];
function parseVideoUrl(url) {
  const raw = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(raw))
    return null;
  let u;
  try {
    u = new URL(raw);
  } catch (err) {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\./, "").toLowerCase();
  const idOk = (v) => /^[A-Za-z0-9_-]{6,64}$/.test(v || "");
  if (host === "youtu.be" || host === "youtube.com" || host === "youtube-nocookie.com") {
    let id = "";
    if (host === "youtu.be")
      id = u.pathname.slice(1).split("/")[0];
    else if (u.pathname === "/watch")
      id = u.searchParams.get("v") || "";
    else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]+)/);
      id = m ? m[1] : "";
    }
    if (!idOk(id))
      return null;
    return {
      provider: "youtube",
      id,
      watchUrl: `https://www.youtube.com/watch?v=${id}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
      thumbnailUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
      label: "YouTube"
    };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = u.pathname.match(/(\d{6,12})/);
    if (!m)
      return null;
    return {
      provider: "vimeo",
      id: m[1],
      watchUrl: `https://vimeo.com/${m[1]}`,
      embedUrl: `https://player.vimeo.com/video/${m[1]}`,
      thumbnailUrl: "",
      label: "Vimeo"
    };
  }
  if (host === "loom.com") {
    const m = u.pathname.match(/^\/(?:share|embed)\/([a-f0-9]{16,40})/i);
    if (!m)
      return null;
    return {
      provider: "loom",
      id: m[1],
      watchUrl: `https://www.loom.com/share/${m[1]}`,
      embedUrl: `https://www.loom.com/embed/${m[1]}`,
      thumbnailUrl: "",
      label: "Loom"
    };
  }
  return { provider: "link", id: "", watchUrl: raw, embedUrl: "", thumbnailUrl: "", label: "video" };
}
function escapeHtml$1(text2) {
  return String(text2 ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function safeHref(url) {
  const raw = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(raw))
    return null;
  return escapeHtml$1(raw);
}
function safeColor(value, fallback = "") {
  const raw = String(value ?? "").trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw))
    return raw;
  return fallback;
}
function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n))
    return fallback;
  return Math.min(max, Math.max(min, n));
}
function fontStack(key, fallbackKey = "system") {
  return FONT_STACKS[key] || FONT_STACKS[fallbackKey] || FONT_STACKS.system;
}
function safeAlign(value, fallback = "left") {
  return ["left", "center", "right", "justify"].includes(value) ? value : fallback;
}
const MARK_WRAPPERS = {
  bold: ["<strong>", "</strong>"],
  italic: ["<em>", "</em>"],
  underline: ["<u>", "</u>"],
  strike: ["<s>", "</s>"]
};
function renderTextNode(node, ctx) {
  let html = escapeHtml$1(node.text ?? "");
  if (!html)
    return "";
  const marks = Array.isArray(node.marks) ? node.marks : [];
  const style = marks.find((m) => m && m.type === "textStyle");
  if (style && style.attrs) {
    const parts = [];
    const color = safeColor(style.attrs.color);
    const background = safeColor(style.attrs.backgroundColor);
    if (color)
      parts.push(`color:${color}`);
    if (background)
      parts.push(`background-color:${background}`);
    if (style.attrs.fontSize) {
      const size = clampInt(String(style.attrs.fontSize).replace(/px$/i, ""), 8, 72, 0);
      if (size)
        parts.push(`font-size:${size}px`);
    }
    if (FONT_STACKS[style.attrs.fontFamily]) {
      parts.push(`font-family:${FONT_STACKS[style.attrs.fontFamily]}`);
    }
    if (parts.length)
      html = `<span style="${parts.join(";")};">${html}</span>`;
  }
  for (const type of ["strike", "underline", "italic", "bold"]) {
    if (marks.some((m) => m && m.type === type)) {
      html = `${MARK_WRAPPERS[type][0]}${html}${MARK_WRAPPERS[type][1]}`;
    }
  }
  const link2 = marks.find((m) => m && m.type === "link");
  if (link2) {
    const href2 = safeHref(link2.attrs && link2.attrs.href);
    if (href2) {
      html = `<a href="${href2}" target="_blank" rel="noopener noreferrer" style="color:${ctx.linkColor};font-weight:600;text-decoration:underline;">${html}</a>`;
    }
  }
  return html;
}
function renderInline(content, ctx) {
  if (!Array.isArray(content))
    return "";
  let out = "";
  for (const node of content) {
    if (!node || typeof node !== "object")
      continue;
    if (node.type === "text")
      out += renderTextNode(node, ctx);
    else if (node.type === "hardBreak")
      out += "<br>";
    else if (Array.isArray(node.content))
      out += renderInline(node.content, ctx);
  }
  return out;
}
function renderNodes(content, ctx) {
  if (!Array.isArray(content))
    return "";
  const nodes = content.filter((n) => n && typeof n === "object");
  let out = "";
  nodes.forEach((node, i) => {
    const gap = i === nodes.length - 1 ? 0 : ctx.paragraphGap;
    const align = safeAlign(node.attrs && node.attrs.textAlign, ctx.align);
    const alignStyle = `text-align:${align};`;
    switch (node.type) {
      case "paragraph": {
        const inner = renderInline(node.content, ctx);
        out += `<p style="margin:0 0 ${gap}px;${alignStyle}">${inner || "&nbsp;"}</p>`;
        break;
      }
      case "heading": {
        const level = [1, 2, 3].includes(node.attrs && node.attrs.level) ? node.attrs.level : 2;
        const scale = { 1: 1.9, 2: 1.5, 3: 1.22 };
        const size = Math.round(ctx.fontSize * scale[level]);
        out += `<h${level} style="margin:0 0 ${Math.round(gap * 0.75)}px;font-size:${size}px;line-height:1.25;font-weight:700;color:${ctx.headingColor};${alignStyle}">${renderInline(node.content, ctx)}</h${level}>`;
        break;
      }
      case "bulletList":
      case "orderedList": {
        const tag = node.type === "bulletList" ? "ul" : "ol";
        const items = (Array.isArray(node.content) ? node.content : []).map((li) => `<li style="margin:0 0 6px;">${renderNodes(li && li.content, { ...ctx, paragraphGap: 0 })}</li>`).join("");
        out += `<${tag} style="margin:0 0 ${gap}px;padding-left:22px;${alignStyle}">${items}</${tag}>`;
        break;
      }
      case "blockquote": {
        out += `<blockquote style="margin:0 0 ${gap}px;padding:2px 0 2px 16px;border-left:3px solid ${ctx.accentColor};color:${MUTED$1};font-style:italic;">${renderNodes(node.content, ctx)}</blockquote>`;
        break;
      }
      case "text":
      case "hardBreak":
        out += renderInline([node], ctx);
        break;
      default:
        if (Array.isArray(node.content))
          out += renderNodes(node.content, ctx);
    }
  });
  return out;
}
const INLINE_RULES = [
  { re: /\[([^\][\n]*)\]\(([^)\s]+)\)/, mark: "link" },
  { re: /\*\*([\s\S]+?)\*\*/, mark: "bold" },
  { re: /__([\s\S]+?)__/, mark: "underline" },
  { re: /~~([\s\S]+?)~~/, mark: "strike" },
  { re: /\*([\s\S]+?)\*/, mark: "italic" }
];
function parseInlineSpans(text2, inherited = {}) {
  const str = String(text2 ?? "");
  if (!str)
    return [];
  let best = null;
  for (const rule2 of INLINE_RULES) {
    const m = rule2.re.exec(str);
    if (m && (!best || m.index < best.match.index))
      best = { match: m, rule: rule2 };
  }
  if (!best)
    return [{ ...inherited, text: str }];
  const { match, rule } = best;
  const spans = [];
  if (match.index > 0)
    spans.push({ ...inherited, text: str.slice(0, match.index) });
  const nested = rule.mark === "link" ? { ...inherited, href: match[2] } : { ...inherited, [rule.mark]: true };
  spans.push(...parseInlineSpans(match[1], nested));
  const rest = str.slice(match.index + match[0].length);
  if (rest)
    spans.push(...parseInlineSpans(rest, inherited));
  return spans;
}
const HEADING_RE = /^\s{0,3}(#{1,3})\s+(.*)$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const BULLET_RE = /^\s*[-*]\s+(.*)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.*)$/;
const IMAGE_RE = /^\s*!\[([^\]\n]*)\]\(([^)\s]+)\)\s*$/;
const VIDEO_RE = /^\s*@video\(([^)\s]+)\)\s*$/;
function parseRichText(text2) {
  if (!text2)
    return [];
  const blocks = [];
  let list = null;
  for (const line of String(text2).split("\n")) {
    const bullet = line.match(BULLET_RE);
    const ordered = !bullet && line.match(ORDERED_RE);
    if (bullet || ordered) {
      const type = bullet ? "bullets" : "ordered";
      if (!list || list.type !== type) {
        list = { type, items: [] };
        blocks.push(list);
      }
      list.items.push(parseInlineSpans((bullet || ordered)[1]));
      continue;
    }
    list = null;
    const image2 = line.match(IMAGE_RE);
    if (image2) {
      blocks.push({ type: "image", alt: image2[1], src: image2[2] });
      continue;
    }
    const video = line.match(VIDEO_RE);
    if (video) {
      blocks.push({ type: "video", url: video[1] });
      continue;
    }
    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length >= 3 ? 3 : 2,
        spans: parseInlineSpans(heading[2])
      });
      continue;
    }
    const quote = line.match(QUOTE_RE);
    if (quote) {
      blocks.push({ type: "quote", spans: parseInlineSpans(quote[1]) });
      continue;
    }
    if (line.trim() === "")
      blocks.push({ type: "blank" });
    else
      blocks.push({ type: "paragraph", spans: parseInlineSpans(line) });
  }
  return blocks;
}
function toPlainText(text2) {
  if (!text2)
    return "";
  const parts = [];
  for (const block of parseRichText(text2)) {
    if (block.type === "blank" || block.type === "image" || block.type === "video")
      continue;
    if (block.items)
      block.items.forEach((spans) => parts.push(spans.map((s) => s.text).join("")));
    else
      parts.push(block.spans.map((s) => s.text).join(""));
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
function escapeHtml(text2) {
  return String(text2).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function markKeys(span) {
  const keys = [];
  const href2 = span.href && linkableHref(span.href);
  if (href2)
    keys.push(`link:${href2}`);
  if (span.bold)
    keys.push("bold");
  if (span.italic)
    keys.push("italic");
  if (span.underline)
    keys.push("underline");
  if (span.strike)
    keys.push("strike");
  return keys;
}
const MARK_TAGS = { bold: "strong", italic: "em", underline: "u", strike: "s" };
function openTag(key) {
  if (!key.startsWith("link:"))
    return `<${MARK_TAGS[key]}>`;
  return `<a href="${escapeHtml(key.slice(5))}">`;
}
function closeTag(key) {
  return key.startsWith("link:") ? "</a>" : `</${MARK_TAGS[key]}>`;
}
function linkableHref(href2) {
  return safeExternalUrl(href2);
}
function renderSpanRun(spans, applied) {
  let html = "";
  let i = 0;
  while (i < spans.length) {
    const pending = markKeys(spans[i]).filter((k) => !applied.includes(k));
    if (!pending.length) {
      html += escapeHtml(spans[i].text);
      i += 1;
      continue;
    }
    const key = pending[0];
    let end = i + 1;
    while (end < spans.length && markKeys(spans[end]).includes(key))
      end += 1;
    html += openTag(key) + renderSpanRun(spans.slice(i, end), applied.concat(key)) + closeTag(key);
    i = end;
  }
  return html;
}
function spansToHtml(spans) {
  if (!spans.length)
    return "";
  return renderSpanRun(spans, []);
}
function blocksToHtml(blocks) {
  const out = [];
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
        out.push(`<h${block.level}>${spansToHtml(block.spans)}</h${block.level}>`);
        break;
      case "quote":
        out.push(`<blockquote><p>${spansToHtml(block.spans)}</p></blockquote>`);
        break;
      case "bullets":
      case "ordered": {
        const tag = block.type === "bullets" ? "ul" : "ol";
        const items = block.items.map((i) => `<li><p>${spansToHtml(i)}</p></li>`).join("");
        out.push(`<${tag}>${items}</${tag}>`);
        break;
      }
      case "image": {
        const src = linkableHref(block.src);
        if (src)
          out.push(`<img src="${escapeHtml(src)}" alt="${escapeHtml(block.alt || "")}">`);
        break;
      }
      case "video": {
        const info = parseVideoUrl(block.url);
        const watch = info && safeExternalUrl(info.watchUrl);
        if (!watch)
          break;
        const inner = info.thumbnailUrl ? `<img src="${escapeHtml(info.thumbnailUrl)}" alt="${escapeHtml(info.label)} video">` : escapeHtml(`Watch on ${info.label}`);
        out.push(`<div data-video="${escapeHtml(block.url)}"><a href="${escapeHtml(watch)}">${inner}</a></div>`);
        break;
      }
      case "blank":
        out.push("<p></p>");
        break;
      default:
        out.push(`<p>${spansToHtml(block.spans)}</p>`);
    }
  }
  return out.join("");
}
function syntaxToHtml(text2) {
  return blocksToHtml(parseRichText(text2));
}
const SITE_ORIGIN = "https://www.mindgigs.com";
const TITLE_MAX = 60;
const DESC_MAX = 160;
const BRAND_SUFFIX = " — mindGigs";
const URL_SEGMENT = /^[a-z0-9-]+$/;
function normalizeText(value) {
  return String(value ?? "").replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
}
function plainText(value) {
  return normalizeText(toPlainText(value));
}
function truncate(value, max) {
  const text2 = normalizeText(value);
  if (text2.length <= max)
    return text2;
  const clipped = text2.slice(0, max - 1);
  const lastSpace = clipped.lastIndexOf(" ");
  const body = lastSpace > max * 0.6 ? clipped.slice(0, lastSpace) : clipped;
  return `${body.trimEnd()}…`;
}
function composeTitle(subject) {
  const text2 = normalizeText(subject);
  if (!text2)
    return "mindGigs";
  return `${truncate(text2, TITLE_MAX - BRAND_SUFFIX.length)}${BRAND_SUFFIX}`;
}
function siteUrl(...segments) {
  if (!segments.length)
    return `${SITE_ORIGIN}/`;
  const valid = segments.every(
    (s) => s !== null && s !== void 0 && s !== "" && URL_SEGMENT.test(String(s))
  );
  return valid ? `${SITE_ORIGIN}/${segments.join("/")}` : null;
}
function safeImageUrl(value) {
  const url = normalizeText(value);
  if (!url)
    return null;
  if (url.startsWith("//"))
    return null;
  if (url.startsWith("/"))
    return `${SITE_ORIGIN}${url}`;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}
function realImage(value) {
  const url = normalizeText(value);
  if (!url || url.includes("placeholder") || url.includes("ui-avatars.com"))
    return null;
  return safeImageUrl(url);
}
const DEFAULT_IMAGE = `${SITE_ORIGIN}/images/og-default.png`;
const ORG_LOGO = `${SITE_ORIGIN}/web-app-manifest-512x512.png`;
const DEFAULT_META = {
  title: "mindGigs — Book a Brilliant Mind",
  description: "Skip the guesswork. Book 1-on-1 video sessions with verified experts across business, tech, finance, law, health, creative, and coaching.",
  image: DEFAULT_IMAGE,
  canonical: `${SITE_ORIGIN}/`,
  type: "website",
  noindex: false,
  // A JSON-LD @graph array, or null for pages that describe nothing worth
  // marking up. See the structured-data section below.
  jsonLd: null
};
function expertMeta(expert) {
  if (!expert)
    return DEFAULT_META;
  const handle = normalizeText(expert.handle).toLowerCase();
  const name = normalizeText(expert.name) || handle || "Expert";
  const headline = normalizeText(expert.headline);
  return {
    ...DEFAULT_META,
    title: composeTitle(name),
    description: truncate(
      headline ? `${headline} — Book a 1-on-1 session on mindGigs` : plainText(expert.bio) || `Book a 1-on-1 session with ${name} on mindGigs`,
      DESC_MAX
    ),
    image: realImage(expert.image) || DEFAULT_IMAGE,
    // Null when the handle is missing or malformed — an expert with no claimed
    // handle has no public URL, so there is nothing to canonicalise to.
    canonical: siteUrl(handle),
    type: "profile",
    jsonLd: expertLd(expert, siteUrl(handle))
  };
}
function bookMeta(book, expert, bookSlug) {
  if (!book)
    return expertMeta(expert);
  const handle = normalizeText(expert?.handle).toLowerCase();
  const title = normalizeText(book.title);
  const author = normalizeText(book.author) || normalizeText(expert?.name) || handle;
  return {
    ...DEFAULT_META,
    title: composeTitle(author ? `${title} by ${author}` : title),
    description: truncate(
      normalizeText(book.tagline) || plainText(book.overview) || `Buy ${title} on mindGigs`,
      DESC_MAX
    ),
    image: safeImageUrl(book.coverUrl) || DEFAULT_IMAGE,
    canonical: siteUrl(handle, normalizeText(bookSlug).toLowerCase()),
    type: "book",
    jsonLd: bookLd(book, expert, siteUrl(handle, normalizeText(bookSlug).toLowerCase()))
  };
}
function blogMeta(expert) {
  if (!expert)
    return DEFAULT_META;
  const handle = normalizeText(expert.handle).toLowerCase();
  const name = normalizeText(expert.name) || handle || "Expert";
  const canonical = siteUrl(handle, "blog");
  return {
    ...DEFAULT_META,
    title: composeTitle(`${name}'s Blog`),
    description: truncate(
      normalizeText(expert.headline) ? `Articles by ${name} — ${normalizeText(expert.headline)}. Read and book a 1-on-1 session on mindGigs.` : `Articles and insights from ${name} on mindGigs.`,
      DESC_MAX
    ),
    image: realImage(expert.image) || DEFAULT_IMAGE,
    canonical,
    type: "website",
    jsonLd: canonical ? [
      organizationNode(),
      {
        "@type": "Blog",
        "@id": canonical,
        url: canonical,
        name: `${name}'s Blog`,
        ...handle ? { author: { "@type": "Person", name, url: siteUrl(handle) } } : {}
      }
    ] : null
  };
}
function blogPostMeta(post, expert, postSlug) {
  if (!post)
    return blogMeta(expert);
  const handle = normalizeText(expert?.handle).toLowerCase();
  const name = normalizeText(expert?.name) || handle || "Expert";
  const title = normalizeText(post.title);
  const canonical = siteUrl(handle, "blog", normalizeText(post.slug || postSlug).toLowerCase());
  const description = truncate(normalizeText(post.excerpt), DESC_MAX);
  const image2 = safeImageUrl(post.image) || realImage(expert?.image) || DEFAULT_IMAGE;
  return {
    ...DEFAULT_META,
    title: composeTitle(title || `${name}'s Blog`),
    description: description || `An article by ${name} on mindGigs.`,
    image: image2,
    canonical,
    // og:type=article is what gives a shared link the byline-and-date treatment
    // rather than a generic website card.
    type: "article",
    jsonLd: canonical && title ? [
      organizationNode(),
      {
        "@type": "BlogPosting",
        "@id": canonical,
        url: canonical,
        headline: title,
        ...description ? { description } : {},
        ...post.publishedAt ? { datePublished: post.publishedAt } : {},
        ...post.updatedAt || post.publishedAt ? { dateModified: post.updatedAt || post.publishedAt } : {},
        ...image2 ? { image: image2 } : {},
        author: { "@type": "Person", name, ...handle ? { url: siteUrl(handle) } : {} },
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
        ...handle ? { isPartOf: { "@type": "Blog", "@id": siteUrl(handle, "blog") } } : {}
      }
    ] : null
  };
}
function directoryMeta(category, experts) {
  const canonicalName = categoryFromSlug(categorySlug(category));
  if (!canonicalName) {
    const canonical2 = siteUrl("experts");
    return {
      ...DEFAULT_META,
      title: composeTitle("Browse Verified Experts"),
      description: truncate(
        "Find and book 1-on-1 video sessions with verified experts in business, tech, finance, law, health, creative and coaching on mindGigs.",
        DESC_MAX
      ),
      canonical: canonical2,
      jsonLd: directoryLd(null, experts, canonical2)
    };
  }
  const canonical = siteUrl("experts", categorySlug(canonicalName));
  return {
    ...DEFAULT_META,
    title: composeTitle(`${canonicalName} Experts`),
    description: truncate(
      `Book a 1-on-1 video session with a verified ${canonicalName} expert on mindGigs. Compare profiles, sessions and pricing, then book in minutes.`,
      DESC_MAX
    ),
    canonical,
    jsonLd: directoryLd(canonicalName, experts, canonical)
  };
}
function defaultMeta() {
  return { ...DEFAULT_META, jsonLd: homeLd() };
}
function privacyMeta() {
  return {
    ...DEFAULT_META,
    title: composeTitle("Privacy Policy"),
    // Written to land under DESC_MAX on its own rather than relying on
    // truncate() — a snippet cut mid-clause with an ellipsis is what Google
    // shows searchers, and this one is short enough not to need cutting.
    description: "How mindGigs collects, uses, shares, and protects your personal information — payments, bookings, calendars, newsletters, cookies, retention, and your rights.",
    canonical: siteUrl("privacy"),
    noindex: false
  };
}
function loginMeta() {
  return {
    ...DEFAULT_META,
    // Not 'Log In to mindGigs' — composeTitle appends the brand, and saying it
    // twice spends half a SERP line on nothing.
    title: composeTitle("Log In"),
    description: "Log in to your mindGigs account to manage your bookings, purchases and referrals — and, if you sell, your expert profile, offers and earnings.",
    canonical: siteUrl("login"),
    noindex: false
  };
}
function makeMoneyMeta() {
  return {
    ...DEFAULT_META,
    // Not 'Make Money on mindGigs' — composeTitle appends the brand, and
    // "Make Money on mindGigs — mindGigs" wastes half a SERP line saying it twice.
    // "Affiliate Program" is in the title because this page is also the target of
    // the /affiliate redirect (public/.htaccess) and "<brand> affiliate" is a
    // distinct query from "make money on <brand>".
    title: composeTitle("Make Money & Affiliate Program"),
    description: "Two ways to earn on mindGigs: sell your own expertise and keep 70%, or refer others and earn 7.5% of everything they buy and sell — for as long as they stay.",
    canonical: siteUrl("makemoney"),
    noindex: false
  };
}
function infoMeta() {
  return {
    ...DEFAULT_META,
    title: composeTitle("Help & Guides"),
    description: "Step-by-step guides to mindGigs — creating an expert profile and selling your knowledge, booking a verified expert, and earning as an affiliate.",
    canonical: siteUrl("info"),
    noindex: false
  };
}
function useCaseMeta(entry, slug) {
  if (!entry) {
    return {
      ...DEFAULT_META,
      title: composeTitle("Use Cases"),
      canonical: siteUrl("use-cases"),
      noindex: true
    };
  }
  return {
    ...DEFAULT_META,
    // seoTitle already carries the brand ("mindGigs for Authors"), so it's used
    // as-is rather than through composeTitle, which would append " — mindGigs"
    // and say the brand twice. Falls back to composing from the headline.
    title: entry.seoTitle ? truncate(entry.seoTitle, TITLE_MAX) : composeTitle(entry.title),
    description: truncate(entry.seoDescription || entry.subtitle, DESC_MAX),
    canonical: siteUrl("use-cases", slug),
    noindex: false
  };
}
function noindexMeta(label) {
  return {
    ...DEFAULT_META,
    title: composeTitle(label),
    canonical: null,
    noindex: true
  };
}
const ORGANIZATION_ID = `${SITE_ORIGIN}/#organization`;
const ORGANIZATION_SAME_AS = [
  "https://www.instagram.com/mindgigs/",
  "https://www.linkedin.com/company/mindgigs/"
];
function organizationNode() {
  return {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: "mindGigs",
    url: `${SITE_ORIGIN}/`,
    logo: ORG_LOGO,
    description: DEFAULT_META.description,
    ...ORGANIZATION_SAME_AS.length ? { sameAs: ORGANIZATION_SAME_AS } : {}
  };
}
function offerNode(rawPrice, currencySource, url) {
  const raw = normalizeText(rawPrice);
  if (!raw || !/\d/.test(raw))
    return null;
  const currency = currencyOf(currencySource);
  const cents = parsePriceCents(raw);
  const amount = cents / currency.minorUnits;
  if (!Number.isFinite(amount))
    return null;
  return {
    "@type": "Offer",
    price: amount.toFixed(String(currency.minorUnits).length - 1),
    priceCurrency: currency.code,
    availability: "https://schema.org/InStock",
    ...url ? { url } : {}
  };
}
function breadcrumbNode(trail) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      ...crumb.url ? { item: crumb.url } : {}
    }))
  };
}
function homeLd() {
  return [
    organizationNode(),
    {
      "@type": "WebSite",
      "@id": `${SITE_ORIGIN}/#website`,
      url: `${SITE_ORIGIN}/`,
      name: "mindGigs",
      publisher: { "@id": ORGANIZATION_ID }
    }
  ];
}
function aggregateRatingNode(expert) {
  const count = Math.round(Number(expert?.ratingCount) || 0);
  const avg = Number(expert?.ratingAvg);
  if (!(count > 0) || !Number.isFinite(avg) || avg <= 0 || avg > 5)
    return null;
  return {
    "@type": "AggregateRating",
    ratingValue: Math.round(avg * 10) / 10,
    reviewCount: count,
    bestRating: 5,
    worstRating: 1
  };
}
function expertLd(expert, canonical) {
  if (!expert || !canonical)
    return null;
  const name = normalizeText(expert.name);
  if (!name)
    return null;
  const image2 = realImage(expert.image);
  const description = truncate(normalizeText(expert.headline) || plainText(expert.bio), 300);
  const offerFrom = (item, itemType) => {
    const offer = offerNode(item?.price, item?.currency || expert, canonical);
    if (!offer)
      return null;
    const title = normalizeText(item?.title);
    const duration = normalizeText(item?.duration);
    return {
      ...offer,
      itemOffered: {
        "@type": itemType,
        name: title || `1-on-1 session with ${name}`,
        ...duration ? { description: duration } : {}
      }
    };
  };
  const listOffers = (list, itemType) => (Array.isArray(list) ? list : []).map((i) => offerFrom(i, itemType)).filter(Boolean);
  const offers = [
    ...listOffers(expert.sessionsList, "Service"),
    ...listOffers(expert.subscriptionsList, "Service"),
    ...listOffers(expert.productsList, "Product")
  ];
  const asUrl = (v) => {
    const t = normalizeText(v);
    if (!t)
      return null;
    return /^https?:\/\//i.test(t) ? t : `https://${t.replace(/^\/+/, "")}`;
  };
  const sameAs = [expert.linkedin, expert.twitter, expert.youtube, expert.website].map(asUrl).filter(Boolean);
  const headline = normalizeText(expert.headline);
  const jobTitle = headline ? truncate(headline.split(/[|•·]/)[0].trim() || headline, 70) : null;
  const agg = aggregateRatingNode(expert);
  const person = {
    "@type": "Person",
    "@id": `${canonical}#person`,
    name,
    url: canonical,
    ...description ? { description } : {},
    ...image2 ? { image: image2 } : {},
    ...jobTitle ? { jobTitle } : {},
    ...sameAs.length ? { sameAs } : {},
    ...offers.length ? { makesOffer: offers } : {},
    ...agg ? { aggregateRating: agg } : {}
  };
  const modified = typeof expert.updatedAt === "string" ? expert.updatedAt : null;
  return [
    organizationNode(),
    {
      "@type": "ProfilePage",
      "@id": canonical,
      url: canonical,
      name: `${name} — mindGigs`,
      ...modified ? { dateModified: modified } : {},
      mainEntity: person,
      isPartOf: { "@id": `${SITE_ORIGIN}/#website` }
    },
    person,
    breadcrumbNode([
      { name: "Home", url: `${SITE_ORIGIN}/` },
      { name: "Experts", url: `${SITE_ORIGIN}/experts` },
      { name }
    ])
  ];
}
function bookLd(book, expert, canonical) {
  if (!book || !canonical)
    return null;
  const title = normalizeText(book.title);
  if (!title)
    return null;
  const author = normalizeText(book.author) || normalizeText(expert?.name);
  const image2 = safeImageUrl(book.coverUrl);
  const description = truncate(normalizeText(book.tagline) || plainText(book.overview), 300);
  const offer = offerNode(book.price, book.currency || expert, canonical);
  const expertUrl = siteUrl(normalizeText(expert?.handle).toLowerCase());
  return [
    organizationNode(),
    {
      "@type": "Book",
      "@id": canonical,
      url: canonical,
      name: title,
      ...author ? { author: { "@type": "Person", name: author } } : {},
      ...description ? { description } : {},
      ...image2 ? { image: image2 } : {},
      // "Paperback"/"eBook" as the expert typed it. bookFormat expects a
      // schema.org enum we can't reliably map free text onto, so this stays
      // a plain string on bookEdition rather than claiming a type it isn't.
      ...normalizeText(book.format) ? { bookEdition: normalizeText(book.format) } : {},
      ...offer ? { offers: offer } : {}
    },
    breadcrumbNode([
      { name: "Home", url: `${SITE_ORIGIN}/` },
      { name: "Experts", url: `${SITE_ORIGIN}/experts` },
      ...author && expertUrl ? [{ name: author, url: expertUrl }] : [],
      { name: title }
    ])
  ];
}
const LIST_CAP = 50;
function directoryLd(categoryName, experts, canonical) {
  if (!canonical)
    return null;
  const listed = (Array.isArray(experts) ? experts : []).map((e) => ({ url: siteUrl(normalizeText(e?.handle).toLowerCase()), name: normalizeText(e?.name) })).filter((e) => e.url && e.name).slice(0, LIST_CAP);
  return [
    organizationNode(),
    {
      "@type": "CollectionPage",
      "@id": canonical,
      url: canonical,
      name: categoryName ? `${categoryName} Experts` : "Browse Verified Experts",
      isPartOf: { "@id": `${SITE_ORIGIN}/#website` },
      ...listed.length ? {
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: listed.length,
          itemListElement: listed.map((e, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: e.url,
            name: e.name
          }))
        }
      } : {}
    },
    breadcrumbNode([
      { name: "Home", url: `${SITE_ORIGIN}/` },
      ...categoryName ? [{ name: "Experts", url: `${SITE_ORIGIN}/experts` }, { name: categoryName }] : [{ name: "Experts" }]
    ])
  ];
}
function serializeLd(graph) {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}
const RESERVED_HANDLES = /* @__PURE__ */ new Set([
  // App.jsx page names — must never be shadowed by a user handle
  "home",
  "landingboard",
  "login",
  "signup",
  "onboarding",
  "experts",
  "public-profile",
  "booking",
  "expert-dashboard",
  "admin-dashboard",
  "affiliate-dashboard",
  "client-dashboard",
  // Static routes (STATIC_ROUTES in App.jsx) — a handle here would shadow a page
  "privacy",
  "makemoney",
  "info",
  // Use-case landing pages live under /use-cases/<slug>; reserve the prefix so
  // no expert can claim the word and shadow the route.
  "use-cases",
  // General reserved words
  "admin",
  "api",
  "dashboard",
  "assets",
  "www",
  "mindgigs",
  "settings",
  "help",
  "support",
  "terms",
  "pricing",
  "blog",
  "ref"
]);
function normalizeHandle(raw) {
  return String(raw || "").toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
}
const SHARED_TESTIMONIAL = {
  quote: "I earned over $1,500 coaching on mindGigs in my first few weeks, just doing the calls I already loved doing.",
  // PLACEHOLDER — replace with the real coach's name once confirmed.
  name: "Placeholder Name",
  role: "mindGigs Coach",
  // PLACEHOLDER — drop in the real avatar URL to replace the initials circle.
  avatar: null
};
const USE_CASE_CONTENT = {
  authors: {
    menuLabel: "Authors",
    title: "Turn your readers into paying clients",
    accent: "paying clients",
    subtitle: "Meet your readers, sell sessions, and keep your books earning — all from one link.",
    readTime: "4 min read",
    intro: "Readers who finish your book want more of you. mindGigs gives you a single page to meet them, talk to them, and sell to them — no website to build, no platform to wrangle.",
    earn: "You set a price and take paid reader sessions, manuscript reviews, or writing advice. Your books sit on the same page ready to buy, and a newsletter keeps every reader close.",
    offerings: [
      { icon: "video", title: "Reader sessions", text: "One-on-one calls where fans ask about your book, your world, or your writing life." },
      { icon: "file", title: "Manuscript reviews", text: "Paid feedback for aspiring writers on their pages, pitches, or opening chapters." },
      { icon: "book", title: "Your books", text: "List your titles right on your page so readers can buy the moment they land." },
      { icon: "mail", title: "A newsletter", text: "Capture emails from everyone who visits and keep your next launch one message away." }
    ],
    tips: [
      "Put your mindGigs link in the back matter of your book and your email signature — that is where finished readers go looking for more.",
      'Price a short "ask me anything" session low to fill your calendar, then add a premium manuscript review for serious writers.',
      "Announce each new session type to your newsletter first; your existing readers book fastest."
    ],
    faqs: [
      { q: "Do I need a big following to earn?", a: "No. Even a few hundred engaged readers can fill a calendar. mindGigs works from one link, so every reader who already has your book is a potential booking." },
      { q: "Can I sell my books here too?", a: "Yes. Your titles live on the same page as your sessions, so a reader can buy a book and book a call in the same visit." },
      { q: "What does it cost me?", a: "Setting up your page is free. You keep 70% of everything you earn, and only pay when you get paid — there is no monthly fee." }
    ],
    seoTitle: "mindGigs for Authors",
    seoDescription: "Turn readers into paying clients on mindGigs: sell reader sessions, manuscript reviews and your books from one page, and keep 70% of everything."
  },
  experts: {
    menuLabel: "Experts",
    title: "Get paid for what you already know",
    accent: "what you already know",
    subtitle: "Turn your knowledge into booked, paid one-on-one sessions — on your own schedule.",
    readTime: "4 min read",
    intro: "You have answers people pay for. mindGigs turns your expertise into booked, paid calls without the back-and-forth of scheduling and invoicing.",
    earn: "Offer sessions, packages, or digital products from one simple page. Clients book, pay upfront, and the video call link is created for you automatically.",
    offerings: [
      { icon: "video", title: "One-on-one sessions", text: "Paid video calls where you solve a specific problem or answer the questions only you can." },
      { icon: "layers", title: "Multi-session packages", text: "Bundle several calls at a set price for clients who need ongoing help." },
      { icon: "package", title: "Digital products", text: "Sell templates, guides, or recordings alongside your live time." },
      { icon: "chat", title: "Consultations", text: "Let prospects pay to pick your brain before committing to bigger work." }
    ],
    tips: [
      'Name your session after the outcome, not the format — "Fix your pricing in 45 minutes" beats "30-min call".',
      "Set your real hourly rate from day one; mindGigs handles the payment so you never have to negotiate it live.",
      "Add a package for repeat clients so your best customers can rebook in one click."
    ],
    faqs: [
      { q: "How do clients pay me?", a: "Clients pay upfront when they book. The money is handled for you, so there is no invoicing and no chasing — you just show up for the call." },
      { q: "Do I need my own video software?", a: "No. When a session is booked, the call link is created and shared with your client automatically." },
      { q: "What is the fee?", a: "Your page is free to set up. You keep 70% of every booking and only pay when you are paid." }
    ],
    seoTitle: "mindGigs for Experts",
    seoDescription: "Get paid for what you already know: book paid one-on-one video sessions, packages and digital products on mindGigs, on your schedule, and keep 70%."
  },
  influencers: {
    menuLabel: "Influencers",
    title: "Earn directly from the audience you built",
    accent: "the audience you built",
    subtitle: "Sell your time and knowledge straight to the followers who already trust you — one link, no middleman.",
    readTime: "4 min read",
    intro: "Brand deals come and go. mindGigs lets you earn straight from your audience with paid calls, shoutouts, and digital products they actually want — and you own the relationship.",
    earn: "Drop one link in your bio. Followers book one-on-ones, buy your products, and join your list — all in one place, and you keep 70%.",
    offerings: [
      { icon: "video", title: "Personal calls", text: "Face-to-face time your most dedicated followers will happily pay for." },
      { icon: "megaphone", title: "Shoutouts & messages", text: "Custom video messages for fans, birthdays, or small businesses." },
      { icon: "package", title: "Digital products", text: "Presets, guides, courses, or templates your audience keeps asking for." },
      { icon: "mail", title: "A mailing list", text: "Own your audience off-platform so an algorithm change never cuts your reach." }
    ],
    tips: [
      "Pin your mindGigs link in your bio and mention it in your highest-performing content, not just once.",
      "Start with a low-priced shoutout to prove demand, then layer on calls and products.",
      "Use your list to launch — a single email to engaged followers outperforms a feed post."
    ],
    faqs: [
      { q: "Will this replace my brand deals?", a: "It complements them. Brand deals pay once; your mindGigs page earns every day from the audience you already have, and you keep the relationship." },
      { q: "What if my following is small?", a: "A smaller, engaged audience often earns more than a large passive one. One link is all you need to start." },
      { q: "How much do I keep?", a: "You keep 70% of everything, the page is free to set up, and you only pay when you earn." }
    ],
    seoTitle: "mindGigs for Influencers",
    seoDescription: "Earn directly from your audience on mindGigs: sell paid calls, shoutouts and digital products from one link in your bio, keep 70%, and own the relationship."
  },
  publishers: {
    menuLabel: "Publishers",
    title: "Turn your whole roster into revenue",
    accent: "revenue",
    subtitle: "Put your authors on mindGigs as a branded house and earn a commission every time they sell.",
    readTime: "5 min read",
    intro: "Your authors are experts people want to meet. mindGigs gives your house a branded page, lists your authors as experts, and sells their sessions and books worldwide.",
    earn: "Your authors keep 70%, you take a publisher commission on everything they sell, and your catalog reaches readers far beyond the shelf — with no setup cost and no tech to build.",
    offerings: [
      { icon: "store", title: "A branded house page", text: "A single destination that carries your name and lists your whole roster." },
      { icon: "video", title: "Author sessions", text: "Each author takes paid reader calls, workshops, and reviews under your brand." },
      { icon: "book", title: "Your catalog", text: "Sell every title worldwide from the same pages your authors live on." },
      { icon: "dollar", title: "A commission stream", text: "Earn a slice of everything your authors sell, tracked automatically." }
    ],
    tips: [
      "Onboard your most active authors first — their bookings prove the model to the rest of the roster.",
      "Bundle a reader session with each new release to turn launches into recurring revenue.",
      "Feature your house page in catalogs, email footers, and author bios so every channel points back to it."
    ],
    faqs: [
      { q: "How is the commission handled?", a: "Every author keeps 70% and your publisher commission is tracked and paid automatically on everything they sell — no manual accounting." },
      { q: "Is there a setup cost?", a: "No. There is no setup fee and nothing to build. Your house page and author listings are created on the platform." },
      { q: "Do authors need their own tech?", a: "No. Scheduling, payment, and the video call are all handled for them, so authors just show up." }
    ],
    seoTitle: "mindGigs for Publishers",
    seoDescription: "Put your whole author roster on mindGigs, sell their sessions and books worldwide, and earn a publisher commission on everything. No setup cost."
  },
  affiliates: {
    menuLabel: "Affiliates",
    title: "Earn by recommending what you love",
    accent: "what you love",
    subtitle: "Promote the experts and books you believe in, and get paid on every sale you send.",
    readTime: "4 min read",
    intro: "You do not need your own product to earn on mindGigs. Promote the experts and books you rate, and earn a commission when your audience buys.",
    earn: "Grab your personal link or code, share it anywhere, and every purchase it brings is tracked and paid to you — simply, transparently, and lifetime on the clients you refer.",
    offerings: [
      { icon: "users", title: "Expert referrals", text: "Send your audience to coaches and experts they will genuinely benefit from." },
      { icon: "book", title: "Book promotions", text: "Recommend titles you love and earn when readers buy them." },
      { icon: "link", title: "Your personal link", text: "One trackable link or code that works across every channel you use." },
      { icon: "dollar", title: "Lifetime earnings", text: "Keep earning on the clients you refer, not just their first purchase." }
    ],
    tips: [
      "Promote only what you would recommend for free — trust is what converts, and it compounds over time.",
      "Share your link where buying intent is high: reviews, resource lists, and comparison posts.",
      "Track which placements convert and double down on the ones that work."
    ],
    faqs: [
      { q: "Do I need my own product?", a: "No. You earn purely by referring buyers to experts and books already on mindGigs." },
      { q: "How are my referrals tracked?", a: "You get a personal link or code. Every purchase it brings is attributed to you automatically and paid out." },
      { q: "Is it a one-time payout?", a: "No. You earn lifetime on the clients you refer, so a single good referral can pay for a long time." }
    ],
    seoTitle: "mindGigs for Affiliates",
    seoDescription: "Earn on mindGigs with no product of your own: share your personal link, and every purchase it brings is tracked and paid to you, lifetime on referred clients."
  },
  coaches: {
    menuLabel: "Coaches",
    title: "Fill your calendar with clients ready to pay",
    accent: "ready to pay",
    subtitle: "Sell coaching sessions and packages without the admin — booking and payment handled for you.",
    readTime: "4 min read",
    intro: "Coaching is your craft, not chasing payments and calendars. mindGigs handles booking, payment, and the call so you just show up and coach.",
    earn: "Set your rate, offer single sessions or packages, and get paid upfront. You keep 70% of every booking, and your clients rebook from the same page.",
    offerings: [
      { icon: "video", title: "Single sessions", text: "A focused one-on-one call for clients who want help with one thing." },
      { icon: "layers", title: "Coaching packages", text: "Bundle a block of sessions for clients committing to real change." },
      { icon: "chat", title: "Discovery calls", text: "A low-cost or free intro that turns curious prospects into clients." },
      { icon: "users", title: "Group sessions", text: "Coach several clients at once to scale your time and lower their cost." }
    ],
    tips: [
      "Offer a short discovery call to remove the risk for first-timers, then convert them into a package.",
      "Price packages so the per-session rate beats a single booking — it rewards commitment and smooths your income.",
      "End every call by letting the client rebook from your page while the momentum is fresh."
    ],
    faqs: [
      { q: "Do I have to chase payments?", a: "No. Clients pay upfront when they book, so there is no invoicing and nothing to chase." },
      { q: "Can I sell packages, not just single calls?", a: "Yes. You can offer single sessions, multi-session packages, and group sessions from the same page." },
      { q: "What do I keep?", a: "You keep 70% of every booking. The page is free to set up and you only pay when you get paid." }
    ],
    testimonial: SHARED_TESTIMONIAL,
    seoTitle: "mindGigs for Coaches",
    seoDescription: "Fill your calendar with clients ready to pay: sell coaching sessions and packages on mindGigs, get paid upfront, and keep 70% of every booking."
  },
  psychologists: {
    menuLabel: "Psychologists",
    title: "Offer private sessions, on your own terms",
    accent: "your own terms",
    subtitle: "Run private wellbeing and counselling sessions with scheduling and payment handled for you.",
    readTime: "4 min read",
    intro: "mindGigs connects you with clients seeking support and gives you a calm, professional space to meet them — with scheduling and payment handled for you.",
    earn: "Offer confidential one-on-one sessions, set your own hours, and get paid upfront for every booking. You keep 70%, and you build a steady practice without the busywork.",
    offerings: [
      { icon: "video", title: "One-on-one sessions", text: "Confidential video appointments on a schedule you control." },
      { icon: "layers", title: "Session packages", text: "Offer a block of appointments for clients in ongoing care." },
      { icon: "chat", title: "Intro consultations", text: "A first call that lets a client find the right fit before committing." },
      { icon: "clock", title: "Flexible hours", text: "Open only the times you want to work, and close your calendar when you do not." }
    ],
    tips: [
      "Set your available hours clearly so bookings only land when you want to work.",
      "Use an intro consultation to establish fit — it protects both your time and the client experience.",
      "Offer a package for ongoing clients so continuity of care is built into the booking."
    ],
    faqs: [
      { q: "Are sessions private?", a: "Yes. Sessions are one-on-one video appointments, and you control who can book and when." },
      { q: "Do I set my own schedule?", a: "Entirely. You open only the hours you want to work, and bookings can only land in those slots." },
      { q: "How am I paid?", a: "Clients pay upfront when they book. You keep 70% and only pay when you are paid." }
    ],
    seoTitle: "mindGigs for Psychologists",
    seoDescription: "Offer private wellbeing and counselling sessions on your own terms: mindGigs handles scheduling and payment, you set your hours and keep 70%."
  },
  actors: {
    menuLabel: "Actors",
    title: "Your fans will pay to meet the real you",
    accent: "the real you",
    subtitle: "Monetise your reach between roles with fan calls, custom shoutouts, and masterclasses.",
    readTime: "4 min read",
    intro: "Between roles, your audience is still there. mindGigs lets you earn from them with one-on-one calls, personalized messages, and acting workshops.",
    earn: "Offer fan calls, custom video shoutouts, or coach the next generation of actors. Set your price, get booked, and keep 70% — all from one page you share anywhere.",
    offerings: [
      { icon: "video", title: "Fan calls", text: "Live one-on-one video time your fans will remember for years." },
      { icon: "megaphone", title: "Custom shoutouts", text: "Personalized video messages for fans, gifts, or special occasions." },
      { icon: "grad", title: "Acting masterclasses", text: "Coach aspiring actors on audition technique, scenes, or the craft." },
      { icon: "users", title: "Q&A sessions", text: "Group calls where fans or students get to ask you anything." }
    ],
    tips: [
      "Open a limited number of fan calls at a time — scarcity lifts both demand and price.",
      "Price shoutouts to sell in volume and reserve live calls as your premium offer.",
      "Share your link right after a release or announcement, when attention is highest."
    ],
    faqs: [
      { q: "Do I need a huge following?", a: "No. Even a dedicated niche audience will pay for personal access. One shareable link is enough to start." },
      { q: "Can I limit how many bookings I take?", a: "Yes. You control your availability, so you can open only the slots you want and close them anytime." },
      { q: "What do I keep?", a: "You keep 70% of every booking, the page is free to set up, and you only pay when you earn." }
    ],
    seoTitle: "mindGigs for Actors",
    seoDescription: "Monetise your reach between roles: offer fan calls, custom video shoutouts and acting masterclasses on mindGigs, set your price and keep 70%."
  },
  teachers: {
    menuLabel: "Teachers",
    title: "Teach beyond the classroom, get paid for it",
    accent: "get paid for it",
    subtitle: "Sell tutoring, classes, and your own materials to students anywhere — mindGigs handles the rest.",
    readTime: "4 min read",
    intro: "Your lessons are worth more than one classroom. mindGigs lets you tutor one-on-one, run group classes, and sell your notes and courses to students worldwide.",
    earn: "Set your rate, take bookings, and sell your materials from the same page. Payment and scheduling are handled, so you teach while mindGigs does the rest.",
    offerings: [
      { icon: "video", title: "One-on-one tutoring", text: "Focused sessions for students who need help with a specific subject." },
      { icon: "users", title: "Group classes", text: "Teach several students at once to reach more and lower their cost." },
      { icon: "file", title: "Notes & courses", text: "Sell your study materials, worksheets, and recorded lessons." },
      { icon: "target", title: "Exam prep", text: "Timed revision sessions and packages around exam season." }
    ],
    tips: [
      "Package a block of tutoring sessions around exam dates — parents book ahead when results are on the line.",
      "Sell your notes and recordings so you keep earning from lessons you have already taught.",
      "Run a group class at a lower price point to fill quieter hours and reach more students."
    ],
    faqs: [
      { q: "Can I teach students anywhere?", a: "Yes. Sessions are online, so you can tutor or run classes for students worldwide from one page." },
      { q: "Can I sell materials as well as time?", a: "Yes. Your notes, worksheets, and recorded courses sit on the same page as your live sessions." },
      { q: "How much do I keep?", a: "You keep 70% of everything you earn. The page is free to set up and you only pay when you are paid." }
    ],
    seoTitle: "mindGigs for Teachers",
    seoDescription: "Teach beyond the classroom: tutor one-on-one, run group classes and sell your notes and courses to students worldwide on mindGigs. Keep 70%."
  }
};
const MENU_ORDER = [
  "authors",
  "experts",
  "influencers",
  "publishers",
  "affiliates",
  "coaches",
  "psychologists",
  "actors",
  "teachers"
];
const USE_CASES = MENU_ORDER.map((slug) => ({
  slug,
  label: USE_CASE_CONTENT[slug].menuLabel
}));
const useCaseBySlug = (slug) => {
  const entry = USE_CASE_CONTENT[String(slug || "").toLowerCase()];
  return entry ? { slug: String(slug).toLowerCase(), ...entry } : null;
};
function slugify(text2) {
  return String(text2 || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function normalizeSlug(text2) {
  return String(text2 || "").toLowerCase().trim().replace(/[^a-z0-9-]+/g, "").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
}
function bookSlugOf(book) {
  return normalizeSlug(book?.slug) || slugify(book?.title);
}
function bookSlugMatches(book, incoming) {
  const want = String(incoming || "").toLowerCase();
  if (!want)
    return false;
  if (bookSlugOf(book) === want)
    return true;
  if (slugify(book?.title) === want)
    return true;
  return (book?.slugAliases || []).some((a) => String(a).toLowerCase() === want);
}
const POST_DEFAULTS = {
  linkColor: "#1AB8A0",
  accentColor: "#1AB8A0",
  textColor: "#0F172A",
  headingColor: "#0F172A",
  fontFamily: "system"
};
const MUTED = "#64748B";
function clampFloat(value, min, max, fallback) {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n))
    return fallback;
  return Math.min(max, Math.max(min, n));
}
function normalizePostStyle(style) {
  const s = style && typeof style === "object" ? style : {};
  return {
    linkColor: safeColor(s.linkColor, POST_DEFAULTS.linkColor),
    accentColor: safeColor(s.accentColor, POST_DEFAULTS.accentColor),
    textColor: safeColor(s.textColor, POST_DEFAULTS.textColor),
    headingColor: safeColor(s.headingColor, POST_DEFAULTS.headingColor),
    fontFamily: FONT_STACKS[s.fontFamily] ? s.fontFamily : POST_DEFAULTS.fontFamily
  };
}
function textBlock(block, style) {
  const b = block || {};
  const fontSize = clampInt(b.fontSize, 8, 72, TEXT_BLOCK_DEFAULTS.fontSize);
  const ctx = {
    linkColor: style.linkColor,
    accentColor: style.accentColor,
    align: safeAlign(b.align, "left"),
    fontSize,
    paragraphGap: clampInt(b.paragraphGap, 0, 48, Math.round(fontSize * 0.9)),
    headingColor: safeColor(b.color, style.headingColor)
  };
  const body = renderNodes(b.doc && b.doc.content || [], ctx);
  if (!body)
    return "";
  const css = [
    `font-family:${b.fontFamily && FONT_STACKS[b.fontFamily] ? FONT_STACKS[b.fontFamily] : fontStack(style.fontFamily)}`,
    `font-size:${fontSize}px`,
    `font-weight:${FONT_WEIGHTS.some((w) => w.value === Number(b.fontWeight)) ? Number(b.fontWeight) : TEXT_BLOCK_DEFAULTS.fontWeight}`,
    `line-height:${clampFloat(b.lineHeight, 1, 3, TEXT_BLOCK_DEFAULTS.lineHeight)}`,
    `color:${safeColor(b.color, style.textColor)}`,
    `text-align:${ctx.align}`
  ];
  const background = safeColor(b.background);
  if (background)
    css.push(`background:${background};padding:16px;border-radius:10px`);
  return `<div class="mg-post-text" style="${css.join(";")};">${body}</div>`;
}
function imageBlock(block) {
  const b = block || {};
  const src = safeHref(b.url);
  if (!src)
    return "";
  const width = clampInt(b.width, 10, 100, 100);
  const radius = clampInt(b.radius, 0, 32, 8);
  const align = safeAlign(b.align, "center");
  const alt = escapeHtml$1(b.alt || "");
  const img = `<img src="${src}" alt="${alt}" loading="lazy" decoding="async" style="width:${width}%;max-width:100%;height:auto;border-radius:${radius}px;">`;
  const href2 = safeHref(b.href);
  const inner = href2 ? `<a href="${href2}" target="_blank" rel="noopener noreferrer">${img}</a>` : img;
  const caption = b.alt ? `<figcaption style="font-size:13px;color:${MUTED};margin-top:8px;">${alt}</figcaption>` : "";
  return `<figure class="mg-post-figure" style="margin:0;text-align:${align};">${inner}${caption}</figure>`;
}
function buttonBlock(block, style) {
  const b = block || {};
  const href2 = safeHref(b.href);
  const label = escapeHtml$1(String(b.label || "Read more").slice(0, 80));
  const bg = safeColor(b.background, style.accentColor);
  const color = safeColor(b.color, "#FFFFFF");
  const radius = clampInt(b.radius, 0, 40, 8);
  const align = safeAlign(b.align, "center");
  const fontSize = clampInt(b.fontSize, 10, 28, 15);
  const css = `display:inline-block;background:${bg};color:${color};font-size:${fontSize}px;font-weight:600;padding:${clampInt(b.paddingV, 4, 40, 14)}px ${clampInt(b.paddingH, 8, 80, 32)}px;border-radius:${radius}px;text-decoration:none;`;
  const inner = href2 ? `<a href="${href2}" target="_blank" rel="noopener noreferrer" style="${css}">${label}</a>` : `<span style="${css}">${label}</span>`;
  return `<p class="mg-post-cta" style="margin:0;text-align:${align};">${inner}</p>`;
}
function videoBlock(block, style) {
  const b = block || {};
  const video = parseVideoUrl(b.url);
  if (!video)
    return "";
  const width = clampInt(b.width, 10, 100, 100);
  const radius = clampInt(b.radius, 0, 32, 8);
  const align = safeAlign(b.align, "center");
  const title = escapeHtml$1(String(b.title || "").slice(0, 120));
  const watch = safeHref(video.watchUrl);
  let media;
  const embed = safeHref(video.embedUrl);
  if (embed) {
    media = `<div style="position:relative;width:${width}%;max-width:100%;margin:0 auto;padding-top:${(9 / 16 * width).toFixed(2)}%;border-radius:${radius}px;overflow:hidden;background:#000;"><iframe src="${embed}" title="${title || "Video"}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0;"></iframe></div>`;
  } else {
    const still = safeHref(b.thumbnailUrl);
    media = still ? `<a href="${watch}" target="_blank" rel="noopener noreferrer"><img src="${still}" alt="${title || "Video"}" loading="lazy" decoding="async" style="width:${width}%;max-width:100%;height:auto;border-radius:${radius}px;"></a>` : "";
  }
  const caption = `<div style="margin-top:8px;font-size:14px;"><a href="${watch}" target="_blank" rel="noopener noreferrer" style="color:${style.linkColor};font-weight:600;text-decoration:none;">&#9654;&nbsp; ${title || `Watch on ${escapeHtml$1(video.label)}`}</a></div>`;
  return `<figure class="mg-post-video" style="margin:0;text-align:${align};">${media}${caption}</figure>`;
}
function dividerBlock(block) {
  const b = block || {};
  const color = safeColor(b.color, "#E5E7EB");
  const thickness = clampInt(b.thickness, 1, 8, 1);
  const width = clampInt(b.width, 10, 100, 100);
  return `<hr class="mg-post-rule" style="width:${width}%;margin:0 auto;border:0;border-top:${thickness}px solid ${color};">`;
}
function spacerBlock(block) {
  const height = clampInt(block && block.height, 4, 120, 24);
  return `<div class="mg-post-spacer" aria-hidden="true" style="height:${height}px;"></div>`;
}
function renderPostBlocks(blocks, postStyle) {
  const style = normalizePostStyle(postStyle);
  const list = Array.isArray(blocks) ? blocks : [];
  let html = "";
  for (const block of list) {
    if (!block || typeof block !== "object")
      continue;
    let inner = "";
    switch (block.type) {
      case "text":
        inner = textBlock(block, style);
        break;
      case "image":
        inner = imageBlock(block);
        break;
      case "button":
        inner = buttonBlock(block, style);
        break;
      case "video":
        inner = videoBlock(block, style);
        break;
      case "divider":
        inner = dividerBlock(block);
        break;
      case "spacer":
        inner = spacerBlock(block);
        break;
    }
    if (inner)
      html += `<div class="mg-post-block">${inner}</div>`;
  }
  return html;
}
const STATIC_PAGES = {
  privacy: { meta: privacyMeta, heading: "Privacy Policy" },
  makemoney: { meta: makeMoneyMeta, heading: "Make Money on mindGigs" },
  info: { meta: infoMeta, heading: "Help & Guides" },
  login: { meta: loginMeta, heading: "Log in to mindGigs" }
};
const APP_SCREEN_META = { ...defaultMeta(), canonical: null, noindex: true, jsonLd: null };
const isListed = (item) => item && item.active !== false;
const LANDING_EXPERT_CAP = 24;
const POSTS_ON_PROFILE = 5;
function esc(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
const text = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
function href(...segments) {
  const clean = segments.map((s) => String(s || "").toLowerCase());
  if (clean.some((s) => !/^[a-z0-9-]+$/.test(s)))
    return null;
  return `/${clean.join("/")}`;
}
function link(url, label, attrs = "") {
  if (!url)
    return esc(label);
  return `<a href="${esc(url)}"${attrs}>${esc(label)}</a>`;
}
function rich(value) {
  const raw = String(value ?? "").trim();
  return raw ? syntaxToHtml(raw) : "";
}
function price(raw, currencySource) {
  const formatted = formatOfferPrice(raw, currencySource);
  return formatted ? `<p class="ssr-price">${esc(formatted)}</p>` : "";
}
function image(url, alt, size) {
  const safe = safeImageUrl(url);
  if (!safe || safe.includes("placeholder") || safe.includes("ui-avatars.com"))
    return "";
  return `<img src="${esc(safe)}" alt="${esc(alt)}" width="${size}" height="${size}" loading="lazy" decoding="async">`;
}
function breadcrumbs(trail) {
  const items = trail.map((c) => `<li>${c.url ? link(c.url, c.name) : `<span aria-current="page">${esc(c.name)}</span>`}</li>`);
  return `<nav class="ssr-crumbs" aria-label="Breadcrumb"><ol>${items.join("")}</ol></nav>`;
}
function expertCard(e) {
  const url = href(e.handle);
  if (!url)
    return "";
  const category = normalizeCategory(e.category);
  return `<li class="ssr-card"><a href="${esc(url)}">${image(e.imageThumb || e.image, e.name || e.handle, 64)}<strong>${esc(text(e.name) || e.handle)}</strong></a>` + (text(e.headline) ? `<p>${esc(text(e.headline))}</p>` : "") + (category ? `<p class="ssr-muted">${link(href("experts", categorySlug(category)), category)}</p>` : "") + "</li>";
}
function expertList(experts) {
  const cards = experts.map(expertCard).filter(Boolean);
  return cards.length ? `<ul class="ssr-grid">${cards.join("")}</ul>` : "";
}
function categoriesInUse(experts) {
  const counts = /* @__PURE__ */ new Map();
  for (const e of experts) {
    const c = normalizeCategory(e.category);
    if (c && EXPERT_CATEGORIES.includes(c))
      counts.set(c, (counts.get(c) || 0) + 1);
  }
  return EXPERT_CATEGORIES.filter((c) => counts.has(c)).map((c) => ({ name: c, count: counts.get(c) }));
}
function categoryLinks(experts) {
  const cats = categoriesInUse(experts);
  if (!cats.length)
    return "";
  return `<ul class="ssr-tags">${cats.map((c) => `<li>${link(href("experts", categorySlug(c.name)), `${c.name} (${c.count})`)}</li>`).join("")}</ul>`;
}
const STYLE = `<style>
.ssr{font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;max-width:1040px;margin:0 auto;padding:0 16px 48px}
.ssr a{color:#0f766e}.ssr img{border-radius:12px;object-fit:cover;max-width:100%;height:auto}
.ssr-top{display:flex;flex-wrap:wrap;gap:16px;align-items:center;padding:16px 0;border-bottom:1px solid #e2e8f0}
.ssr-top a{text-decoration:none;font-weight:600}.ssr-brand{font-size:1.25rem;margin-right:auto}
.ssr-crumbs ol{list-style:none;display:flex;flex-wrap:wrap;gap:6px;padding:0;margin:16px 0;font-size:.85rem}
.ssr-crumbs li+li:before{content:"›";margin-right:6px;color:#94a3b8}
.ssr h1{font-size:2rem;line-height:1.2;margin:16px 0 8px}.ssr h2{margin-top:32px}
.ssr-muted{color:#64748b;font-size:.9rem}.ssr-price{font-weight:700}
.ssr-grid,.ssr-items{list-style:none;padding:0;display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
.ssr-card,.ssr-items>li{border:1px solid #e2e8f0;border-radius:12px;padding:16px}
.ssr-card a{display:flex;gap:12px;align-items:center;text-decoration:none}
.ssr-tags{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.ssr-tags a{display:inline-block;padding:4px 12px;border-radius:99px;background:#f1f5f9;text-decoration:none;font-size:.85rem}
.ssr-foot{margin-top:48px;padding-top:16px;border-top:1px solid #e2e8f0;font-size:.85rem}
</style>`;
function chrome(main, experts) {
  return `<div class="ssr" data-ssr>${STYLE}<header class="ssr-top"><a class="ssr-brand" href="/">mindGigs</a><nav aria-label="Main"><a href="/experts">Experts</a> · <a href="/makemoney">Make Money</a> · <a href="/info">Help</a> · <a href="/login">Log in</a></nav></header><main>${main}</main><footer class="ssr-foot">` + (experts?.length ? `<h2>Browse experts by category</h2>${categoryLinks(experts)}` : "") + '<p><a href="/">Home</a> · <a href="/experts">All experts</a> · <a href="/makemoney">Make money</a> · <a href="/info">Help &amp; guides</a> · <a href="/privacy">Privacy</a></p></footer></div>';
}
function renderHead(meta) {
  const m = { ...defaultMeta(), jsonLd: null, ...meta };
  const url = m.canonical || `${SITE_ORIGIN}/`;
  const lines = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    m.canonical ? `<link rel="canonical" href="${esc(m.canonical)}">` : null,
    m.noindex ? '<meta name="robots" content="noindex, follow">' : null,
    `<meta property="og:type" content="${esc(m.type)}">`,
    '<meta property="og:site_name" content="mindGigs">',
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:image" content="${esc(m.image)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    '<meta property="og:locale" content="en_US">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${esc(m.image)}">`,
    // data-seo so applySeo() adopts this tag instead of appending a second.
    !m.noindex && m.jsonLd?.length ? `<script type="application/ld+json" data-seo>${serializeLd(m.jsonLd)}<\/script>` : null
  ];
  return lines.filter(Boolean).join("\n  ");
}
function landingBody(experts) {
  return '<h1>Stuck On Something? Book a Brilliant Mind</h1><p>Book a 1:1 video session with a verified expert who already solved the problem and get answers face to face.</p><p><a href="/experts">Book an Expert</a> · <a href="/makemoney">Become an Expert</a></p><p>Helping authors, experts, influencers and publishers monetize their knowledge, expertise, and audience.</p>' + (experts.length ? `<h2>Featured Experts</h2>${expertList(experts.slice(0, LANDING_EXPERT_CAP))}` : "") + (experts.length > LANDING_EXPERT_CAP ? `<p><a href="/experts">See all ${experts.length} experts</a></p>` : "") + "<h2>How it works</h2><ol><li>Pick your expert — browse verified experts and trusted specialties.</li><li>Book a session — choose a time that works for you.</li><li>Meet face to face over video and get your answer.</li></ol>";
}
function directoryBody(category, experts) {
  const listed = category ? experts.filter((e) => normalizeCategory(e.category) === category) : experts;
  const trail = [{ name: "Home", url: "/" }, ...category ? [{ name: "Experts", url: "/experts" }, { name: category }] : [{ name: "Experts" }]];
  return breadcrumbs(trail) + `<h1>${category ? `${esc(category)} Experts` : "Explore Experts"}</h1><p>${category ? esc(categoryBlurb(category) || `Book a 1:1 video session with a verified ${category} expert. Compare profiles, sessions and pricing, then book in minutes.`) : "Find and book 1-on-1 video sessions with verified experts in business, tech, finance, law, health, creative and coaching."}</p><h2>Categories</h2>${categoryLinks(experts)}<h2>${listed.length} ${listed.length === 1 ? "expert" : "experts"}</h2>` + (expertList(listed) || '<p>No experts listed in this category yet. <a href="/experts">Browse all experts</a>.</p>');
}
function itemsSection(title, items, renderItem) {
  const rendered = items.map(renderItem).filter(Boolean);
  return rendered.length ? `<section><h2>${esc(title)}</h2><ul class="ssr-items">${rendered.join("")}</ul></section>` : "";
}
function profileBody(expert, posts) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  const category = normalizeCategory(expert.category);
  const categoryUrl = category && EXPERT_CATEGORIES.includes(category) ? href("experts", categorySlug(category)) : null;
  const sessions = (expert.sessionsList || []).filter(isListed);
  const products = (expert.productsList || []).filter(isListed);
  const books = (expert.booksList || []).filter(isListed);
  const custom = (expert.customOfferingsList || []).filter(isListed);
  const highlights = (expert.highlightsList || []).filter(isListed);
  return breadcrumbs([
    { name: "Home", url: "/" },
    { name: "Experts", url: "/experts" },
    ...categoryUrl ? [{ name: category, url: categoryUrl }] : [],
    { name }
  ]) + "<article>" + image(expert.imageThumb || expert.image, name, 160) + `<h1>${esc(name)}</h1>` + (text(expert.headline) ? `<p><strong>${esc(text(expert.headline))}</strong></p>` : "") + (categoryUrl ? `<p class="ssr-muted">${link(categoryUrl, category)}</p>` : "") + (Number(expert.ratingCount) > 0 && Number(expert.ratingAvg) > 0 ? `<p class="ssr-muted">Rated ${(Math.round(Number(expert.ratingAvg) * 10) / 10).toFixed(1)} out of 5 from ${Math.round(Number(expert.ratingCount))} review${Math.round(Number(expert.ratingCount)) === 1 ? "" : "s"}</p>` : "") + (expert.bio ? `<section><h2>About ${esc(name)}</h2>${rich(expert.bio)}</section>` : "") + itemsSection("1:1 Sessions", sessions, (s) => `<li><h3>${esc(text(s.title) || `Session with ${name}`)}</h3>` + (text(s.duration) ? `<p class="ssr-muted">${esc(text(s.duration))}</p>` : "") + rich(s.desc) + price(s.price, s.currency || expert) + "</li>") + itemsSection("Books", books, (b) => {
    const title = text(b.title);
    if (!title)
      return "";
    return `<li>${image(b.coverThumb || b.coverUrl, title, 120)}<h3>${link(href(handle, bookSlugOf(b)), title)}</h3>` + (text(b.tagline) ? `<p>${esc(text(b.tagline))}</p>` : "") + price(b.price, b.currency || expert) + "</li>";
  }) + itemsSection("Products", products, (p) => text(p.title) && `<li><h3>${esc(text(p.title))}</h3>` + rich(p.description || p.desc) + price(p.price, p.currency || expert) + "</li>") + itemsSection("Custom Offerings", custom, (c) => text(c.title) && `<li><h3>${esc(text(c.title))}</h3>` + (text(c.duration) ? `<p class="ssr-muted">${esc(text(c.duration))}</p>` : "") + rich(c.desc) + price(c.price, c.currency || expert) + "</li>") + itemsSection("Highlights", highlights, (h) => {
    const title = text(h.title);
    if (!title)
      return "";
    const url = safeExternalUrl(h.link);
    return `<li>${url ? link(url, title, ' rel="nofollow noopener"') : esc(title)}</li>`;
  }) + (expert.blogEnabled && posts.length ? `<section><h2>${link(href(handle, "blog"), `${name}'s Blog`)}</h2><ul>` + posts.slice(0, POSTS_ON_PROFILE).map((p) => `<li>${link(href(handle, "blog", p.slug), text(p.title))}</li>`).join("") + "</ul></section>" : "") + "</article>";
}
function bookBody(book, expert) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  const title = text(book.title);
  const author = text(book.author) || name;
  const otherBooks = (expert.booksList || []).filter((b) => isListed(b) && text(b.title) && text(b.title) !== title);
  const websiteUrl = (() => {
    const raw = text(book.websiteUrl);
    if (!raw)
      return null;
    const abs = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return /^https?:\/\//i.test(abs) ? abs : null;
  })();
  return breadcrumbs([
    { name: "Home", url: "/" },
    { name: "Experts", url: "/experts" },
    { name, url: href(handle) },
    { name: title }
  ]) + "<article>" + image(book.coverThumb || book.coverUrl, title, 240) + `<h1>${esc(title)}</h1><p>by ${link(href(handle), author)}</p>` + (text(book.tagline) ? `<p><strong>${esc(text(book.tagline))}</strong></p>` : "") + (text(book.format) ? `<p class="ssr-muted">${esc(text(book.format))}</p>` : "") + (websiteUrl ? `<p>${link(websiteUrl, "Visit Website", ' target="_blank" rel="noopener noreferrer nofollow"')}</p>` : "") + price(book.price, book.currency || expert) + (book.overview ? `<section><h2>About this book</h2>${rich(book.overview)}</section>` : "") + `<p>${link(href(handle), `Book a 1:1 session with ${name}`)}</p></article>` + (otherBooks.length ? `<section><h2>More books by ${esc(name)}</h2><ul>${otherBooks.map((b) => `<li>${link(href(handle, bookSlugOf(b)), text(b.title))}</li>`).join("")}</ul></section>` : "");
}
function blogIndexBody(expert, posts) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  return breadcrumbs([{ name: "Home", url: "/" }, { name, url: href(handle) }, { name: "Blog" }]) + `<h1>${esc(`${name}'s Blog`)}</h1>` + (text(expert.headline) ? `<p>${esc(text(expert.headline))}</p>` : "") + (posts.length ? `<ul class="ssr-items">${posts.map((p) => `<li><h2>${link(href(handle, "blog", p.slug), text(p.title))}</h2>` + (text(p.excerpt) ? `<p>${esc(text(p.excerpt))}</p>` : "") + (p.publishedAt ? `<p class="ssr-muted"><time datetime="${esc(p.publishedAt)}">${esc(String(p.publishedAt).slice(0, 10))}</time></p>` : "") + "</li>").join("")}</ul>` : "<p>No posts published yet.</p>") + `<p>${link(href(handle), `Book a 1:1 session with ${name}`)}</p>`;
}
function blogPostBody(post, expert) {
  const handle = normalizeHandle(expert.handle);
  const name = text(expert.name) || handle;
  const title = text(post.title);
  return breadcrumbs([
    { name: "Home", url: "/" },
    { name, url: href(handle) },
    { name: "Blog", url: href(handle, "blog") },
    { name: title }
  ]) + `<article><h1>${esc(title)}</h1><p class="ssr-muted">By ${link(href(handle), name)}` + (post.publishedAt ? ` · <time datetime="${esc(post.publishedAt)}">${esc(String(post.publishedAt).slice(0, 10))}</time>` : "") + "</p>" + renderPostBlocks(post.blocks, post.style) + `</article><p>${link(href(handle, "blog"), `More from ${name}'s blog`)} · ${link(href(handle), `Book a 1:1 session with ${name}`)}</p>`;
}
function staticBody(page) {
  const meta = page.meta();
  return breadcrumbs([{ name: "Home", url: "/" }, { name: page.heading }]) + `<h1>${esc(page.heading)}</h1><p>${esc(meta.description)}</p>`;
}
function useCaseBody(entry) {
  const persona = String(entry.menuLabel || "").toLowerCase();
  const offerings = Array.isArray(entry.offerings) ? entry.offerings : [];
  const tips = Array.isArray(entry.tips) ? entry.tips : [];
  const faqs = Array.isArray(entry.faqs) ? entry.faqs : [];
  const offerHtml = offerings.length ? `<h2>What you can offer</h2><ul>` + offerings.map((o) => `<li><strong>${esc(o.title)}</strong> — ${esc(o.text)}</li>`).join("") + `</ul>` : "";
  const setupHtml = `<h2>How to get started</h2><ol><li>Create your page — claim your personal mindGigs link.</li><li>Add what you offer and set your own prices.</li><li>Set your availability so bookings land only when you want to work.</li><li>Share your link anywhere your audience already is.</li><li>Get booked and paid upfront, and keep 70%.</li></ol>`;
  const tipsHtml = tips.length ? `<h2>Tips to earn more</h2><ul>` + tips.map((t) => `<li>${esc(t)}</li>`).join("") + `</ul>` : "";
  const faqHtml = faqs.length ? `<h2>Frequently asked questions</h2>` + faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("") : "";
  return breadcrumbs([{ name: "Home", url: "/" }, { name: "Guides" }, { name: entry.menuLabel }]) + `<h1>${esc(entry.title)}</h1><p>${esc(entry.subtitle)}</p><h2>What mindGigs is for ${esc(persona)}</h2><p>${esc(entry.intro)}</p>` + offerHtml + setupHtml + `<h2>How you get paid</h2><p>${esc(entry.earn)}</p>` + tipsHtml + faqHtml + `<p>${link(SITE_ORIGIN, "Get started on mindGigs")}</p>`;
}
function notFoundBody() {
  return '<h1>Page not found</h1><p>There is no expert or page at this address. It may have been renamed.</p><p><a href="/experts">Browse all experts</a> · <a href="/">Go to the homepage</a></p>';
}
async function prerenderPath(rawPath, store) {
  const parts = String(rawPath || "").split("?")[0].split("#")[0].split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const first = (parts[0] || "").toLowerCase();
  if (!parts.length) {
    const experts2 = await store.listExperts();
    return { status: 200, head: renderHead(defaultMeta()), body: chrome(landingBody(experts2), experts2) };
  }
  if (first === "experts") {
    const experts2 = await store.listExperts();
    const category = parts[1] ? categoryFromSlug(parts[1]) : null;
    return {
      status: 200,
      head: renderHead(directoryMeta(category, category ? experts2.filter((e) => normalizeCategory(e.category) === category) : experts2)),
      body: chrome(directoryBody(category, experts2), experts2)
    };
  }
  if (parts.length === 1 && STATIC_PAGES[first]) {
    const page = STATIC_PAGES[first];
    const experts2 = await store.listExperts();
    return { status: 200, head: renderHead(page.meta()), body: chrome(staticBody(page), experts2) };
  }
  if (first === "use-cases") {
    const slug = (parts[1] || "").toLowerCase();
    if (!slug) {
      return { status: 200, head: renderHead(useCaseMeta(null, null)), body: "" };
    }
    const entry = useCaseBySlug(slug);
    if (!entry) {
      const experts3 = await store.listExperts();
      return { status: 404, head: renderHead(noindexMeta("Page not found")), body: chrome(notFoundBody(), experts3) };
    }
    const experts2 = await store.listExperts();
    return { status: 200, head: renderHead(useCaseMeta(entry, slug)), body: chrome(useCaseBody(entry), experts2) };
  }
  const handle = normalizeHandle(parts[0]);
  if (!handle || RESERVED_HANDLES.has(handle)) {
    return { status: 200, head: renderHead(APP_SCREEN_META), body: "" };
  }
  const found = await store.findExpert(handle);
  if (!found || found.state === "missing") {
    const experts2 = await store.listExperts();
    return { status: 404, head: renderHead(noindexMeta("Page not found")), body: chrome(notFoundBody(), experts2) };
  }
  if (found.state !== "public") {
    return { status: 200, head: renderHead(APP_SCREEN_META), body: "" };
  }
  const expert = { ...found.expert, handle: normalizeHandle(found.expert.handle) || handle };
  const experts = await store.listExperts();
  const second = (parts[1] || "").toLowerCase();
  if (second === "blog") {
    if (expert.blogEnabled) {
      const postSlug = (parts[2] || "").toLowerCase();
      const post = postSlug ? await store.findPost(handle, postSlug) : null;
      if (post) {
        return {
          status: 200,
          head: renderHead(blogPostMeta(post, expert, postSlug)),
          body: chrome(blogPostBody(post, expert), experts)
        };
      }
      const posts2 = await store.listPosts(handle);
      return { status: 200, head: renderHead(blogMeta(expert)), body: chrome(blogIndexBody(expert, posts2), experts) };
    }
  } else if (second) {
    const book = (expert.booksList || []).find((b) => isListed(b) && bookSlugMatches(b, second));
    if (book) {
      return {
        status: 200,
        head: renderHead(bookMeta(book, expert, bookSlugOf(book))),
        body: chrome(bookBody(book, expert), experts)
      };
    }
  }
  const posts = expert.blogEnabled ? await store.listPosts(handle) : [];
  return { status: 200, head: renderHead(expertMeta(expert)), body: chrome(profileBody(expert, posts), experts) };
}
const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
function urlEntry(loc, lastmod) {
  return `  <url>
    <loc>${xmlEsc(loc)}</loc>${lastmod ? `
    <lastmod>${xmlEsc(lastmod)}</lastmod>` : ""}
  </url>`;
}
function renderSitemap(experts, postsByHandle) {
  const entries = [
    urlEntry(`${SITE_ORIGIN}/`),
    urlEntry(`${SITE_ORIGIN}/experts`),
    urlEntry(`${SITE_ORIGIN}/makemoney`),
    urlEntry(`${SITE_ORIGIN}/info`),
    urlEntry(`${SITE_ORIGIN}/privacy`),
    urlEntry(`${SITE_ORIGIN}/login`),
    ...USE_CASES.map((uc) => urlEntry(`${SITE_ORIGIN}/use-cases/${uc.slug}`)),
    ...categoriesInUse(experts).map((c) => urlEntry(`${SITE_ORIGIN}/experts/${categorySlug(c.name)}`))
  ];
  const sorted = [...experts].sort((a, b) => String(a.handle || "").localeCompare(String(b.handle || "")));
  for (const e of sorted) {
    const handle = normalizeHandle(e.handle);
    if (!handle || RESERVED_HANDLES.has(handle))
      continue;
    entries.push(urlEntry(`${SITE_ORIGIN}/${handle}`));
    const posts = e.blogEnabled ? postsByHandle.get(handle) || [] : [];
    if (posts.length) {
      entries.push(urlEntry(`${SITE_ORIGIN}/${handle}/blog`));
      for (const p of posts) {
        if (!/^[a-z0-9-]+$/.test(String(p.slug || "")))
          continue;
        entries.push(urlEntry(`${SITE_ORIGIN}/${handle}/blog/${p.slug}`, String(p.updatedAt || p.publishedAt || "").slice(0, 10) || null));
      }
    }
    for (const b of e.booksList || []) {
      if (!isListed(b))
        continue;
      const slug = bookSlugOf(b);
      if (slug)
        entries.push(urlEntry(`${SITE_ORIGIN}/${handle}/${slug}`));
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    "</urlset>",
    ""
  ].join("\n");
}
exports.esc = esc;
exports.prerenderPath = prerenderPath;
exports.renderHead = renderHead;
exports.renderSitemap = renderSitemap;
