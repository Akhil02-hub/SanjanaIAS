/* SanjanaIAS — single-file application.
   Sections:
     1. Illustrations (inline SVG data URIs)
     2. Seed data (news, sources, syllabus, questions)
     3. Utilities
     4. Storage
     5. RSS / Classifier / Dedupe / Relevance (also used by the collector under Node)
     6. Search engine
     7. Renderers (card, listRow, chips)
     8. Article renderer
     9. Tutor, Revision
    10. Page functions
    11. Shell wiring + router + boot
    12. Exports (for the Node collector)                                         */
(function (root) {
    'use strict';

    var SUPABASE_URL = 'https://lbcxwmyppnmnezyxyvon.supabase.co';
    var SUPABASE_ANON_KEY = 'sb_publishable_8acY7UihRJ2tSpW3zmFDUA_n24G5Ayq';
    var supabaseClient = null;
    if (typeof supabase !== 'undefined' && supabase.createClient) {
        supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: {
                persistSession: true,      // Saves the login to localStorage
                autoRefreshToken: true,    // Keeps the login alive in the background
                detectSessionInUrl: true   // Handles magic links (if used later)
            }
        });
    }

    if (typeof window !== 'undefined') {
        window.sanjanaSupabase = supabaseClient;
    }
    var SI_AUTH = {
        user: null,
        ready: false,
        listeners: [],

        onChange: function (fn) { SI_AUTH.listeners.push(fn); },
        _emit: function () { SI_AUTH.listeners.forEach(function (f) { try { f(SI_AUTH.user); } catch (e) { } }); },

        init: async function () {
            if (!supabaseClient) { SI_AUTH.ready = true; return null; }
            try {
                var s = await supabaseClient.auth.getSession();
                SI_AUTH.user = (s && s.data && s.data.session) ? s.data.session.user : null;
                supabaseClient.auth.onAuthStateChange(function (_event, session) {
                    SI_AUTH.user = session ? session.user : null;
                    SI_AUTH._emit();
                });
            } catch (e) { /* offline */ }
            SI_AUTH.ready = true;
            return SI_AUTH.user;
        },

        username: function () {
            if (!SI_AUTH.user) return null;
            var email = SI_AUTH.user.email || '';
            var m = email.match(/^(.*)@sanjana\.local$/);
            if (m) return m[1];
            return email.split('@')[0] || 'User';
        },

        signUp: async function (username, password, sq, sa) {
            if (!supabaseClient) return { error: 'Auth is not configured.' };
            if (username.length < 3) return { error: 'Username must be at least 3 characters.' };
            if (password.length < 8) return { error: 'Password must be at least 8 characters.' };
            if (!sq || !sa) return { error: 'Security question and answer are required.' };

            var email = username.includes('@') ? username.toLowerCase() : username.toLowerCase() + '@sanjana.local';
            var r = await supabaseClient.auth.signUp({ email: email, password: password });
            if (r.error) return { error: 'Could not create account. Try a different username.' };

            var sess = await supabaseClient.auth.getSession();
            if (!sess.data.session) {
                var lr = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
                if (lr.error) return { error: 'Account created, but please log in.' };
            }
            var pr = await supabaseClient.rpc('create_profile', {
                p_username: username.toLowerCase(),
                p_sq: sq,
                p_sa: sa
            });
            if (pr.error) return { error: 'Account created, but profile setup failed. Contact admin.' };
            SI_AUTH.user = (await supabaseClient.auth.getSession()).data.session.user;
            try {
                localStorage.removeItem('sanjana.guest_quiz');
                localStorage.removeItem('sanjana.guest_tutor');
                localStorage.removeItem('sanjana.notes');
                localStorage.removeItem('sanjana.missed');
                localStorage.removeItem('sanjana.quiz');
            } catch (e) { }
            SI_AUTH._emit();
            return { ok: true };
        },

        signIn: async function (username, password) {
            if (!supabaseClient) return { error: 'Auth is not configured.' };
            var email = username.includes('@') ? username.toLowerCase() : username.toLowerCase() + '@sanjana.local';
            var r = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
            if (r.error) return { error: 'Username or password is incorrect.' };
            SI_AUTH.user = r.data.user;
            try {
                localStorage.removeItem('sanjana.guest_quiz');
                localStorage.removeItem('sanjana.guest_tutor');
                localStorage.removeItem('sanjana.notes');
                localStorage.removeItem('sanjana.missed');
                localStorage.removeItem('sanjana.quiz');
            } catch (e) { }
            SI_AUTH._emit();
            return { ok: true };
        },

        signOut: async function () {
            if (supabaseClient) await supabaseClient.auth.signOut();
            SI_AUTH.user = null;
            SI_AUTH._emit();
        },

        getSecurityQuestion: async function (username) {
            if (!supabaseClient) return null;
            var r = await supabaseClient.rpc('get_security_question', { p_username: username.toLowerCase() });
            return r.error ? null : r.data;
        },

        verifyAnswer: async function (username, answer) {
            if (!supabaseClient) return false;
            var r = await supabaseClient.rpc('verify_security_answer', { p_username: username.toLowerCase(), p_answer: answer });
            return !r.error && r.data === true;
        },

        resetPassword: async function (username, answer, newPassword) {
            if (!supabaseClient) return { error: 'Auth is not configured.' };
            if (newPassword.length < 8) return { error: 'Password must be at least 8 characters.' };
            var r = await supabaseClient.functions.invoke('reset-password', {
                body: { username: username.toLowerCase(), answer: answer, new_password: newPassword }
            });
            if (r.error || !r.data || !r.data.ok) return { error: 'Reset failed. Check your answer.' };
            return { ok: true };
        }
    };

    /* ============================================================
       1. Illustrations
       ============================================================ */
    function svgData(label, color) {
        var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">' +
            '<rect width="800" height="450" fill="' + color + '"/>' +
            '<text x="400" y="238" text-anchor="middle" fill="#ffffff" font-family="Georgia,serif" ' +
            'font-size="34" letter-spacing="10">' + label + '</text></svg>';
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
    }
    var ILLUSTRATIONS = {
        world: [svgData('WORLD', '#1e3a8a'), svgData('WORLD', '#1e40af'), svgData('WORLD', '#0f172a')],
        india: [svgData('INDIA', '#065f46'), svgData('INDIA', '#047857'), svgData('INDIA', '#064e3b')],
        telangana: [svgData('TELANGANA', '#7c2d12'), svgData('TELANGANA', '#9a3412'), svgData('TELANGANA', '#451a03')],
        default: [svgData('SANJANAIAS', '#0e1a33'), svgData('SANJANAIAS', '#1e293b')]
    };

    function getFallbackImage(region, id) {
        var arr = ILLUSTRATIONS[region] || ILLUSTRATIONS.default;
        var hash = 0;
        if (id) {
            for (var i = 0; i < id.length; i++) hash = id.charCodeAt(i) + ((hash << 5) - hash);
        }
        var img = arr[Math.abs(hash) % arr.length];
        return typeof img === 'string' ? img : img[0];
    }

    /* ============================================================
       2. Seed data
       ============================================================ */
    var SEED_NEWS = {
        updated: null,
        health: { checked: 0, failed: 0 },
        topics: []
    };

    var SEED_SOURCES = {
        sources: [
            { id: 'un-news', name: 'UN News', level: 'primary', region: 'world', feed: 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', enabled: true },
            { id: 'un-geneva', name: 'UN Geneva', level: 'primary', region: 'world', feed: 'https://www.ungeneva.org/en/news-media/rss', enabled: false },
            { id: 'who', name: 'WHO', level: 'primary', region: 'world', feed: 'https://www.who.int/rss-feeds/news-english.xml', enabled: false },
            { id: 'world-bank', name: 'World Bank', level: 'primary', region: 'world', feed: 'https://www.worldbank.org/en/news/rss', enabled: false },
            { id: 'imf', name: 'IMF', level: 'primary', region: 'world', feed: 'https://www.imf.org/en/News/RSS', enabled: false },
            { id: 'pib', name: 'PIB', level: 'primary', region: 'india', feed: 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', enabled: true },
            { id: 'rbi', name: 'RBI', level: 'primary', region: 'india', feed: 'https://rbi.org.in/pressreleases_rss.xml', enabled: true },
            { id: 'bbc-world', name: 'BBC News — World', level: 'reporting', region: 'world', feed: 'https://feeds.bbci.co.uk/news/world/rss.xml', enabled: true },
            { id: 'guardian-world', name: 'The Guardian — World', level: 'reporting', region: 'world', feed: 'https://www.theguardian.com/world/rss', enabled: false },
            { id: 'ie-world', name: 'Indian Express — World', level: 'reporting', region: 'world', feed: 'https://indianexpress.com/section/world/feed/', enabled: false },
            { id: 'ie-india', name: 'Indian Express — India', level: 'reporting', region: 'india', feed: 'https://indianexpress.com/section/india/feed/', enabled: true },
            { id: 'ie-hyderabad', name: 'Indian Express — Hyderabad', level: 'reporting', region: 'telangana', feed: 'https://indianexpress.com/section/cities/hyderabad/feed/', enabled: true },
            { id: 'hindu-national', name: 'The Hindu — National', level: 'reporting', region: 'india', feed: 'https://www.thehindu.com/news/national/feeder/default.rss', enabled: true },
            { id: 'hindu-international', name: 'The Hindu — International', level: 'reporting', region: 'world', feed: 'https://www.thehindu.com/news/international/feeder/default.rss', enabled: true },
            { id: 'prs-india', name: 'PRS India', level: 'primary', region: 'india', feed: 'https://prsindia.org/rss', enabled: true },
            { id: 'mea', name: 'MEA India', level: 'primary', region: 'india', feed: 'https://www.mea.gov.in/press-releases.htm?rss=1', enabled: true },
            { id: 'toi-india', name: 'Times of India — India', level: 'reporting', region: 'india', feed: 'https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms', enabled: true },
            { id: 'hindu-telangana', name: 'The Hindu — Telangana', level: 'reporting', region: 'telangana', feed: 'https://www.thehindu.com/news/national/telangana/feeder/default.rss', enabled: true },
            { id: 'siasat', name: 'The Siasat Daily — Telangana', level: 'reporting', region: 'telangana', feed: 'https://www.siasat.com/category/telangana/feed/', enabled: true }
        ]
    };

    var SEED_SYLLABUS = {
        papers: [
            {
                code: 'GS I', name: 'Heritage, History, Geography and Society', areas: [
                    'Indian culture — art forms, literature and architecture',
                    'Modern Indian history and the freedom struggle',
                    'Post-independence consolidation and reorganisation',
                    'World history and major social/economic developments',
                    'Indian society — diversity, social empowerment, communalism, regionalism, secularism',
                    'Physical geography of the world and India',
                    'Distribution of key natural resources',
                    'Urbanisation, poverty and developmental issues',
                    'Effects of globalisation on Indian society'
                ]
            },
            {
                code: 'GS II', name: 'Governance, Constitution, Polity, Social Justice, IR', areas: [
                    'Indian Constitution — historical underpinnings, features, amendments, basic structure',
                    'Fundamental rights, directive principles and fundamental duties',
                    'Federal structure and devolution of powers',
                    'Separation of powers and dispute redressal mechanisms',
                    'Parliament, state legislatures, executive and judiciary',
                    'Government policies, interventions and welfare schemes',
                    'Statutory, regulatory and quasi-judicial bodies',
                    'Governance, transparency and accountability',
                    'Poverty, health, education and vulnerable sections',
                    'India and its neighbourhood relations',
                    'Bilateral, regional and global groupings and agreements',
                    'Important international institutions, agencies and fora'
                ]
            },
            {
                code: 'GS III', name: 'Technology, Economic Development, Environment, Security', areas: [
                    'Indian economy — growth, development and employment',
                    'Inclusive growth and issues arising from it',
                    'Government budgeting and fiscal policy',
                    'Banking, monetary policy and financial markets',
                    'Agriculture, MSP, irrigation and food processing',
                    'Infrastructure — energy, ports, roads, airports, railways',
                    'Investment models and industrial policy',
                    'Science and technology — developments and applications',
                    'Conservation, environmental pollution and degradation',
                    'Climate change and disaster management',
                    'Internal security, cyber security and border management',
                    'Role of external state and non-state actors in security'
                ]
            },
            {
                code: 'GS IV', name: 'Ethics, Integrity and Aptitude', areas: [
                    'Ethics and human interface — essence, determinants and consequences',
                    'Attitude, aptitude and foundational values for civil service',
                    'Emotional intelligence and its application',
                    'Contributions of moral thinkers and philosophers',
                    'Public and private administration — ethics and accountability',
                    'Probity in governance and corruption',
                    'Case studies on ethical dilemmas in public administration'
                ]
            },
            {
                code: 'Prelims', name: 'Objective Examination — GS Paper I and CSAT Paper II', areas: [
                    'Current events of national and international importance',
                    'Indian history, art and culture',
                    'Indian and world geography',
                    'Indian polity and governance',
                    'Economic and social development',
                    'Environmental ecology, biodiversity and climate change',
                    'General science',
                    'CSAT — comprehension, logical reasoning and basic numeracy'
                ]
            }
        ]
    };

    var SEED_QUESTIONS = {
        prelims: [
            {
                id: 'p1', topicId: 'world-climate-finance-goal', paper: 'GS III',
                question: 'With reference to the Green Climate Fund, consider the following statements: 1) It was established under the Kyoto Protocol. 2) Its headquarters is in Songdo, South Korea. 3) It funds both mitigation and adaptation projects. Which is/are correct?',
                options: ['1 and 2 only', '2 and 3 only', '1 and 3 only', '1, 2 and 3'], answer: 1,
                explanation: 'The Green Climate Fund was established under the UNFCCC, not the Kyoto Protocol — the Adaptation Fund belongs to the Kyoto Protocol. GCF is headquartered in Songdo and funds both mitigation and adaptation.'
            },
            {
                id: 'p2', topicId: 'world-unsc-reform', paper: 'GS II',
                question: 'The \'veto\' in the UN Security Council is best described as:',
                options: ['A power expressly granted by Article 27(3) to negative any resolution', 'The requirement of a concurring vote of all permanent members on non-procedural matters', 'A rule that requires unanimity among all fifteen members', 'A power exercisable only on matters of admission of new members'], answer: 1,
                explanation: 'The word \'veto\' does not appear in the Charter. It is a consequence of the Article 27(3) requirement that decisions on non-procedural matters carry the concurring votes of all permanent members.'
            },
            {
                id: 'p3', topicId: 'world-ai-governance-framework', paper: 'GS III',
                question: 'Which of the following best explains the term \'frontier model\' in AI governance discussions?',
                options: ['Any model trained on national language corpora', 'A model whose scale and generality create significant dual-use risk', 'A model restricted to public-sector use', 'A model that has passed a statutory safety audit'], answer: 1,
                explanation: 'Frontier models are distinguished mainly by scale of compute and generality of capability, which is why regulation tends to trigger above a compute threshold.'
            },
            {
                id: 'p4', topicId: 'india-rbi-mpc-stance', paper: 'GS III',
                question: 'Consider the following about the Monetary Policy Committee: 1) It has six members. 2) The Governor has a casting vote in case of a tie. 3) It was constituted under the RBI Act, 1934 as amended. Which is/are correct?',
                options: ['1 and 2 only', '2 and 3 only', '1 and 3 only', '1, 2 and 3'], answer: 3,
                explanation: 'All three are correct. The MPC has six members (three from RBI, three appointed by the Central Government), the Governor casts the deciding vote, and the framework was created by amending the RBI Act, 1934.'
            },
            {
                id: 'p5', topicId: 'india-green-hydrogen-progress', paper: 'GS III',
                question: 'Green hydrogen is produced primarily by:',
                options: ['Steam methane reforming without carbon capture', 'Electrolysis of water using renewable electricity', 'Coal gasification with carbon capture', 'Partial oxidation of heavy petroleum residues'], answer: 1,
                explanation: 'Green hydrogen uses electrolysis powered by renewable electricity. Steam methane reforming produces grey hydrogen; adding carbon capture yields blue hydrogen.'
            },
            {
                id: 'p6', topicId: 'india-right-to-shelter', paper: 'GS II',
                question: 'The right to shelter in India is best understood as:',
                options: ['An express fundamental right under Article 19', 'A right read into Article 21 as part of the right to life with dignity', 'A fundamental duty under Article 51A', 'A statutory right created by the Municipalities Act'], answer: 1,
                explanation: 'It is a judicially recognised component of Article 21 — the right to life and personal liberty read to include dignity, and through it, adequate shelter. It is not expressly enumerated.'
            },
            {
                id: 'p7', topicId: 'telangana-kaleshwaram-water', paper: 'GS II',
                question: 'With reference to inter-state river water disputes in India: 1) Water is a state subject. 2) Inter-state rivers fall under Entry 56 of the Union List. 3) Tribunals are constituted under the Inter-State River Water Disputes Act, 1956. Which is/are correct?',
                options: ['1 and 2 only', '2 and 3 only', '1 and 3 only', '1, 2 and 3'], answer: 3,
                explanation: 'All three are correct. Entry 17 of the State List covers water, Entry 56 of the Union List covers regulation of inter-state rivers, and tribunals are set up under the 1956 Act.'
            },
            {
                id: 'p8', topicId: 'telangana-ai-city-ecosystem', paper: 'GS III',
                question: 'Data centres are best described as which kind of infrastructure in resource terms?',
                options: ['Low-power, water-neutral facilities', 'High-power facilities with significant cooling water demand', 'Facilities that consume no grid electricity', 'Facilities that require no land beyond the building footprint'], answer: 1,
                explanation: 'Data centres are power-intensive, and a large share of that power and water goes into cooling — which is why siting debates focus on grid and groundwater capacity.'
            },
            {
                id: 'p9', topicId: 'telangana-caste-survey-policy', paper: 'GS II',
                question: 'Which of the following is correct about caste enumeration in India\'s decennial census?',
                options: ['Caste-wise data has been published in every census since 1951', 'Caste-wise population tables have not been published since 1931', 'Caste enumeration is prohibited by the Constitution', 'Only Scheduled Castes and Scheduled Tribes are ever counted'], answer: 1,
                explanation: 'Caste-wise population tables have not been published since the 1931 census, apart from SC/ST counts. This is why state-level caste surveys became the main route to quantified deprivation data.'
            },
            {
                id: 'p10', topicId: 'world-climate-finance-goal', paper: 'GS III',
                question: 'The principle of \'common but differentiated responsibilities\' is associated with:',
                options: ['The Kyoto Protocol only', 'The UNFCCC and subsequent climate agreements', 'The Montreal Protocol', 'The Basel Convention'], answer: 1,
                explanation: 'CBDR is a founding principle of the UNFCCC (1992) and is carried into subsequent agreements, shaping how obligations are distributed between developed and developing countries.'
            },
            {
                id: 'p11', topicId: 'world-unsc-reform', paper: 'GS II',
                question: 'The Ezulwini Consensus is associated with:',
                options: ['The African common position on UN Security Council reform', 'A climate finance mechanism for small island states', 'A trade facilitation agreement at the WTO', 'A nuclear non-proliferation framework'], answer: 0,
                explanation: 'The Ezulwini Consensus sets out Africa\'s common position on UN reform, including two permanent seats with veto power for the continent.'
            },
            {
                id: 'p12', topicId: 'india-rbi-mpc-stance', paper: 'GS III',
                question: 'The Consumer Price Index used as the nominal anchor for India\'s inflation target is compiled by:',
                options: ['The Reserve Bank of India', 'The National Statistical Office under MoSPI', 'NITI Aayog', 'The Ministry of Finance'], answer: 1,
                explanation: 'CPI is compiled by the National Statistical Office, which functions under the Ministry of Statistics and Programme Implementation. The RBI targets it but does not compile it.'
            }
        ],
        mains: [
            {
                id: 'm1', topicId: 'world-climate-finance-goal', paper: 'GS III', marks: 15,
                question: 'Discuss the significance of climate finance for developing countries. How far does the shift from headline pledges to measurable, accessible flows address their concerns?',
                checklist: ['Defined climate finance and its sources', 'Explained the adaptation vs mitigation imbalance', 'Discussed grant vs loan distinction', 'Referenced a specific institution or fund', 'Concluded with an actionable reform suggestion'],
                approach: {
                    intro: 'Define climate finance as flows that support mitigation and adaptation, and locate it within the UNFCCC\'s equity architecture.',
                    body: ['Scale and predictability: why headline pledges underperform the actual need', 'Quality of finance: grants versus loans and the debt-stress risk for vulnerable economies', 'Adaptation deficit: why mitigation-heavy portfolios leave the most exposed states underfunded', 'Access barriers: accreditation procedures, co-financing requirements and direct access'],
                    conclusion: 'Link finance quality to the credibility of the multilateral climate regime, and recommend a defined grant floor with common reporting standards.'
                }
            },
            {
                id: 'm2', topicId: 'world-unsc-reform', paper: 'GS II', marks: 15,
                question: '“The demand for UN Security Council reform is a demand for legitimacy, not merely representation.” Critically examine.',
                checklist: ['Explained the Council\'s composition', 'Discussed the Charter amendment procedure', 'Cited the G4 and Ezulwini positions', 'Addressed the veto question', 'Balanced representation with effectiveness'],
                approach: {
                    intro: 'Frame the Council\'s 1945 composition against present-day power distribution.',
                    body: ['Representation argument: regions and populations currently unrepresented in permanent membership', 'Legitimacy argument: decisions that bind all members without consent of most of them', 'Institutional constraint: Article 108 amendment procedure and P5 ratification', 'Competing regional claims that complicate a single expansion formula', 'Effectiveness question: would expansion make the Council slower?'],
                    conclusion: 'Argue for text-based negotiation and an intermediate model, and link reform to the UN\'s wider credibility.'
                }
            },
            {
                id: 'm3', topicId: 'world-ai-governance-framework', paper: 'GS III', marks: 15,
                question: 'Examine the case for binding regulation of frontier AI models. What safeguards are needed to ensure that such regulation does not entrench existing technological advantage?',
                checklist: ['Defined frontier models', 'Discussed dual-use risk', 'Addressed regulatory divergence', 'Raised the Global South equity concern', 'Proposed a specific safeguard'],
                approach: {
                    intro: 'Define frontier models by scale and generality, and note the shift from voluntary commitments to statutory duties.',
                    body: ['Risk case: biosecurity, cyber offence and information integrity', 'Why voluntarism failed: incomparable evaluations and no enforcement', 'Compliance cost as a barrier to entry for smaller developers', 'Compute concentration and its geopolitical consequences', 'Safeguards: tiered obligations, public compute, harmonised standards, mutual recognition'],
                    conclusion: 'Regulation should be risk-proportionate and internationally interoperable so that safety does not become a euphemism for market closure.'
                }
            },
            {
                id: 'm4', topicId: 'india-rbi-mpc-stance', paper: 'GS III', marks: 15,
                question: '“Monetary policy is a blunt instrument against supply-side inflation.” Discuss in the context of India\'s inflation-targeting framework.',
                checklist: ['Explained the inflation-targeting framework', 'Distinguished demand-pull from cost-push inflation', 'Discussed transmission', 'Mentioned food inflation', 'Suggested supply-side complements'],
                approach: {
                    intro: 'Set out the statutory framework: CPI anchor, target band and the MPC\'s mandate.',
                    body: ['Why interest rates act on demand rather than supply', 'Food and fuel shocks as persistent sources of headline volatility', 'Transmission gaps through bank lending and non-bank channels', 'Coordination with fiscal policy and supply-side management', 'Communication as a policy tool'],
                    conclusion: 'Monetary policy remains necessary for anchoring expectations, but it must be complemented by supply-side reform.'
                }
            },
            {
                id: 'm5', topicId: 'india-green-hydrogen-progress', paper: 'GS III', marks: 15,
                question: 'Evaluate the National Green Hydrogen Mission\'s progress. Why does off-take certainty matter as much as production capacity?',
                checklist: ['Described the mission\'s two tracks', 'Discussed levelised cost', 'Addressed off-take and demand aggregation', 'Mentioned water and land constraints', 'Linked to NDCs and industrial decarbonisation'],
                approach: {
                    intro: 'Summarise the mission\'s objective and its two-track incentive design.',
                    body: ['Cost drivers: renewable power price and electrolyser utilisation', 'The missing demand side: why capacity without contracts idles', 'Hard-to-abate sectors as anchor buyers', 'Water and land as siting constraints', 'Export market opportunities and carbon-intensity pricing'],
                    conclusion: 'Recommend blending mandates with sunset clauses and cluster-based demand aggregation.'
                }
            },
            {
                id: 'm6', topicId: 'india-right-to-shelter', paper: 'GS II', marks: 15,
                question: 'Trace the judicial recognition of the right to shelter in India. What institutional gaps prevent its realisation at the municipal level?',
                checklist: ['Cited Article 21', 'Traced the dignity–shelter link', 'Identified municipal capacity gaps', 'Discussed eviction practices', 'Proposed a concrete institutional fix'],
                approach: {
                    intro: 'Locate the right to shelter within the expansive interpretation of Article 21.',
                    body: ['Evolution from livelihood to dignity to shelter', 'The gap between judicial recognition and statutory duty', 'Municipal finance and planning capacity', 'Data gaps on hidden homelessness', 'Eviction practice and the absence of mandatory prior assessment'],
                    conclusion: 'Recommend statutory shelter-capacity audits and timelines before displacement.'
                }
            },
            {
                id: 'm7', topicId: 'telangana-kaleshwaram-water', paper: 'GS II', marks: 15,
                question: 'Large lift irrigation projects solve a geographic problem but create a fiscal and ecological one. Examine with reference to the Godavari basin.',
                checklist: ['Explained the geographic rationale for lift irrigation', 'Discussed energy cost', 'Addressed inter-state allocation', 'Raised ecological concerns', 'Proposed a basin-level planning approach'],
                approach: {
                    intro: 'Explain why upland command areas require lifting, and what that implies physically.',
                    body: ['Energy intensity of multi-stage pumping', 'Fiscal implications for state budgets', 'Inter-state allocation framework under the 1956 Act', 'Ecological flows and river health', 'Groundwater recharge and conjunctive use as complements'],
                    conclusion: 'Argue for transparent flow accounting and basin-level planning over project-by-project optimisation.'
                }
            },
            {
                id: 'm8', topicId: 'telangana-ai-city-ecosystem', paper: 'GS III', marks: 15,
                question: '“Competing for data-centre investment is not the same as building an AI economy.” Discuss with reference to Hyderabad\'s technology ecosystem.',
                checklist: ['Distinguished infrastructure from capability', 'Discussed skilling', 'Mentioned resource constraints', 'Raised the risk of low-value work', 'Proposed a policy alternative'],
                approach: {
                    intro: 'Describe Hyderabad\'s transition from IT services towards AI and data infrastructure.',
                    body: ['Data centres as capital-intensive but low-employment infrastructure', 'The skills mismatch in applied AI', 'Power and water constraints', 'Risk of incentive competition producing stranded assets', 'Alternative: research funding, curriculum reform and green infrastructure standards'],
                    conclusion: 'Shift from subsidy competition to capability building, with measurable skilling outcomes.'
                }
            },
            {
                id: 'm9', topicId: 'telangana-caste-survey-policy', paper: 'GS II', marks: 15,
                question: 'State-level caste surveys raise both governance and constitutional questions. Discuss.',
                checklist: ['Explained the data gap since 1931', 'Distinguished welfare targeting from reservation', 'Discussed the 50 per cent ceiling', 'Addressed methodology and data quality', 'Proposed a legal and administrative way forward'],
                approach: {
                    intro: 'Locate the survey in the long gap in published caste-wise census data.',
                    body: ['Welfare targeting: Article 15(4) and 16(4) as enabling provisions', 'Reservation: the Indra Sawhney ceiling and later exceptions', 'Methodology risks: self-reporting, enumerator bias, category contestation', 'Federal dimension: states acting where the census does not', 'Transparency and independent validation as trust-building measures'],
                    conclusion: 'Argue that data quality and legal clarity together determine whether quantified social justice is achievable.'
                }
            }
        ]
    };

    // Seed questions are kept intact

    function generateDynamicQuestions(t) {
        var pub = t.gsPapers && t.gsPapers.length ? t.gsPapers[0] : 'GS II';
        var cat = t.category || 'General Studies';
        /* Prefer the 3-point summary so quiz copy matches the rest of the app. */
        var sum = (typeof SI_SUMMARY !== 'undefined' && SI_SUMMARY && SI_SUMMARY.points(t).length)
            ? SI_SUMMARY.points(t).join(' ')
            : (t.summary || t.title);
        var reg = t.region === 'india' ? 'India' : t.region === 'telangana' ? 'Telangana' : 'World affairs';

        // 25% probability for each option
        var safeTitle = esc(t.title);
        var safeCat = esc(cat);
        var safeReg = esc(reg);
        var rand = 0;
        if (t.id) {
            var hash = 0;
            for (var i = 0; i < t.id.length; i++) hash = t.id.charCodeAt(i) + ((hash << 5) - hash);
            rand = Math.abs(hash) % 4;
        }
        var opt1 = (rand === 0 || rand === 2) ? 'It is categorised under ' + safeCat + '.' : 'It is NOT categorised under ' + safeCat + '.';
        var opt2 = (rand === 1 || rand === 2) ? 'It is associated with ' + safeReg + '.' : 'It is NOT associated with ' + safeReg + '.';
        var explanations = [
            'Statement 1 is correct, but statement 2 is incorrect. ' + sum,
            'Statement 1 is incorrect, but statement 2 is correct. ' + sum,
            'Both statements are correct. ' + sum,
            'Both statements are incorrect. ' + sum
        ];

        return {
            prelims: {
                id: 'p-' + t.id, topicId: t.id, paper: pub,
                question: 'With reference to "' + t.title + '", consider the following statements:\n1) ' + opt1 + '\n2) ' + opt2 + '\nWhich of the statements given above is/are correct?',
                options: ['1 only', '2 only', 'Both 1 and 2', 'Neither 1 nor 2'],
                answer: rand,
                explanation: explanations[rand]
            },
            mains: {
                id: 'm-' + t.id, topicId: t.id, paper: pub, marks: 15,
                question: 'Critically examine the significance of: "' + t.title + '" in the context of ' + cat + '. (15 Marks)',
                checklist: ['Defined the core issue', 'Contextualized it within ' + cat, 'Highlighted the implications', 'Provided a way forward'],
                approach: {
                    intro: 'Introduce the topic: ' + t.title,
                    body: ['Context: ' + sum, 'Implications: ' + (t.whyItMatters || 'Analyze the broader impact.'), 'Challenges / Way forward: Suggest policy measures.'],
                    conclusion: 'Summarise the key takeaways.'
                }
            }
        };
    }

    /* ============================================================
       3. Utilities
       ============================================================ */
    function $(sel, rootEl) { return (rootEl || document).querySelector(sel); }
    function $$(sel, rootEl) { return Array.prototype.slice.call((rootEl || document).querySelectorAll(sel)); }
    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function stripHtml(s) {
        if (!s) return '';
        var txt = String(s)
            .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/g, ' ')
            .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
            .trim();

        // Decode numeric HTML entities like &#8377; (Rupee symbol)
        return txt.replace(/&#(\d+);/g, function (match, dec) {
            return String.fromCharCode(dec);
        });
    }
    // Fix Timezone: Get local YYYY-MM-DD
    function getTodayLocal() {
        return new Date().toLocaleDateString('en-CA');
    }
    function getWeekAgoLocal() {
        return new Date(Date.now() - 7 * 86400000).toLocaleDateString('en-CA');
    }
    function getLocalDateStr(iso) {
        if (!iso) return '';
        if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
        var d = new Date(iso);
        if (isNaN(d)) return '';
        return d.toLocaleDateString('en-CA');
    }
    /* The freshest date actually present in the feed (YYYY-MM-DD).
       The collector runs on a schedule, so "today" can legitimately be empty for
       a few hours. Every date-framed page falls back to this instead of showing
       a dead end. */
    function getLatestTopicDate() {
        var latest = '';
        allTopics().forEach(function (t) {
            var p = getLocalDateStr(t.published), u = getLocalDateStr(t.updated);
            if (p > latest) latest = p;
            if (u > latest) latest = u;
        });
        return latest;
    }
    /* What "today" should mean for the UI: today if we have anything for it,
       otherwise the most recent date with content (never in the future). */
    function getEffectiveToday() {
        var today = getTodayLocal();
        var latest = getLatestTopicDate();
        return (latest && latest < today) ? latest : today;
    }
    function isStaleDay() {
        var today = getTodayLocal();
        var latest = getLatestTopicDate();
        return !!latest && latest < today;
    }
    function fmtDate(iso) {
        if (!iso) return '—';
        var d = new Date(iso);
        if (isNaN(d)) return '—';
        return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
    }
    function fmtDateTime(iso) {
        if (!iso) return '—';
        var d = new Date(iso);
        if (isNaN(d)) return '—';
        return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }) + ', ' +
            d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    }
    function fmtRelative(iso) {
        var d = new Date(iso); if (isNaN(d)) return '';
        var diff = (Date.now() - d.getTime()) / 3600000;
        if (diff < 1) return 'just now';
        if (diff < 24) return Math.round(diff) + 'h ago';
        if (diff < 168) return Math.round(diff / 24) + 'd ago';
        return fmtDate(iso);
    }
    /* Format a millisecond timestamp defensively. `new Date(ms).toISOString()`
       throws RangeError on invalid input, which used to crash whole pages when
       a stored attempt/note lacked a timestamp. */
    function fmtFromMs(ms) {
        var d = new Date(Number(ms));
        return isNaN(d.getTime()) ? '—' : fmtDate(d.toISOString());
    }
    function safeDecode(s) {
        try { return decodeURIComponent(s); } catch (e) { return String(s == null ? '' : s); }
    }
    /* localStorage throws in Safari private mode, disabled-storage and some
       embedded webviews. Every access goes through these two helpers. */
    function lsGet(key, fallback) {
        try { var v = localStorage.getItem(key); return v == null ? fallback : v; } catch (e) { return fallback; }
    }
    function lsSet(key, val) {
        try { localStorage.setItem(key, val); return true; } catch (e) { return false; }
    }
    function lsRemove(key) {
        try { localStorage.removeItem(key); } catch (e) { }
    }
    /* ---- Streak maths (pure, unit-testable) -------------------------
       `days` is an array of local YYYY-MM-DD strings. Both helpers tolerate
       duplicates, unsorted input and malformed entries. */
    function _dayMs(day) {
        var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
        if (!m) return NaN;
        return Date.UTC(+m[1], +m[2] - 1, +m[3]);
    }
    function computeStreak(days) {
        var set = {};
        (days || []).forEach(function (d) {
            var ms = _dayMs(d);
            if (!isNaN(ms)) set[d] = ms;
        });
        var keys = Object.keys(set);
        if (!keys.length) return 0;
        var todayMs = _dayMs(getTodayLocal());
        var oneDay = 86400000;
        // Allow the streak to still count if the last activity was yesterday.
        var cursor = set[getTodayLocal()] === undefined ? todayMs - oneDay : todayMs;
        var streak = 0;
        while (true) {
            var d = new Date(cursor);
            var key = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
            if (set[key] === undefined) break;
            streak++;
            cursor -= oneDay;
        }
        return streak;
    }
    function computeBestStreak(days) {
        var stamps = [];
        (days || []).forEach(function (d) { var ms = _dayMs(d); if (!isNaN(ms)) stamps.push(ms); });
        stamps = Array.from(new Set(stamps)).sort(function (a, b) { return a - b; });
        if (!stamps.length) return 0;
        var best = 1, run = 1;
        for (var i = 1; i < stamps.length; i++) {
            if (stamps[i] - stamps[i - 1] === 86400000) run++;
            else run = 1;
            if (run > best) best = run;
        }
        return best;
    }
    function truncate(s, n) {
        s = String(s || '');
        return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
    }
    function shuffle(a) {
        var arr = a.slice();
        for (var i = arr.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
        }
        return arr;
    }
    function toast(msg) {
        var el = $('.toast');
        if (!el) {
            el = document.createElement('div');
            el.className = 'toast';
            el.setAttribute('role', 'status');
            el.setAttribute('aria-live', 'polite');
            document.body.appendChild(el);
        }
        el.textContent = msg;
        requestAnimationFrame(function () { el.classList.add('show'); });
        clearTimeout(el._t);
        el._t = setTimeout(function () { el.classList.remove('show'); }, 2200);
    }
    /* Lightweight canvas confetti. No dependencies; respects reduced-motion
       and silently does nothing when canvas/RAF is unavailable (jsdom, old
       browsers). Auto-removes the canvas when the burst finishes. */
    function confettiBurst(duration) {
        try {
            if (typeof window === 'undefined' || !window.requestAnimationFrame) return;
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            var canvas = document.createElement('canvas');
            canvas.className = 'confetti-canvas';
            canvas.setAttribute('aria-hidden', 'true');
            document.body.appendChild(canvas);
            var ctx = canvas.getContext && canvas.getContext('2d');
            if (!ctx) { canvas.remove(); return; }
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            function size() {
                canvas.width = window.innerWidth * dpr;
                canvas.height = window.innerHeight * dpr;
                canvas.style.width = window.innerWidth + 'px';
                canvas.style.height = window.innerHeight + 'px';
            }
            size();
            var colors = ['#2563eb', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6', '#ec4899'];
            var pieces = [];
            for (var i = 0; i < 120; i++) {
                pieces.push({
                    x: Math.random() * canvas.width,
                    y: Math.random() * -canvas.height * 0.5,
                    w: (6 + Math.random() * 6) * dpr,
                    h: (8 + Math.random() * 8) * dpr,
                    vy: (1.6 + Math.random() * 2.6) * dpr,
                    vx: (Math.random() - 0.5) * 1.4 * dpr,
                    rot: Math.random() * Math.PI,
                    vr: (Math.random() - 0.5) * 0.2,
                    color: colors[Math.floor(Math.random() * colors.length)]
                });
            }
            var end = Date.now() + (duration || 1400);
            function frame() {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                var alive = 0;
                pieces.forEach(function (p) {
                    p.x += p.vx; p.y += p.vy; p.rot += p.vr;
                    if (p.y > canvas.height * 1.1) { p.y = -20; p.vy = 1.6 * dpr; }
                    if (Date.now() < end) alive++;
                    ctx.save();
                    ctx.translate(p.x, p.y);
                    ctx.rotate(p.rot);
                    ctx.fillStyle = p.color;
                    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                    ctx.restore();
                });
                if (Date.now() < end) window.requestAnimationFrame(frame);
                else canvas.remove();
            }
            window.requestAnimationFrame(frame);
        } catch (e) { /* decorative only — never break the page */ }
    }
    function topicImage(t) {
        if (t.image) return t.image;
        return getFallbackImage(t.region, t.id);
    }

    /* ============================================================
       4. Storage
       ============================================================ */
    var PREFIX = 'sanjana.';
    function storeGet(key, fallback) {
        try { var raw = localStorage.getItem(PREFIX + key); return raw ? JSON.parse(raw) : fallback; }
        catch (e) { return fallback; }
    }
    function storeSet(key, value) {
        try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { }
    }
    var _mem = {
        bookmarks: [],
        read: {},
        notes: {},
        missed: {},
        mains: {},
        quiz: { attempts: [], best: 0 },
        days: []
    };

    function _getGuestCount(key) {
        try { return parseInt(localStorage.getItem('sanjana.guest_' + key) || '0', 10); } catch (e) { return 0; }
    }
    function _incGuestCount(key) {
        try { localStorage.setItem('sanjana.guest_' + key, _getGuestCount(key) + 1); } catch (e) { }
    }
    function _requireLogin(action) {
        if (SI_AUTH.user) return true;
        if (typeof window._openAuthModal === 'function') {
            window._openAuthModal('Please log in to ' + (action || 'continue') + '.');
        }
        return false;
    }

    function _cloud(table) { return supabaseClient ? supabaseClient.from(table) : null; }

    function _safeWrite(promise) {
        if (!promise) return;
        promise.then(function (r) {
            if (r && r.error) {
                toast('Save failed. Please check your connection.');
                console.error('DB Write Error:', r.error);
            }
        }).catch(function (e) {
            toast('Network error. Changes not saved.');
            console.error('DB Network Error:', e);
        });
    }

    async function _loadUserData() {
        if (!SI_AUTH.user || !supabaseClient) {
            _mem = {
                bookmarks: [],
                read: storeGet('read', {}),
                notes: storeGet('notes', {}),
                missed: storeGet('missed', {}),
                mains: {},
                quiz: storeGet('quiz', { attempts: [], best: 0 }),
                /* Guests keep a local streak so progress survives without an account. */
                days: storeGet('days', [])
            };
            return;
        }
        var uid = SI_AUTH.user.id;
        try {
            var [bm, notes, mains, rev, prog] = await Promise.all([
                supabaseClient.from('bookmarks').select('topic_slug').eq('user_id', uid),
                supabaseClient.from('notes').select('topic_slug,text,updated_at').eq('user_id', uid),
                supabaseClient.from('mains_drafts').select('question_id,text,checklist,updated_at').eq('user_id', uid),
                supabaseClient.from('revision_entries').select('item_id,type,created_at').eq('user_id', uid),
                supabaseClient.from('progress').select('quiz_attempts,active_days').eq('user_id', uid).maybeSingle()
            ]);
            _mem.bookmarks = (bm.data || []).map(function (r) { return r.topic_slug; });
            _mem.notes = {};
            (notes.data || []).forEach(function (r) { _mem.notes[r.topic_slug] = { text: r.text, at: new Date(r.updated_at).getTime() }; });
            _mem.mains = {};
            (mains.data || []).forEach(function (r) { _mem.mains[r.question_id] = Object.assign({ text: r.text, at: new Date(r.updated_at).getTime() }, r.checklist || {}); });
            _mem.read = {};
            _mem.missed = {};
            (rev.data || []).forEach(function (r) {
                var ts = new Date(r.created_at).getTime();
                if (r.type === 'read') _mem.read[r.item_id] = ts;
                if (r.type === 'missed') _mem.missed[r.item_id] = ts;
            });
            _mem.quiz = {
                attempts: (prog.data && prog.data.quiz_attempts) || [],
                best: ((prog.data && prog.data.quiz_attempts) || []).reduce(function (b, a) {
                    var s = Number(a && a.score);
                    return isNaN(s) ? b : Math.max(b, s);
                }, 0)
            };
            _mem.days = (prog.data && prog.data.active_days) || [];
        } catch (e) { console.warn('loadUserData failed', e); }
    }

    var SI_STORE = {
        bookmarks: function () { return _mem.bookmarks.slice(); },
        isBookmarked: function (id) { return _mem.bookmarks.indexOf(id) > -1; },
        toggleBookmark: function (id) {
            if (!_requireLogin('bookmark')) return false;
            var i = _mem.bookmarks.indexOf(id);
            var on;
            if (i > -1) {
                _mem.bookmarks.splice(i, 1); on = false;
                _safeWrite(_cloud('bookmarks').delete().eq('user_id', SI_AUTH.user.id).eq('topic_slug', id));
            } else {
                _mem.bookmarks.push(id); on = true;
                _safeWrite(_cloud('bookmarks').upsert({ user_id: SI_AUTH.user.id, topic_slug: id }));
            }
            return on;
        },
        deleteBookmark: function (id) {
            if (!SI_AUTH.user) return;
            _mem.bookmarks = _mem.bookmarks.filter(function (x) { return x !== id; });
            _safeWrite(_cloud('bookmarks').delete().eq('user_id', SI_AUTH.user.id).eq('topic_slug', id));
        },

        read: function () { return Object.assign({}, _mem.read); },
        markRead: function (id) {
            if (_mem.read[id]) return;
            _mem.read[id] = Date.now();
            if (!SI_AUTH.user || !supabaseClient) {
                // Guests: keep reads and the streak locally so Progress works
                // without an account. No login prompt — this is silent.
                storeSet('read', _mem.read);
                SI_STORE.touchDay();
                return;
            }
            _safeWrite(_cloud('revision_entries').insert({ user_id: SI_AUTH.user.id, item_id: id, type: 'read' }));
        },

        notes: function () { return Object.assign({}, _mem.notes); },
        saveNote: function (id, text) {
            _mem.notes[id] = { text: text, at: Date.now() };
            storeSet('notes', _mem.notes);
            if (!SI_AUTH.user) return; // Save locally for guests, no prompt
            _safeWrite(_cloud('notes').upsert({ user_id: SI_AUTH.user.id, topic_slug: id, text: text, updated_at: new Date().toISOString() }));
        },
        deleteNote: function (id) {
            delete _mem.notes[id];
            if (!SI_AUTH.user) {
                storeSet('notes', _mem.notes);
                return;
            }
            _safeWrite(_cloud('notes').delete().eq('user_id', SI_AUTH.user.id).eq('topic_slug', id));
        },

        missed: function () { return Object.assign({}, _mem.missed); },
        addMissed: function (id) {
            if (!_mem.missed[id]) { _mem.missed[id] = Date.now(); storeSet('missed', _mem.missed); }
            if (!SI_AUTH.user) return; // Save locally for guests, don't prompt
            _safeWrite(_cloud('revision_entries').insert({ user_id: SI_AUTH.user.id, item_id: id, type: 'missed' }));
        },
        removeMissed: function (id) {
            delete _mem.missed[id];
            if (!SI_AUTH.user) {
                storeSet('missed', _mem.missed);
                return;
            }
            _safeWrite(_cloud('revision_entries').delete().eq('user_id', SI_AUTH.user.id).eq('item_id', id).eq('type', 'missed'));
        },

        mains: function () { return Object.assign({}, _mem.mains); },
        saveMains: function (id, patch) {
            if (!_requireLogin('save drafts')) return false;
            _mem.mains[id] = Object.assign({}, _mem.mains[id], patch, { at: Date.now() });
            var checklist = {};
            Object.keys(_mem.mains[id]).forEach(function (k) { if (k.indexOf('c') === 0) checklist[k] = _mem.mains[id][k]; });
            _safeWrite(_cloud('mains_drafts').upsert({
                user_id: SI_AUTH.user.id, question_id: id,
                text: _mem.mains[id].text || '', checklist: checklist,
                updated_at: new Date().toISOString()
            }));
            return true;
        },
        deleteMains: function (id) {
            if (!SI_AUTH.user) return;
            delete _mem.mains[id];
            _safeWrite(_cloud('mains_drafts').delete().eq('user_id', SI_AUTH.user.id).eq('question_id', id));
        },

        quiz: function () { return _mem.quiz; },
        saveQuiz: function (attempt) {
            attempt = attempt || {};
            var score = Number(attempt.score);
            if (isNaN(score)) score = 0;
            var total = Number(attempt.total);
            if (isNaN(total)) total = 0;
            var clean = { at: attempt.at || Date.now(), score: score, total: total, answers: attempt.answers || [] };
            _mem.quiz.attempts = (_mem.quiz.attempts || []).concat(clean).slice(-50);
            _mem.quiz.best = Math.max(_mem.quiz.best || 0, score);
            storeSet('quiz', _mem.quiz);
            if (!SI_AUTH.user) { SI_STORE.touchDay(); return; }
            _safeWrite(_cloud('progress').upsert({ user_id: SI_AUTH.user.id, quiz_attempts: _mem.quiz.attempts, active_days: _mem.days }));
            SI_STORE.touchDay();
        },

        days: function () { return _mem.days.slice(); },
        /* Mark today as active. Guests persist locally; signed-in users sync. */
        touchDay: function () {
            var today = getTodayLocal();
            if (_mem.days.indexOf(today) > -1) return false;
            _mem.days.push(today);
            _mem.days.sort();
            if (!SI_AUTH.user || !supabaseClient) {
                storeSet('days', _mem.days);
                return true;
            }
            _safeWrite(_cloud('progress').upsert({ user_id: SI_AUTH.user.id, quiz_attempts: _mem.quiz.attempts, active_days: _mem.days }));
            return true;
        },
        /* Consecutive-day streak ending today (or yesterday if today is not
           yet active, so the streak doesn't visually reset before studying). */
        streak: function () {
            return computeStreak(_mem.days);
        },
        /* Longest run of consecutive active days ever. */
        bestStreak: function () {
            return computeBestStreak(_mem.days);
        },

        cleanup: function () { return { bookmarks: _mem.bookmarks.length }; },

        reset: async function () {
            _mem = { bookmarks: [], read: {}, notes: {}, missed: {}, mains: {}, quiz: { attempts: [], best: 0 }, days: [] };
            if (!SI_AUTH.user) {
                storeSet('notes', {});
                storeSet('missed', {});
                storeSet('quiz', { attempts: [], best: 0 });
                storeSet('read', {});
                storeSet('days', []);
                lsRemove('sanjana.guest_quiz');
                lsRemove('sanjana.guest_tutor');
                return;
            }
            await Promise.all([
                _cloud('bookmarks').delete().eq('user_id', SI_AUTH.user.id),
                _cloud('notes').delete().eq('user_id', SI_AUTH.user.id),
                _cloud('mains_drafts').delete().eq('user_id', SI_AUTH.user.id),
                _cloud('revision_entries').delete().eq('user_id', SI_AUTH.user.id),
                _cloud('progress').delete().eq('user_id', SI_AUTH.user.id)
            ]);
            _mem = { bookmarks: [], read: {}, notes: {}, missed: {}, mains: {}, quiz: { attempts: [], best: 0 }, days: [] };
        }
    };

    /* ============================================================
       5. RSS / Classifier / Dedupe / Relevance (also Node-usable)
       ============================================================ */
    var SI_RSS = (function () {
        function decode(s) {
            return String(s || '')
                .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
                .replace(/&lt;/g, '<').replace(/&gt;/g, '>') // Unescape first
                .replace(/<[^>]+>/g, ' ') // Then strip tags
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
                .replace(/&hellip;/g, '…').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
                .replace(/\s+/g, ' ').trim();
        }
        function firstDate(str) {
            var d = new Date(str);
            return isNaN(d) ? null : d.toISOString();
        }
        function parseWithDOM(xmlText) {
            if (typeof DOMParser === 'undefined') return [];
            var doc = new DOMParser().parseFromString(xmlText, 'text/xml');
            if (doc.querySelector('parsererror')) return [];
            var nodes = Array.prototype.slice.call(doc.querySelectorAll('item, entry'));
            return nodes.map(function (node) {
                function pick(sel) { var el = node.querySelector(sel); return el ? (el.textContent || '').trim() : ''; }
                var linkEl = node.querySelector('link');
                var link = (linkEl && (linkEl.getAttribute('href') || linkEl.textContent)) || pick('guid');
                return {
                    title: decode(pick('title')),
                    link: (link || '').trim(),
                    description: decode(pick('description') || pick('summary') || pick('content')),
                    published: firstDate(pick('pubDate') || pick('published') || pick('updated')),
                    image: (node.querySelector('enclosure') && node.querySelector('enclosure').getAttribute('url')) ||
                        (node.querySelector('media\\:content') && node.querySelector('media\\:content').getAttribute('url')) || ''
                };
            }).filter(function (i) { return i.title && i.link; });
        }
        function parseWithRegex(xmlText) {
            var blocks = xmlText.match(/<(item|entry)[\s\S]*?<\/\1>/gi) || [];
            return blocks.map(function (block) {
                function tag(name) {
                    var m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>', 'i'));
                    return m ? m[1] : '';
                }
                function attr(name, a) {
                    var m = block.match(new RegExp('<' + name + '[^>]*' + a + '="([^"]+)"', 'i'));
                    return m ? m[1] : '';
                }
                var link = attr('link', 'href') || decode(tag('link')) || decode(tag('guid'));
                return {
                    title: decode(tag('title')),
                    link: link,
                    description: decode(tag('description') || tag('summary') || tag('content')),
                    published: firstDate(decode(tag('pubDate') || tag('published') || tag('updated'))),
                    image: attr('media:content', 'url') || attr('enclosure', 'url') || ''
                };
            }).filter(function (i) { return i.title && i.link; });
        }
        return {
            decode: decode,
            parse: function (xmlText) {
                var out = parseWithDOM(xmlText);
                return out.length ? out : parseWithRegex(xmlText);
            }
        };
    })();

    var SI_CLASSIFY = (function () {
        var RULES = [
            { paper: 'GS I', category: 'Geography', words: ['river', 'monsoon', 'glacier', 'earthquake', 'cyclone', 'delta', 'plateau', 'forest cover', 'urbanisation', 'migration', 'tribe', 'heritage', 'culture', 'festival'] },
            { paper: 'GS I', category: 'History', words: ['ancient', 'medieval', 'colonial', 'freedom movement', 'inscription', 'excavation', 'archaeolog'] },
            { paper: 'GS II', category: 'Polity', words: ['parliament', 'bill', 'constitution', 'amendment', 'supreme court', 'high court', 'judgment', 'governor', 'election commission', 'panchayat', 'fundamental right', 'article 21'] },
            { paper: 'GS II', category: 'Governance', words: ['scheme', 'policy', 'ministry', 'cabinet', 'governance', 'welfare', 'subsidy', 'mission', 'committee report', 'cag'] },
            { paper: 'GS II', category: 'International Relations', words: ['bilateral', 'treaty', 'summit', 'united nations', 'unsc', 'g20', 'brics', 'wto', 'imf', 'world bank', 'who', 'diplomatic', 'foreign minister', 'sanctions', 'border talks'] },
            { paper: 'GS III', category: 'Economy', words: ['rbi', 'inflation', 'repo rate', 'gdp', 'fiscal', 'budget', 'tax', 'gst', 'banking', 'npa', 'msme', 'trade deficit', 'fdi', 'capital market'] },
            { paper: 'GS III', category: 'Environment', words: ['climate', 'cop', 'emission', 'biodiversity', 'pollution', 'wildlife', 'tiger', 'wetland', 'unfccc', 'green hydrogen', 'solar', 'renewable', 'conservation'] },
            { paper: 'GS III', category: 'Science & Technology', words: ['isro', 'drdo', 'satellite', 'launch vehicle', 'artificial intelligence', 'semiconductor', 'biotech', 'genome', 'quantum', 'nuclear'] },
            { paper: 'GS III', category: 'Security', words: ['defence', 'army', 'navy', 'air force', 'terror', 'cyber security', 'border', 'insurgency', 'drone', 'missile'] },
            { paper: 'GS III', category: 'Agriculture', words: ['farmer', 'crop', 'irrigation', 'msp', 'fertiliser', 'kharif', 'rabi', 'agriculture'] },
            { paper: 'GS IV', category: 'Ethics', words: ['ethics', 'integrity', 'probity', 'conflict of interest', 'corruption', 'accountability'] }
        ];
        var TELANGANA = ['telangana', 'hyderabad', 'warangal', 'karimnagar', 'nizamabad', 'khammam', 'nalgonda',
            'medak', 'adilabad', 'mahbubnagar', 'rangareddy', 'siddipet', 'kaleshwaram', 'godavari', 'musi',
            'charminar', 'secunderabad', 'telugu', 'golconda', 'nagarjuna sagar', 'srisailam', 'revanth reddy', 'brs', 'trs'];
        var INDIA = ['india', 'indian', 'parliament', 'lok sabha', 'rajya sabha', 'supreme court of india',
            'rbi', 'pib', 'isro', 'upsc', 'delhi', 'mumbai', 'kolkata', 'chennai', 'bengaluru', 'union government',
            'niti aayog', 'election commission of india'];
        function hits(text, words) {
            var t = text.toLowerCase();
            return words.filter(function (w) { return t.indexOf(w) > -1; });
        }
        return {
            RULES: RULES,
            classify: function (input, defaultRegion) {
                var text = [input.title, input.description, input.summary].filter(Boolean).join(' ');
                var tel = hits(text, TELANGANA);
                var ind = hits(text, INDIA);
                var region = 'world';
                if (tel.length >= 2 && tel.length >= ind.length) region = 'telangana';
                else if (ind.length >= 2) region = 'india';
                else if (defaultRegion) region = defaultRegion;
                var regions = [region];
                if (region !== 'world' && hits(text, ['united nations', 'unsc', 'g20', 'wto', 'imf', 'world bank', 'bilateral', 'treaty']).length) {
                    regions.push('world');
                }
                var matched = [];
                var papers = {};
                var category = 'General Studies';
                RULES.forEach(function (rule) {
                    var found = hits(text, rule.words);
                    if (found.length >= 2 || (found.length === 1 && rule.words[0] === found[0])) {
                        papers[rule.paper] = true;
                        matched.push({ category: rule.category, keywords: found });
                        if (category === 'General Studies') category = rule.category;
                    }
                });
                return {
                    region: region,
                    regions: regions,
                    category: category,
                    gsPapers: Object.keys(papers),
                    tags: matched.slice(0, 4).map(function (m) { return m.category; }),
                    matched: matched
                };
            }
        };
    })();

    var SI_DEDUPE = (function () {
        var STOP = {};
        'a an the and or of for to in on at by with from as is are was were be been this that these those it its will would says said new after before over under into about india indian govt government today update latest news report'.split(' ').forEach(function (w) { STOP[w] = true; });
        function normalizeTitle(title) {
            return String(title || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
        }
        function tokens(title) {
            return normalizeTitle(title).split(' ').filter(function (w) { return w.length > 2 && !STOP[w]; });
        }
        function jaccard(a, b) {
            var A = new Set(a), B = new Set(b);
            if (!A.size || !B.size) return 0;
            var inter = 0;
            A.forEach(function (x) { if (B.has(x)) inter++; });
            return inter / (A.size + B.size - inter);
        }
        function canonicalUrl(url) {
            try {
                var u = new URL(url);
                ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'fbclid'].forEach(function (p) { u.searchParams.delete(p); });
                return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, '').toLowerCase();
            } catch (e) { return String(url || '').toLowerCase(); }
        }
        function similarity(a, b) {
            var ta = tokens(a.title), tb = tokens(b.title);
            var titleScore = jaccard(ta, tb);
            var descScore = jaccard(tokens(a.description || ''), tokens(b.description || ''));
            var sameDay = a.published && b.published && String(a.published).slice(0, 10) === String(b.published).slice(0, 10);
            return (titleScore * 0.7) + (descScore * 0.3) + (sameDay ? 0.05 : 0);
        }
        function isDuplicate(a, b, threshold) {
            var t = typeof threshold === 'number' ? threshold : 0.55;
            if (!a || !b) return false;
            if (a.link && b.link && canonicalUrl(a.link) === canonicalUrl(b.link)) return true;
            if (normalizeTitle(a.title) === normalizeTitle(b.title)) return true;
            return similarity(a, b) >= t;
        }
        function group(items, threshold) {
            var groups = [];
            items.forEach(function (item) {
                var found = groups.filter(function (g) { return isDuplicate(g.lead, item, threshold); })[0];
                if (found) found.items.push(item);
                else groups.push({ lead: item, items: [item] });
            });
            return groups;
        }
        return { normalizeTitle: normalizeTitle, tokens: tokens, jaccard: jaccard, similarity: similarity, isDuplicate: isDuplicate, group: group, canonicalUrl: canonicalUrl };
    })();

    var SI_RELEVANCE = (function () {
        var WEIGHTS = { syllabusMatch: 30, nationalSignificance: 15, indiaImpact: 15, constitutionalLegal: 12, economicConsequence: 10, environmentSocial: 10, longTerm: 8, examRecurrence: 10 };
        var SIGNALS = {
            constitutionalLegal: ['supreme court', 'high court', 'judgment', 'article', 'amendment', 'act ', 'bill', 'constitution', 'tribunal'],
            economicConsequence: ['rbi', 'inflation', 'gdp', 'budget', 'fiscal', 'trade', 'gst', 'investment', 'employment', 'tariff'],
            environmentSocial: ['climate', 'emission', 'biodiversity', 'pollution', 'health', 'education', 'welfare', 'poverty', 'women', 'caste'],
            longTerm: ['policy', 'mission', 'framework', 'reform', 'strategy', 'agreement', 'treaty', 'target 20'],
            examRecurrence: ['international relations', 'polity', 'economy', 'environment', 'science and technology', 'security'],
            nationalSignificance: ['parliament', 'president', 'prime minister', 'cabinet', 'election commission', 'niti aayog', 'union budget'],
            indiaImpact: ['india', 'indian', 'new delhi', 'rupee', 'domestic']
        };
        var EXCLUDE = ['celebrity', 'box office', 'film review', 'cricket score', 'entertainment', 'horoscope', 'viral video'];
        function has(text, words) { return words.some(function (w) { return text.indexOf(w) > -1; }); }
        return {
            score: function (topic) {
                var text = [topic.title, topic.summary, topic.description, (topic.tags || []).join(' ')].filter(Boolean).join(' ').toLowerCase();
                if (has(text, EXCLUDE)) return { score: 5, reasons: ['Matches an excluded category.'], excluded: true };
                var reasons = [], total = 0;
                if ((topic.gsPapers || []).length) { total += WEIGHTS.syllabusMatch; reasons.push('Maps to ' + topic.gsPapers.join(', ') + '.'); }
                Object.keys(SIGNALS).forEach(function (key) {
                    if (has(text, SIGNALS[key])) { total += WEIGHTS[key]; reasons.push('Signals ' + key.replace(/([A-Z])/g, ' $1').toLowerCase() + '.'); }
                });
                var value = Math.max(5, Math.min(100, Math.round(total * 100 / 110)));
                if (!reasons.length) reasons.push('Generic coverage with no clear syllabus anchor.');
                return { score: value, reasons: reasons, excluded: false };
            },
            WEIGHTS: WEIGHTS, EXCLUDE: EXCLUDE
        };
    })();

    /* ============================================================
       6. State + Search
       ============================================================ */

    /* ============================================================
       5b. Summary points — 3 points, 6–9 words each
       ============================================================
       Every current affair is summarised as exactly three short points,
       each strictly 6–9 words:
         1. What happened  — extracted from the headline/description text
         2. Why it matters — from editorial whyItMatters, else the
                             relevance signals the classifier detected
         3. Exam takeaway  — the actionable revision / mains angle
       Point 1 is real extracted text; points 2–3 are composed from the
       item's own metadata (signals, category, GS papers, region) so they
       never invent facts. An editor-supplied `summaryPoints: [..]` array
       always wins, which lets curated items override the generated text.
    ------------------------------------------------------------ */
    var SI_SUMMARY = (function () {
        var MIN = 6, MAX = 9;

        function stripHtml(s) {
            return String(s == null ? '' : s).replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
                .replace(/&#\d+;/g, '').replace(/&[a-z]+;/g, '').replace(/\s+/g, ' ').trim();
        }
        /* Decode numeric/named entities properly (’ ‘ ₹) before tokenising. */
        function decodeEntities(s) {
            return String(s == null ? '' : s)
                .replace(/&#x([0-9a-f]+);/gi, function (m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ' '; } })
                .replace(/&#(\d+);/g, function (m, d) { try { return String.fromCodePoint(parseInt(d, 10)); } catch (e) { return ' '; } })
                .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
                .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
                .replace(/&[a-z]+;/g, ' ');
        }
        function words(s) { return String(s == null ? '' : s).trim().split(/\s+/).filter(Boolean); }
        function wc(s) { return words(s).length; }
        function hash(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0; return Math.abs(h); }

        var TRAIL = { a: 1, an: 1, the: 1, of: 1, in: 1, on: 1, at: 1, to: 1, for: 1, with: 1, by: 1, from: 1, and: 1, or: 1, but: 1, that: 1, which: 1, as: 1, into: 1, over: 1, after: 1, amid: 1, under: 1, against: 1, about: 1, its: 1, their: 1, his: 1, her: 1, this: 1, these: 1, those: 1, is: 1, are: 1, was: 1, were: 1, be: 1, been: 1, will: 1, would: 1, has: 1, have: 1, had: 1, said: 1, says: 1, while: 1, when: 1, who: 1, during: 1, since: 1, between: 1, among: 1, through: 1, than: 1, then: 1, also: 1, including: 1, like: 1, per: 1 };
        var BREAK = { on: 1, in: 1, against: 1, for: 1, over: 1, after: 1, amid: 1, with: 1, from: 1, by: 1, as: 1, at: 1, to: 1, into: 1, about: 1, following: 1, citing: 1, saying: 1, stating: 1, demanding: 1, seeking: 1, calling: 1, terming: 1, across: 1, during: 1, under: 1, between: 1, among: 1, through: 1, near: 1, before: 1, since: 1, while: 1, when: 1, which: 1, that: 1, who: 1 };
        /* Common abbreviations whose trailing period must not end a sentence. */
        var ABBR = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Col|Gen|Lt|Capt|Smt|Shri|No|vs|etc|Inc|Ltd|Co|Corp|Govt|Dept|Min|Sec|Dist|Ave|Rd|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|[A-Z])\.)\s*$/;

        function isJunk(s) {
            s = String(s || '');
            if (!s.trim()) return true;
            if (/&#\d+;?|&#x[0-9a-f]+;?/i.test(s)) return true;
            if ((s.match(/[^\w\s.,;:'’"()\-₹%]/g) || []).length > 3) return true;
            if (/^\s*(Sr No|Crore\)|for an aggregate)/i.test(s)) return true;
            if (!/[a-z]{3}/.test(s)) return true;
            return false;
        }
        /* A clause that ends on a verb usually lost its object when it was cut:
           "…tobacco farmers bat" / "…order allowing jailed MP Amritpal". */
        var DANGLING_VERB = { bat: 1, bats: 1, get: 1, gets: 1, want: 1, wants: 1, make: 1, makes: 1, take: 1, takes: 1, give: 1, gives: 1, keep: 1, keeps: 1, see: 1, sees: 1, hold: 1, holds: 1, put: 1, puts: 1, set: 1, sets: 1, seek: 1, seeks: 1, call: 1, calls: 1, urge: 1, urges: 1, ask: 1, asks: 1, plan: 1, plans: 1, aim: 1, aims: 1, face: 1, faces: 1, need: 1, needs: 1, use: 1, uses: 1, find: 1, finds: 1, keep: 1, begin: 1, begins: 1, try: 1, tries: 1, move: 1, moves: 1, push: 1, pushes: 1, draw: 1, draws: 1, bring: 1, brings: 1, play: 1, plays: 1, hit: 1, hits: 1, win: 1, wins: 1, lose: 1, loses: 1, cut: 1, cuts: 1, pay: 1, pays: 1, add: 1, adds: 1, open: 1, opens: 1, close: 1, closes: 1, start: 1, starts: 1, end: 1, ends: 1, allow: 1, allows: 1, allowing: 1, beat: 1, beats: 1, lead: 1, leads: 1, join: 1, joins: 1, lead: 1, order: 1, gets: 1, using: 1 };
        /* Split a clause on , ; : — – but never inside a number ("2,000 MW",
           "1,20,000 crore") or a decimal ("1.5%"). */
        function splitClauses(s) {
            var K = '\u0001';
            var guarded = String(s || '')
                .replace(/(\d),(\d)/g, '$1' + K + '$2')
                .replace(/(\d),(\d)/g, '$1' + K + '$2');
            return guarded.split(/\s*[,;:—–]\s*/).map(function (c) {
                return cleanEnd(c.replace(new RegExp(K, 'g'), ','));
            }).filter(Boolean);
        }
        function cleanEnd(s) {
            s = String(s || '').replace(/^[\s"“”'‘’]+|[\s"“”'‘’.,;:—–-]+$/g, '');
            var w = words(s);
            while (w.length) {
                var last = w[w.length - 1].toLowerCase().replace(/[^a-z’']/g, '');
                if (TRAIL[last]) { w.pop(); continue; }
                break;
            }
            while (w.length && /['’]$/.test(w[w.length - 1])) w.pop();
            var out = w.join(' ').replace(/[,;:—–-]+$/, '').trim();
            return out;
        }
        /* True when a clause ends mid-phrase on a verb/participle. */
        function danglingEnd(s) {
            var w = words(s);
            if (!w.length) return true;
            var last = w[w.length - 1].toLowerCase().replace(/[^a-z]/g, '');
            return !!DANGLING_VERB[last];
        }
        function balanced(s) {
            var opens = (s.match(/\(/g) || []).length, closes = (s.match(/\)/g) || []).length;
            var qs = (s.match(/[“"]/g) || []).length;
            return opens === closes && qs % 2 === 0;
        }
        function inRange(s) {
            if (isJunk(s)) return false;
            var n = wc(s);
            return n >= MIN && n <= MAX && balanced(s);
        }
        /* Split on sentence ends, but never after an abbreviation (U.S., Dr., C.P.). */
        function splitSentences(raw) {
            var text = String(raw || '');
            var out = [], buf = '';
            for (var i = 0; i < text.length; i++) {
                var ch = text[i];
                buf += ch;
                if (ch === '.' || ch === '!' || ch === '?' || ch === ';') {
                    var next = text[i + 1];
                    if (next === undefined || /\s/.test(next)) {
                        if (ch === '.' && ABBR.test(buf)) continue;
                        out.push(buf.trim());
                        buf = '';
                    }
                }
            }
            if (buf.trim()) out.push(buf.trim());
            return out.filter(Boolean);
        }
        function trimFromBreak(clause) {
            var w = words(clause);
            for (var i = w.length - 1; i >= 3; i--) {
                var lw = w[i].toLowerCase().replace(/[^a-z]/g, '');
                if (BREAK[lw]) {
                    var cand = cleanEnd(w.slice(0, i).join(' '));
                    if (inRange(cand)) return cand;
                }
            }
            return '';
        }
        function fitClauses(s) {
            var c = cleanEnd(s);
            if (inRange(c)) return c;
            var parts = splitClauses(s);
            var i, j, acc;
            var cands = [];
            function add(x) { if (x && inRange(x) && cands.indexOf(x) === -1) cands.push(x); }
            /* 1) Leading accumulation of a genuine comma clause:
                  "Ladakh's Nubra Valley, flanked by Pakistan & China". */
            if (parts.length > 1) {
                acc = parts[0];
                for (j = 1; j < parts.length; j++) {
                    if (wc(acc) > MAX || /^[A-Z]/.test(parts[j])) break;
                    acc = acc + ', ' + parts[j];
                    add(acc);
                }
            }
            /* 2) Any single in-range clause (earliest first) — never trimmed. */
            for (i = 0; i < parts.length; i++) add(parts[i]);
            /* 3) Adjacent clauses merged (rebuilds a phrase split by an inner comma). */
            for (i = 0; i < parts.length; i++) {
                var run = parts[i];
                for (j = i + 1; j < parts.length; j++) {
                    run += ', ' + parts[j];
                    if (wc(run) > MAX) break;
                    add(run);
                }
            }
            /* Prefer a syntactically complete candidate over a dangling one. */
            for (i = 0; i < cands.length; i++) { if (!danglingEnd(cands[i])) return cands[i]; }
            if (cands.length) return cands[0];
            /* 4) Trim a long clause at its last preposition. */
            if (parts.length > 1) {
                acc = parts[0];
                for (j = 1; j < parts.length; j++) {
                    if (/^[A-Z]/.test(parts[j])) break;
                    acc = acc + ', ' + parts[j];
                    if (wc(acc) > MAX) break;
                }
                var tAcc = trimFromBreak(acc);
                if (tAcc) return tAcc;
            }
            for (i = 0; i < parts.length; i++) { var t = trimFromBreak(parts[i]); if (t) return t; }
            if (parts.length) { var t2 = trimFromBreak(cleanEnd(s)); if (t2) return t2; }
            /* 5) Last resort: progressive word cut, longest clean cut wins.
                  ("…Amritpal Singh gets custodial parole to attend Parliament"
                   → "Akali Dal Waris Punjab De president Amritpal Singh") */
            var w = words(c);
            if (w.length > MAX) {
                var cut = '';
                for (var k = MAX; k >= MIN; k--) {
                    var cand = cleanEnd(w.slice(0, k).join(' '));
                    if (!inRange(cand)) continue;
                    if (!danglingEnd(cand)) return cand;
                    if (!cut) cut = cand;
                }
                if (cut) return cut;
            }
            return '';
        }
        function fitSentence(s) {
            var c = cleanEnd(s);
            if (inRange(c)) return c;
            /* A colon/dash headline usually carries the news on its right side:
               "Kopardi rape-murder: Bombay High Court commutes death penalty…" */
            var m = String(s).match(/^[^:—–]{3,}\s*[:—–]\s*(.+)$/);
            if (m && m[1] && cleanEnd(m[1]) !== c) {
                var right = fitClauses(m[1]);
                if (right) return right;
            }
            return fitClauses(s);
        }
        /* A short but meaningful title (<6 words) is padded with a neutral
           qualifier rather than replaced by weaker body text. */
        function padShort(text) {
            var base = cleanEnd(String(text || '').replace(/[?!]+$/, ''));
            if (!base) return '';
            var n = wc(base);
            if (n > MAX) return '';
            var need = MIN - n;
            if (need <= 0) return '';
            var suffixes = ['key update', 'key policy update', 'current affairs update',
                'key current affairs update', 'important current affairs update',
                'key national development to track'];
            for (var i = 0; i < suffixes.length; i++) {
                var sw = wc(suffixes[i]);
                if (sw < need) continue;
                var cand = cleanEnd(base + ': ' + suffixes[i]);
                if (inRange(cand)) return cand;
            }
            return '';
        }
        /* Fit arbitrary text into a grammatical 6–9 word clause; '' if impossible. */
        function fit(text) {
            /* Decode entities BEFORE stripping: stripHtml would drop &#8217; etc. */
            var raw = stripHtml(decodeEntities(text)).replace(/\s+/g, ' ').trim();
            if (!raw) return '';
            var whole = cleanEnd(raw);
            if (inRange(whole)) return whole;
            var sents = splitSentences(raw);
            for (var i = 0; i < sents.length; i++) {
                var h = fitSentence(sents[i]);
                if (h) return h;
            }
            return '';
        }

        /* ---------------- phrasing pools (every entry is 6–9 words) ---------------- */
        var WHY_SIGNAL = {
            constitutionalLegal: 'Raises important constitutional and legal questions',
            economicConsequence: 'Carries clear economic consequences worth noting',
            environmentSocial: 'Has significant social and environmental implications',
            longTerm: 'Frames a long-term policy question for government',
            examRecurrence: 'A recurring UPSC theme across previous year papers',
            nationalSignificance: 'Carries national significance for Parliament and policy',
            indiaImpact: 'Directly affects India’s domestic policy and governance choices'
        };
        var WHY_CATEGORY = {
            'Polity': 'Important for polity questions on Parliament and Constitution',
            'Security': 'Important for security questions on internal and external threats',
            'Economy': 'Important for economy questions on growth and inflation',
            'Geography': 'Important for geography questions on places and resources',
            'Agriculture': 'Important for agriculture questions on farmers and crop policy',
            'Governance': 'Important for governance questions on delivery and accountability',
            'International Relations': 'Important for IR questions on India’s foreign policy',
            'Environment': 'Important for environment questions on conservation and climate',
            'History': 'Important for history questions on heritage and continuity'
        };
        var WHY_REGION = {
            india: ['Shapes domestic policy debate across India’s governance landscape', 'Important national development for India’s policy discourse'],
            world: ['Shapes India’s foreign policy and global relations calculus', 'Key international development with clear India implications'],
            telangana: ['Relevant to Telangana state policy and governance debates', 'Important state-level development with Telangana policy angle']
        };
        var TAKE_CATEGORY = {
            'Polity': 'Connect to Constitution and Parliament in mains answers',
            'Security': 'Link to internal security and border management themes',
            'Economy': 'Connect to growth, inflation and fiscal policy themes',
            'Geography': 'Locate the place and link to geography prelims facts',
            'Agriculture': 'Link to agriculture, MSP and farmer welfare themes',
            'Governance': 'Connect to governance, transparency and delivery themes',
            'International Relations': 'Link to India’s foreign policy and neighbourhood themes',
            'Environment': 'Connect to climate, conservation and pollution themes',
            'History': 'Link to history and heritage themes in prelims notes'
        };
        var TAKE_REGION = {
            india: ['Add this to today’s current affairs revision list', 'Revise this topic in your daily prelims notes'],
            world: ['Note the international angle for mains answers', 'Track official statements before the next mains answer'],
            telangana: ['Add to Telangana current affairs revision notes', 'Note the state angle for mains answers']
        };
        var TAKE_GENERIC = ['Add this to today’s current affairs revision list', 'Do not skip this in prelims revision notes'];

        function signalsOf(t) {
            var reason = String(t.importanceReason || '').toLowerCase();
            var out = [];
            Object.keys(WHY_SIGNAL).forEach(function (k) {
                var phrase = k.replace(/([A-Z])/g, ' $1').toLowerCase().trim();
                if (reason.indexOf('signals ' + phrase) > -1) out.push(k);
            });
            return out;
        }
        function pickFrom(pool, seed) {
            var list = (pool || []).filter(function (x) { return typeof x === 'string' && inRange(x); });
            if (!list.length) return '';
            return list[seed % list.length];
        }
        function deriveWhy(t, seed) {
            var s = String(t.whyItMatters || '').trim();
            if (s && !/^Add an editorial note/.test(s)) {
                var f = fit(s);
                if (f) return f;
            }
            var sig = signalsOf(t);
            if (sig.length) {
                var picked = pickFrom(sig.map(function (k) { return WHY_SIGNAL[k]; }), seed);
                if (picked) return picked;
            }
            if (WHY_CATEGORY[t.category]) {
                var cat = fit(WHY_CATEGORY[t.category]);
                if (cat) return cat;
            }
            var papers = t.gsPapers || [];
            if (papers.length) {
                var p = fit('Important for UPSC ' + papers[0] + ' preparation this week');
                if (p) return p;
            }
            return pickFrom(WHY_REGION[t.region] || WHY_REGION.india, seed);
        }
        function deriveTake(t, seed) {
            var sec = t.sections || {};
            if (Array.isArray(sec.data) && sec.data.length && sec.data[0] && sec.data[0].value) {
                var f = fit(sec.data[0].value);
                if (f) return f;
            }
            if (Array.isArray(sec.prelimsNotes) && sec.prelimsNotes.length) {
                var n = fit(sec.prelimsNotes[0]);
                if (n) return n;
            }
            var papers = t.gsPapers || [];
            var pool = [];
            if (papers.length) {
                pool.push('Revise with ' + papers.slice(0, 2).join(' and ') + ' prelims and mains notes');
                pool.push('Add to your ' + papers[0] + ' revision notes for prelims');
            }
            if (TAKE_CATEGORY[t.category]) pool.push(TAKE_CATEGORY[t.category]);
            (TAKE_REGION[t.region] || TAKE_REGION.india).forEach(function (x) { pool.push(x); });
            TAKE_GENERIC.forEach(function (x) { pool.push(x); });
            var valid = pool.map(function (x) { return fit(x); }).filter(Boolean);
            return pickFrom(valid, seed) || 'Add this to today’s current affairs revision list';
        }

        /* Public: exactly three 6–9 word points for one topic. */
        function points(t) {
            if (!t || typeof t !== 'object') return [];
            if (Array.isArray(t.summaryPoints) && t.summaryPoints.length === 3 && t.summaryPoints.every(inRange)) {
                return t.summaryPoints.slice();
            }
            if (t._summaryPoints) return t._summaryPoints.slice();
            var seed = hash(t.id || t.title || '');
            var sec = t.sections || {};

            /* 1 — what happened (real extracted text) */
            var p1 = fit(t.title) || padShort(decodeEntities(stripHtml(t.title))) || fit(sec.event) || fit(t.summary);
            if (!p1) {
                var cat = (t.category && t.category !== 'General Studies') ? t.category.toLowerCase() : (t.region || 'current');
                p1 = fit('Key ' + cat + ' development to track this week') || 'Key current affairs development for UPSC today';
            }
            /* 2 — why it matters */
            var p2 = deriveWhy(t, seed);
            if (!p2 || p2 === p1) p2 = 'Important for UPSC preparation and current affairs revision';
            /* 3 — exam takeaway */
            var p3 = deriveTake(t, seed + 7);
            if (!p3 || p3 === p1) p3 = 'Add this to today’s current affairs revision list';
            if (p3 === p2) p3 = 'Do not skip this in prelims revision notes';

            var out = [p1, p2, p3].map(function (x) {
                x = String(x || '').trim().replace(/\s+/g, ' ');
                /* Sentence-case: a clause lifted mid-sentence still reads properly. */
                if (x && !/^[A-Z0-9"“]/.test(x)) x = x.charAt(0).toUpperCase() + x.slice(1);
                if (x && !/[.!?]$/.test(x)) x += '.';
                return x;
            });
            try { Object.defineProperty(t, '_summaryPoints', { value: out, enumerable: false, configurable: true }); }
            catch (e) { t._summaryPoints = out; }
            return out.slice();
        }

        return { points: points, wordCount: wc, MIN: MIN, MAX: MAX, _fit: fit };
    })();

    var State = {
        news: { updated: null, topics: SEED_NEWS.topics.slice() },
        sources: SEED_SOURCES.sources.slice(),
        syllabus: SEED_SYLLABUS.papers.slice(),
        questions: SEED_QUESTIONS
    };

    function allTopics() { return State.news.topics.slice(); }
    function getTopic(id) {
        return State.news.topics.filter(function (t) { return t.id === id; })[0];
    }
    function byImportance(list) { return list.slice().sort(function (a, b) { return (b.importance || 0) - (a.importance || 0); }); }
    function byDate(list) { return list.slice().sort(function (a, b) { return new Date(b.published || 0) - new Date(a.published || 0); }); }
    function regionLabel(r) { return { world: 'World', india: 'India', telangana: 'Telangana' }[r] || r; }

    function blobOf(t) {
        if (!t._blob) {
            var s = t.sections || {};
            t._blob = [t.title, t.summary, t.whyItMatters, t.category, (t.tags || []).join(' '),
            (t.gsPapers || []).join(' '), t.region,
            s.event, s.background, s.india, s.telangana, s.upsc,
            (s.prelimsNotes || []).join(' '), (s.mainsNotes || []).join(' ')]
                .filter(Boolean).join(' ').toLowerCase();
        }
        return t._blob;
    }
    /* ----------------------------------------------------------------
       Semantic-ish retrieval engine (no external model, fully offline)
       ----------------------------------------------------------------
       A production IR pipeline in ~200 lines:
         1. normalise  — lowercase, strip HTML, tokenise, drop stopwords
         2. stem       — light suffix stripping (plural/ing/ed/ly)
         3. expand     — concept graph maps domain jargon to sibling terms
                         ("farmer" -> agriculture, kisan, msp, crop)
         4. fuzzy      — unseen tokens are matched to the closest vocabulary
                         word within a small edit distance (typo tolerance)
         5. rank       — BM25 (k1=1.5, b=0.75) with field boosts for
                         title > summary > tags > body, plus importance prior
       Results are memoised in an LRU cache keyed by (query + filters) and
       invalidated automatically when the corpus changes.
       ---------------------------------------------------------------- */
    var _BM25 = { k1: 1.5, b: 0.75 };
    var _STOP = (function () {
        var s = 'a an the and or but if then than that this these those of in on at to for from by with without over under about into after before between is are was were be been being do does did have has had will would can could should may might must not no nor as it its their there here they them we our you your i me my he she his her which who whom what when where why how all any both each few more most other some such only own same so too very just also'.split(' ');
        var o = {}; s.forEach(function (w) { o[w] = 1; }); return o;
    })();
    /* Domain concept graph: query term -> related terms that should also match.
       Mirrors how an embedding would place semantically close words together. */
    var _CONCEPTS = {
        farmer: ['agriculture', 'kisan', 'msp', 'crop', 'rural', 'agrarian'],
        farm: ['agriculture', 'crop', 'rural'],
        agriculture: ['farmer', 'crop', 'kisan', 'rural', 'irrigation'],
        climate: ['environment', 'emission', 'carbon', 'warming', 'monsoon', 'pollution'],
        environment: ['climate', 'pollution', 'biodiversity', 'forest', 'wildlife', 'conservation'],
        economy: ['gdp', 'inflation', 'fiscal', 'monetary', 'banking', 'trade', 'budget'],
        bank: ['banking', 'rbi', 'monetary', 'credit', 'loan', 'npa'],
        election: ['poll', 'vote', 'democracy', 'parliament', 'assembly', 'constituency'],
        court: ['judiciary', 'judgment', 'constitution', 'supreme', 'high court', 'verdict'],
        judiciary: ['court', 'judge', 'constitution', 'judgment', 'tribunal'],
        war: ['conflict', 'defence', 'security', 'military', 'army', 'geopolitics'],
        defence: ['military', 'army', 'security', 'missile', 'border', 'navy'],
        ai: ['artificial intelligence', 'machine learning', 'data', 'technology', 'digital', 'compute'],
        technology: ['digital', 'ai', 'internet', 'semiconductor', 'innovation', 'data'],
        health: ['hospital', 'disease', 'medicine', 'vaccine', 'healthcare', 'who', 'nutrition'],
        education: ['school', 'student', 'university', 'learning', 'nep', 'literacy'],
        water: ['river', 'irrigation', 'dam', 'groundwater', 'monsoon', 'drought'],
        trade: ['export', 'import', 'tariff', 'wto', 'commerce', 'economy'],
        energy: ['power', 'solar', 'renewable', 'electricity', 'nuclear', 'hydrogen'],
        women: ['gender', 'girl', 'female', 'maternal', 'empowerment'],
        welfare: ['scheme', 'subsidy', 'pension', 'beneficiary', 'entitlement', 'poverty'],
        scheme: ['welfare', 'mission', 'yojana', 'policy', 'subsidy', 'programme'],
        parliament: ['bill', 'act', 'lok sabha', 'rajya sabha', 'legislation', 'mp'],
        china: ['beijing', 'chinese', 'taiwan', 'bri', 'indo-pacific'],
        usa: ['america', 'washington', 'us', 'biden', 'tariff'],
        telangana: ['hyderabad', 'telugu', 'kcr', 'brs', 'godavari', 'krishna'],
        ukraine: ['russia', 'nato', 'europe', 'war', 'sanctions'],
        inflation: ['cpi', 'price', 'cost', 'rbi', 'monetary', 'flation'],
        growth: ['gdp', 'economy', 'development', 'output', 'expansion'],
        poverty: ['welfare', 'inequality', 'bpl', 'subsidy', 'livelihood'],
        tax: ['gst', 'revenue', 'fiscal', 'income', 'levy', 'cess'],
        cyber: ['security', 'hacking', 'data', 'privacy', 'internet', 'digital'],
        space: ['isro', 'satellite', 'orbit', 'launch', 'mission', 'gaganyaan'],
        biodiversity: ['species', 'wildlife', 'forest', 'conservation', 'ecology']
    };

    function _norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/<[^>]*>/g, ' '); }

    function _stem(w) {
        if (w.length < 4) return w;
        if (/ies$/.test(w)) return w.slice(0, -3) + 'y';
        if (/(sses|shes|ches|xes|zes)$/.test(w)) return w.slice(0, -2);
        if (/s$/.test(w) && !/ss$/.test(w)) w = w.slice(0, -1);
        if (/ing$/.test(w) && w.length > 5) w = w.slice(0, -3);
        else if (/edly$/.test(w)) w = w.slice(0, -4);
        else if (/ed$/.test(w) && w.length > 4) w = w.slice(0, -2);
        else if (/ly$/.test(w) && w.length > 4) w = w.slice(0, -2);
        return w;
    }

    function _tokens(s) {
        return _norm(s).split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && !_STOP[w]; }).map(_stem);
    }

    /* Levenshtein (iterative, two-row) capped at `max` for speed. */
    function _editDist(a, b, max) {
        if (a === b) return 0;
        var la = a.length, lb = b.length;
        if (Math.abs(la - lb) > max) return max + 1;
        var prev = [], cur = [], i, j;
        for (j = 0; j <= lb; j++) prev[j] = j;
        for (i = 1; i <= la; i++) {
            cur[0] = i;
            var rowMin = cur[0];
            for (j = 1; j <= lb; j++) {
                var cost = a[i - 1] === b[j - 1] ? 0 : 1;
                cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
                if (cur[j] < rowMin) rowMin = cur[j];
            }
            if (rowMin > max) return max + 1;
            var tmp = prev; prev = cur; cur = tmp;
        }
        return prev[lb];
    }

    /* Lazily built inverted index over the current corpus. */
    var _INDEX = { sig: '', docs: [], df: {}, avgdl: 0, vocab: [] };

    function _corpusSig(topics) {
        return topics.length + '|' + (topics[0] ? topics[0].id : '') + '|' + (topics.length ? topics[topics.length - 1].id : '');
    }

    function _buildIndex(topics) {
        var sig = _corpusSig(topics);
        if (_INDEX.sig === sig && _INDEX.docs.length === topics.length) return _INDEX;

        var docs = [], df = {}, totalLen = 0;
        topics.forEach(function (t, docId) {
            var title = _tokens(t.title), summary = _tokens(t.summary + ' ' + (t.whyItMatters || '')),
                tags = _tokens(((t.tags || []).join(' ') + ' ' + (t.category || '') + ' ' + (t.gsPapers || []).join(' ')).toLowerCase()),
                body = _tokens(blobOf(t));
            var tf = {}, len = 0;
            function add(toks, boost) {
                toks.forEach(function (w) {
                    tf[w] = (tf[w] || 0) + boost;
                    len += 1;
                });
            }
            add(title, 4); add(summary, 2); add(tags, 2); add(body, 1);
            totalLen += len || 1;
            Object.keys(tf).forEach(function (w) { df[w] = (df[w] || 0) + 1; });
            docs.push({ topic: t, tf: tf, len: len || 1, docId: docId });
        });
        _INDEX = { sig: sig, docs: docs, df: df, avgdl: docs.length ? totalLen / docs.length : 1, vocab: Object.keys(df) };
        return _INDEX;
    }

    /* Expand a query token through the concept graph, returning extra terms.
       Bidirectional: matching either a concept head ("farmer") or one of its
       members ("kisan") pulls in the whole neighbourhood, so the graph behaves
       like a symmetric semantic relationship rather than a one-way map. */
    function _expand(token) {
        var out = [];
        function addTerms(list) {
            list.forEach(function (c) {
                c.split(' ').forEach(function (w) {
                    var s = _stem(w);
                    if (s && s !== token && out.indexOf(s) === -1) out.push(s);
                });
            });
        }
        Object.keys(_CONCEPTS).forEach(function (key) {
            var headHit = token === key || token === _stem(key) || token.indexOf(key) === 0;
            var memberHit = _CONCEPTS[key].some(function (c) {
                return c.split(' ').some(function (w) { return _stem(w) === token; });
            });
            if (headHit) addTerms(_CONCEPTS[key]);
            if (memberHit) addTerms(_CONCEPTS[key].concat([key]));
        });
        return out;
    }

    function _fuzzyMatch(token, vocab, df) {
        if (df[token]) return [token];
        var max = token.length >= 7 ? 2 : 1, best = [], bestD = max + 1;
        for (var i = 0; i < vocab.length; i++) {
            var v = vocab[i];
            if (Math.abs(v.length - token.length) > max) continue;
            if (v[0] !== token[0] && v[v.length - 1] !== token[token.length - 1]) continue;
            var d = _editDist(token, v, max);
            if (d < bestD) { bestD = d; best = [v]; }
            else if (d === bestD && best.length < 3) best.push(v);
        }
        return bestD <= max ? best : [];
    }

    function _bm25(term, doc, N) {
        var df = _INDEX.df[term] || 0;
        if (!df) return 0;
        var f = doc.tf[term] || 0;
        if (!f) return 0;
        var idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        var denom = f + _BM25.k1 * (1 - _BM25.b + _BM25.b * (doc.len / _INDEX.avgdl));
        return idf * (f * (_BM25.k1 + 1)) / denom;
    }

    /* Small LRU cache so repeated searches (typing, tutor, filters) are O(1). */
    var _SEARCH_CACHE = { map: {}, order: [], max: 60 };

    function _cacheGet(key) {
        if (_SEARCH_CACHE.map[key]) {
            return _SEARCH_CACHE.map[key];
        }
        return null;
    }
    function _cachePut(key, val) {
        _SEARCH_CACHE.map[key] = val;
        _SEARCH_CACHE.order.push(key);
        if (_SEARCH_CACHE.order.length > _SEARCH_CACHE.max) {
            var oldest = _SEARCH_CACHE.order.shift();
            delete _SEARCH_CACHE.map[oldest];
        }
    }
    function _cacheClear() { _SEARCH_CACHE = { map: {}, order: [], max: 60 }; }

    var SI_SEARCH = {
        /* Ranked retrieval. Returns [{topic, score, matched}] sorted by
           relevance, honouring region/paper filters and `limit`. */
        query: function (q, opts) {
            opts = opts || {};
            var raw = String(q == null ? '' : q).trim();
            if (!raw) return [];
            var cacheKey = _corpusSig(allTopics()) + '|' + raw.toLowerCase() + '|' + (opts.region || '') + '|' + (opts.paper || '') + '|' + (opts.limit || 20) + '|' + (opts.fuzzy === false ? '0' : '1');
            var cached = _cacheGet(cacheKey);
            if (cached) {
                // Deep-ish copy: callers must not be able to mutate cache entries.
                return cached.map(function (r) {
                    return { topic: r.topic, score: r.score, matched: (r.matched || []).slice() };
                });
            }

            var tokens = _tokens(raw);
            if (!tokens.length) {
                // Query was all stopwords — fall back to substring match.
                tokens = [raw.toLowerCase()];
            }
            var topics = allTopics();
            var idx = _buildIndex(topics);
            var N = idx.docs.length;
            if (!N) return [];

            // Query expansion: concept siblings + fuzzy correction + bigrams.
            var termWeights = {};
            var matched = {};
            tokens.forEach(function (tok) {
                termWeights[tok] = Math.max(termWeights[tok] || 0, 1);
                _expand(tok).forEach(function (ex) {
                    termWeights[ex] = Math.max(termWeights[ex] || 0, 0.45);
                });
                if (opts.fuzzy !== false) {
                    _fuzzyMatch(tok, idx.vocab, idx.df).forEach(function (fm) {
                        if (!termWeights[fm]) termWeights[fm] = 0.7;
                    });
                }
            });
            // Bigram bonus: adjacent query tokens appearing as a phrase in the title.
            var phrase = tokens.join(' ');

            var pool = opts.region
                ? idx.docs.filter(function (d) { return d.topic.region === opts.region || (Array.isArray(d.topic.regions) && d.topic.regions.indexOf(opts.region) > -1); })
                : idx.docs;
            if (opts.paper) {
                pool = pool.filter(function (d) { return (d.topic.gsPapers || []).indexOf(opts.paper) > -1; });
            }

            var scored = [];
            pool.forEach(function (d) {
                var score = 0, hitTerms = [];
                Object.keys(termWeights).forEach(function (term) {
                    var s = _bm25(term, d, N);
                    if (s > 0) {
                        score += s * termWeights[term];
                        hitTerms.push(term);
                    }
                });
                if (score <= 0) return;
                // Exact phrase in title is a strong signal.
                var titleLower = _norm(d.topic.title);
                if (phrase && phrase.length > 2 && titleLower.indexOf(phrase) > -1) score *= 1.6;
                // Importance prior nudges equally-relevant items up.
                if (d.topic.importance) score += d.topic.importance / 400;
                scored.push({ topic: d.topic, score: Math.round(score * 1000) / 1000, matched: hitTerms });
            });
            scored.sort(function (a, b) { return b.score - a.score; });
            var out = scored.slice(0, opts.limit || 20);
            _cachePut(cacheKey, out);
            return out.map(function (r) {
                return { topic: r.topic, score: r.score, matched: (r.matched || []).slice() };
            });
        },

        /* Ranking diagnostic used by tests + the tutor's "why this answer" panel. */
        explain: function (q, opts) {
            return SI_SEARCH.query(q, opts).map(function (r) {
                return { id: r.topic.id, title: r.topic.title, score: r.score, matched: r.matched };
            });
        },

        /* Prefix suggestions for the command palette (title starts-with priority). */
        suggest: function (prefix, limit) {
            var p = _norm(prefix).trim();
            if (!p) return [];
            var topics = allTopics(), starts = [], contains = [];
            topics.forEach(function (t) {
                var title = _norm(t.title);
                if (title.indexOf(p) === 0) starts.push(t);
                else if (title.indexOf(p) > -1 || (t.tags || []).join(' ').toLowerCase().indexOf(p) > -1) contains.push(t);
            });
            return starts.concat(contains).slice(0, limit || 6);
        },

        /* Related topics via BM25 over the item's own terms + tag overlap. */
        related: function (topic, limit) {
            var tags = new Set((topic.tags || []).concat(topic.gsPapers || []));
            return allTopics()
                .filter(function (t) { return t.id !== topic.id; })
                .map(function (t) {
                    var overlap = (t.tags || []).concat(t.gsPapers || []).filter(function (x) { return tags.has(x); }).length;
                    return { topic: t, overlap: overlap };
                })
                .filter(function (r) { return r.overlap > 0; })
                .sort(function (a, b) { return b.overlap - a.overlap; })
                .slice(0, limit || 3)
                .map(function (r) { return r.topic; });
        }
    };

    /* ============================================================
       7. Renderers
       ============================================================ */
    function chips(t) {
        var gs = (t.gsPapers || []).map(function (p) { return '<span class="chip chip-gs">' + esc(p) + '</span>'; }).join('');
        return gs + '<span class="chip">' + esc(t.category || 'General') + '</span>';
    }
    /* Render the 3-point, 6–9-word summary for a topic as a list. */
    function summaryPointsHTML(t) {
        var pts = SI_SUMMARY.points(t);
        if (!pts.length) return '';
        return '<ul class="summary-points">' + pts.map(function (p) {
            return '<li>' + esc(p) + '</li>';
        }).join('') + '</ul>';
    }
    function card(t) {
        var href = '/article/' + encodeURIComponent(t.id);
        var bm = SI_STORE.isBookmarked(t.id);
        return '<article class="topic-card">' +
            '<a class="card-media" href="' + href + '">' +
            '<img src="' + esc(topicImage(t)) + '" alt="" loading="lazy" onerror="this.onerror=null; this.src=\'' + getFallbackImage(t.region, t.id) + '\'">' +
            '<span class="region-badge ' + esc(t.region) + '">' + esc(regionLabel(t.region)) + '</span>' +
            '</a>' +
            '<div class="card-body">' +
            '<div class="chips">' + chips(t) + '</div>' +
            '<h3 class="card-title"><a href="' + href + '">' + esc(t.title) + '</a></h3>' +
            '<div class="card-summary">' + summaryPointsHTML(t) + '</div>' +
            '<div class="card-foot">' +
            '<span>' + fmtDateTime(t.published) + '</span><span>·</span>' +
            '<span>' + (t.readTime || 5) + ' min read</span>' +
            '<span class="dot"></span>' +
            '<span>' + (t.sources || []).length + ' source' + ((t.sources || []).length === 1 ? '' : 's') + '</span>' +
            '<button class="bm-btn ' + (bm ? 'on' : '') + '" data-bm="' + esc(t.id) + '" type="button" aria-label="Bookmark">' + (bm ? '★' : '☆') + '</button>' +
            '</div>' +
            '</div>' +
            '</article>';
    }
    function listRow(t, i) {
        var href = '/article/' + encodeURIComponent(t.id);
        return '<div class="list-row">' +
            (i == null ? '' : '<span class="rank">' + String(i + 1).padStart(2, '0') + '</span>') +
            '<div class="lr-body">' +
            '<div class="chips">' + chips(t) + '</div>' +
            '<h3><a href="' + href + '">' + esc(t.title) + '</a></h3>' +
            summaryPointsHTML(t) +
            '</div>' +
            '<span class="lr-meta">' + fmtDateTime(t.published) + '</span>' +
            '</div>';
    }

    function emptyStateHTML(context) {
        /* `context` is a short noun phrase: "collected", "available", "world".
           Never render it directly after "no news today" (that produced the
           broken "Sorry, no news today for collected"). */
        var latest = getLatestTopicDate();
        var hasOlder = !!latest && latest < getTodayLocal();
        var where = context && /^(world|india|telangana)$/i.test(context)
            ? ' for ' + context
            : '';
        var head = hasOlder
            ? 'Today\'s edition hasn\'t landed yet'
            : 'Sorry, no news today' + where;
        var sub = hasOlder
            ? 'New headlines are collected every morning. Here\'s the latest edition from ' + fmtDate(latest) + '.'
            : 'Our system has not collected any fresh updates for today yet. Take a look at this week\'s curated news.';
        return '<div class="panel" style="text-align: center; padding: 48px 24px; border-radius: 16px; border: 1px dashed var(--border); background: var(--surface); max-width: 600px; margin: 20px auto;">' +
            '<div style="margin-bottom: 24px; color: var(--accent); display: inline-flex; align-items: center; justify-content: center; width: 80px; height: 80px; border-radius: 50%; background: var(--accent-soft);">' +
            '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
            '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/>' +
            '<path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z"/>' +
            '</svg>' +
            '</div>' +
            '<h2 style="margin-bottom: 12px; font-size: 1.5rem;">' + esc(head) + '</h2>' +
            '<p class="lede" style="margin-bottom: 28px; color: var(--muted); font-size: 1rem; max-width: 400px; margin-left: auto; margin-right: auto;">' + esc(sub) + '</p>' +
            '<div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">' +
            '<a class="btn btn-primary" href="/weekly" style="padding: 12px 24px; font-size: 1rem;">Explore Weekly News</a>' +
            (hasOlder ? '<a class="btn" href="/weekly" style="padding: 12px 24px; font-size: 1rem;">Read ' + esc(fmtDate(latest)) + ' edition</a>' : '') +
            '</div>' +
            '</div>';
    }
    /* Shown at the top of date-framed pages when the feed is behind schedule,
       so an empty "Today" never reads as a broken app. */
    function staleFeedBanner() {
        if (!isStaleDay()) return '';
        var latest = getLatestTopicDate();
        return '<div class="banner stale-banner">Showing the latest edition — ' +
            esc(fmtDate(latest)) + '. Today\'s headlines are collected every morning around 4:30 AM IST.</div>';
    }

    /* ============================================================
       7b. Speech — read-aloud engine (Web Speech API)
       ============================================================
       Progressive enhancement: on browsers without SpeechSynthesis the
       feature hides itself and nothing else changes. Supports play/pause,
       resume, stop, speed (0.75x–1.75x), voice preference, sentence-level
       cursor highlighting and keyboard shortcuts (space toggles while the
       reader is open). State is a single module-level object so only one
       utterance runs at a time across route changes.
    ------------------------------------------------------------ */
    var SI_SPEECH = (function () {
        var supported = typeof window !== 'undefined' && 'speechSynthesis' in window &&
            typeof window.SpeechSynthesisUtterance !== 'undefined';
        var state = { speaking: false, paused: false, rate: 1, sentences: [], idx: 0, voices: [], voiceURI: '', btn: null, topicId: null };
        var RATES = [0.75, 1, 1.25, 1.5, 1.75];

        function loadPrefs() {
            try {
                var r = parseFloat(lsGet('sanjana.tts_rate', '1'));
                if (!isNaN(r) && r > 0) state.rate = r;
                state.voiceURI = lsGet('sanjana.tts_voice', '') || '';
            } catch (e) { }
        }
        function loadVoices() {
            if (!supported) return [];
            try { state.voices = window.speechSynthesis.getVoices() || []; } catch (e) { state.voices = []; }
            return state.voices;
        }
        /* Prefer English voices, then the saved preference, then a local one. */
        function pickVoice() {
            var v = state.voices;
            if (!v.length) return null;
            if (state.voiceURI) {
                for (var i = 0; i < v.length; i++) if (v[i].voiceURI === state.voiceURI) return v[i];
            }
            var en = v.filter(function (x) { return /^en/i.test(x.lang || ''); });
            var pool = en.length ? en : v;
            var local = pool.filter(function (x) { return x.localService; });
            return (local.length ? local : pool)[0] || null;
        }
        /* Split a long article into sentence-sized utterances so the speech
           engine never truncates and the UI can highlight what is being read. */
        function splitSentences(text) {
            var clean = String(text || '').replace(/\s+/g, ' ').trim();
            if (!clean) return [];
            var parts = clean.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) || [clean];
            var out = [];
            parts.forEach(function (p) {
                p = p.trim();
                if (!p) return;
                // Very long spans are chunked on commas, then on word boundaries,
                // so the speech engine never gets an over-long utterance.
                if (p.length > 220) {
                    var segs = p.split(/,\s+/);
                    var buf = '';
                    function flushBuf() { if (buf.trim()) out.push(buf.trim()); buf = ''; }
                    segs.forEach(function (seg) {
                        if (buf && (buf + ', ' + seg).length > 180) flushBuf();
                        buf = buf ? buf + ', ' + seg : seg;
                        // A single comma-free segment can still be huge: split on words.
                        while (buf.length > 220) {
                            var cut = buf.lastIndexOf(' ', 200);
                            if (cut < 60) cut = 200;
                            out.push(buf.slice(0, cut).trim());
                            buf = buf.slice(cut).trim();
                        }
                    });
                    flushBuf();
                    return;
                }
                out.push(p);
            });
            return out.filter(Boolean);
        }
        function cancel() {
            if (!supported) return;
            try { window.speechSynthesis.cancel(); } catch (e) { }
            state.speaking = false; state.paused = false; state.idx = 0;
            // Full stop (route change) drops the cached article sentences so
            // the next article always re-collects its own text.
            if (state.stopClears) { state.sentences = []; state.stopClears = false; }
            if (state.btn) updateBtn(state.btn);
        }
        function hardStop() {
            state.stopClears = true;
            cancel();
            state.sentences = [];
        }
        function speakNext() {
            if (!supported) return;
            if (state.idx >= state.sentences.length) { finish(); return; }
            var text = state.sentences[state.idx];
            try {
                var u = new window.SpeechSynthesisUtterance(text);
                var voice = pickVoice();
                if (voice) { u.voice = voice; u.lang = voice.lang; }
                u.rate = state.rate;
                u.pitch = 1;
                u.onend = function () {
                    if (!state.speaking) return;
                    state.idx++;
                    speakNext();
                };
                u.onerror = function () {
                    // Network/voice errors should not wedge the UI.
                    state.speaking = false; state.paused = false;
                    if (state.btn) updateBtn(state.btn);
                };
                window.speechSynthesis.speak(u);
                highlight(state.idx);
            } catch (e) { finish(); }
        }
        function highlight(i) {
            $$('.tts-current').forEach(function (el) { el.classList.remove('tts-current'); });
            var spans = $$('.tts-sent[data-sent]');
            var el = null;
            for (var k = 0; k < spans.length; k++) {
                var from = Number(spans[k].getAttribute('data-sent'));
                var to = Number(spans[k].getAttribute('data-sent-end') || from);
                if (i >= from && i <= to) { el = spans[k]; break; }
            }
            if (el) {
                el.classList.add('tts-current');
                try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { }
            }
        }
        function finish() {
            state.speaking = false; state.paused = false; state.idx = 0;
            $$('.tts-sent').forEach(function (el) { el.classList.remove('tts-current'); });
            if (state.btn) updateBtn(state.btn);
        }
        function start(sentences, btn) {
            if (!supported) {
                if (typeof document !== 'undefined') toast('Read-aloud is not supported in this browser.');
                return;
            }
            state.sentences = sentences || []; state.idx = 0; state.btn = btn || null;
            loadVoices();
            if (btn) state.btn = btn;
            if (!state.sentences.length) {
                if (typeof document !== 'undefined') toast('Nothing to read on this page.');
                return;
            }
            try { window.speechSynthesis.cancel(); } catch (e) { }
            state.speaking = true; state.paused = false;
            if (state.btn) updateBtn(state.btn);
            speakNext();
        }
        function toggle() {
            if (!supported) return;
            if (!state.speaking) return; // start is driven by start()
            if (state.paused) {
                try { window.speechSynthesis.resume(); } catch (e) { }
                state.paused = false;
            } else {
                try { window.speechSynthesis.pause(); } catch (e) { }
                state.paused = true;
            }
            if (state.btn) updateBtn(state.btn);
        }
        function stop() { cancel(); }
        function setRate(rate) {
            state.rate = rate;
            lsSet('sanjana.tts_rate', String(rate));
        }
        function cycleRate() {
            var i = RATES.indexOf(state.rate);
            if (i === -1) i = 1;
            setRate(RATES[(i + 1) % RATES.length]);
            if (state.speaking && !state.paused) {
                // Re-speak from the current sentence at the new rate.
                try { window.speechSynthesis.cancel(); } catch (e) { }
                setTimeout(speakNext, 60);
            }
        }
        function updateBtn(btn) {
            if (!btn) return;
            btn.classList.toggle('tts-on', state.speaking && !state.paused);
            btn.classList.toggle('tts-paused', state.speaking && state.paused);
            btn.setAttribute('aria-pressed', state.speaking ? 'true' : 'false');
            var label = btn.querySelector('.tts-label');
            var txt = !state.speaking ? 'Read aloud' : (state.paused ? 'Resume' : 'Pause');
            if (label) label.textContent = txt;
            else btn.textContent = txt;
        }
        /* Wire an existing read-aloud button to an article root. Idempotent:
           calling it twice on the same button does not double-bind. */
        function attach(btn, root) {
            if (!supported || !btn) return;
            loadPrefs();
            state.btn = btn;
            if (btn._ttsBound) {
                // Re-sync visual state if the same button element is reused.
                updateBtn(btn);
                return;
            }
            btn._ttsBound = true;
            btn.addEventListener('click', function () {
                if (state.speaking) {
                    toggle();
                } else if (state.sentences.length && root.querySelector('.tts-sent')) {
                    start(state.sentences, btn);
                } else {
                    start(collectSentences(root), btn);
                }
            });
            updateBtn(btn);
        }
        /* Create + attach a read-aloud button for an article root. */
        function mount(root, article) {
            if (!supported) return null;
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'ttsBtn';
            btn.className = 'btn tts-btn';
            btn.setAttribute('aria-label', 'Read this article aloud');
            btn.innerHTML = '<span class="tts-ico" aria-hidden="true">🔊</span><span class="tts-label">Read aloud</span>';
            attach(btn, root);
            return btn;
        }
        /* Pull the article's prose out as an ordered array of sentences.
           Each sentence gets its own inline span so playback can highlight
           exactly what is being spoken. Elements that contain markup (links,
           <time>) are left intact and highlighted as a whole. */
        function collectSentences(root) {
            var sents = [];
            $$('.art-sec p, .art-sec li, .art-sec dd, .article-head h1, .article-head .lede', root).forEach(function (el) {
                if (el.closest('.toc') || el.closest('.article-actions')) return;
                var parts = splitSentences(el.textContent);
                if (!parts.length) return;
                if (el.children.length === 0) {
                    el.innerHTML = parts.map(function (s) {
                        var i = sents.length;
                        sents.push(s);
                        return '<span class="tts-sent" data-sent="' + i + '">' + esc(s) + '</span> ';
                    }).join('');
                } else {
                    var from = sents.length;
                    parts.forEach(function (s) { sents.push(s); });
                    el.classList.add('tts-sent');
                    el.setAttribute('data-sent', String(from));
                    el.setAttribute('data-sent-end', String(sents.length - 1));
                }
            });
            return sents;
        }
        return {
            supported: supported,
            state: state,
            mount: mount,
            attach: attach,
            collectSentences: collectSentences,
            start: start,
            toggle: toggle,
            stop: stop,
            hardStop: hardStop,
            cycleRate: cycleRate,
            setRate: setRate,
            splitSentences: splitSentences,
            rates: RATES
        };
    })();

    /* ============================================================
       8. Article renderer
       ============================================================ */
    var ARTICLE_SECTIONS = [
        ['event', 'What happened?'],
        ['data', 'Important facts and figures'],
        ['background', 'Background and conceptual explanation'],
        ['mechanism', 'How does it work?'],
        ['india', "India's perspective"],
        ['telangana', 'Telangana connection'],
        ['challenges', 'Significance, challenges and way forward'],
        ['upsc', 'UPSC syllabus connection'],
        ['prelimsNotes', 'Prelims takeaways'],
        ['mainsNotes', 'Mains analysis'],
        ['timeline', 'Timeline']
    ];
    var SI_ARTICLE = {
        render: function (root, id) {
            var t = getTopic(id);
            if (!t) {
                document.title = 'Topic not found · SanjanaIAS';
                root.innerHTML = '<div class="panel"><h1>Topic not found</h1>' +
                    '<p class="fine">This research page does not exist in the library.</p>' +
                    '<a class="btn" href="/dashboard">Back to the dashboard</a></div>';
                return;
            }
            SI_STORE.markRead(t.id);
            var bm = SI_STORE.isBookmarked(t.id);
            var note = (SI_STORE.notes()[t.id] || {}).text || '';
            var s = t.sections || {};

            function secHTML(key, label) {
                var val = s[key];
                if (!val) return '';
                if (Array.isArray(val) && !val.length) return '';
                if (typeof val === 'string' && (val.indexOf('has not been written yet') > -1 || val.indexOf('Auto-classified under') > -1)) return '';
                var body = '';
                if (key === 'timeline' && Array.isArray(val)) {
                    body = '<ul class="timeline">' + val.map(function (e) { return '<li><time>' + fmtDateTime(e.date) + '</time>' + esc(e.text) + '</li>'; }).join('') + '</ul>';
                } else if (key === 'data' && Array.isArray(val)) {
                    body = '<dl class="kv">' + val.map(function (d) { return '<dt>' + esc(d.label) + '</dt><dd>' + esc(d.value) + '</dd>'; }).join('') + '</dl>';
                } else if (Array.isArray(val)) {
                    body = '<ul>' + val.map(function (v) { return '<li>' + esc(v) + '</li>'; }).join('') + '</ul>';
                } else {
                    body = '<p>' + esc(val) + '</p>';
                }
                return '<section class="art-sec" id="sec-' + key + '"><h2>' + esc(label) + '</h2>' + body + '</section>';
            }

            function practiceHTML() {
                var qs = generateDynamicQuestions(t);
                var p = [qs.prelims];
                var m = [qs.mains];
                if (!p.length && !m.length) return '';
                var out = '<section class="art-sec" id="sec-practice"><h2>Practice questions</h2>';
                if (p.length) {
                    out += '<h3>Prelims</h3><ol>' + p.map(function (q) { return '<li>' + esc(q.question).replace(/\r?\n/g, '<br>') + '</li>'; }).join('') + '</ol>' +
                        '<a class="btn" href="/prelims">Attempt these MCQs</a>';
                }
                if (m.length) {
                    out += '<h3 style="margin-top:16px">Mains</h3><ol>' + m.map(function (q) { return '<li>' + esc(q.question) + ' <span class="fine">(' + q.marks + ' marks)</span></li>'; }).join('') + '</ol>' +
                        '<a class="btn" href="/mains">Write an answer</a>';
                }
                return out + '</section>';
            }

            function sourcesHTML() {
                var list = t.sources || [];
                var out = '<section class="art-sec" id="sec-references"><h2>References</h2>';
                if (list.length) {
                    out += '<ul class="src-list">' + list.map(function (sr) {
                        var typeLabel = sr.type === 'primary' ? 'Official/Primary' : 'Reporting/Secondary';
                        return '<li style="margin-bottom: 12px;"><span class="src-type" style="background: var(--accent-soft); color: var(--accent);">' + esc(typeLabel) + '</span>' +
                            '<a href="' + esc(sr.url) + '" target="_blank" rel="noopener noreferrer" style="font-weight: 600; display: block; margin: 4px 0;">' + esc(sr.title) + '</a>' +
                            '<span class="fine">Publisher: ' + esc(sr.publisher) + (sr.date ? ' | Published: ' + fmtDateTime(sr.date) : '') + '</span></li>';
                    }).join('') + '</ul>';
                } else {
                    out += '<p class="fine">No sources recorded.</p>';
                }
                out += '<p class="fine" style="margin-top: 16px; border-top: 1px dashed var(--border); padding-top: 12px;">* Note: Two outlets repeating the same agency report are not treated as independent confirmations.</p></section>';
                return out;
            }

            root.innerHTML =
                '<div id="readingProgress"></div>' +
                '<article>' +
                '<header class="article-head">' +
                '<div class="chips"><span class="chip">' + esc(regionLabel(t.region)) + '</span>' + chips(t) + '</div>' +
                '<h1>' + esc(t.title) + '</h1>' +
                '<div class="lede summary-lede">' + summaryPointsHTML(t) + '</div>' +
                '<div class="article-meta">' +
                '<span>Published ' + fmtDateTime(t.published) + '</span><span>·</span>' +
                '<span>Last updated ' + fmtDateTime(t.updated || t.published) + '</span><span>·</span>' +
                '<span>' + (t.readTime || 5) + ' min read</span><span>·</span>' +
                '<span>' + (t.sources || []).length + ' references</span>' +
                (t.importance ? '<span>·</span><span>Relevance score ' + t.importance + '/100</span>' : '') +
                '</div>' +
                (t.curated ? '' : '<div class="banner">Auto-collected item. The summary is derived from the publisher description and has not been editorially verified.</div>') +
                '<img class="article-hero" src="' + esc(topicImage(t)) + '" alt="" onerror="this.onerror=null; this.src=\'' + getFallbackImage(t.region, t.id) + '\'">' +
                '<p class="img-credit">' + esc(t.imageCredit || 'SanjanaIAS category illustration') + '</p>' +
                '<div class="article-actions">' +
                '<button class="btn ' + (bm ? 'btn-primary' : '') + '" id="bmBtn" type="button">' + (bm ? '★ Saved' : '☆ Save to library') + '</button>' +
                (SI_SPEECH.supported ? '<button class="btn tts-btn" id="ttsBtn" type="button" aria-label="Read this article aloud"><span class="tts-ico" aria-hidden="true">🔊</span><span class="tts-label">Read aloud</span></button>' +
                    '<button class="btn tts-rate" id="ttsRate" type="button" aria-label="Change reading speed" title="Change reading speed">1×</button>' : '') +
                '<a class="btn" href="/ai-tutor">Ask Sanjana AI about this</a>' +
                '<a class="btn" href="/prelims">Practise Prelims</a>' +
                '</div>' +
                '</header>' +
                '<div class="article-layout">' +
                '<div class="article-body">' +
                (t.whyItMatters && t.whyItMatters.indexOf('Add an editorial note') === -1 ? '<section class="art-sec" id="sec-why"><h2>Why it matters for UPSC</h2><p>' + esc(t.whyItMatters) + '</p></section>' : '') +
                ARTICLE_SECTIONS.map(function (pair) { return secHTML(pair[0], pair[1]); }).join('') +
                practiceHTML() +
                sourcesHTML() +
                '<section class="art-sec" id="sec-notes"><h2>My notes</h2>' +
                '<textarea id="noteBox" rows="5" placeholder="Write what you want to remember about this topic…">' + esc(note) + '</textarea>' +
                '<p class="fine">' + (SI_AUTH.user ? 'Notes are securely saved to your account.' : 'Log in to save notes to your account.') + '</p>' +
                '</section>' +
                '</div>' +
                '<nav class="toc" aria-label="On this page"><strong>On this page</strong>' +
                (t.whyItMatters && t.whyItMatters.indexOf('Add an editorial note') === -1 ? '<a href="#sec-why" data-scroll-to="sec-why">Why it matters</a>' : '') +
                ARTICLE_SECTIONS.filter(function (p) {
                    var val = s[p[0]];
                    return val && (!Array.isArray(val) || val.length > 0);
                }).map(function (p) {
                    return '<a href="#sec-' + p[0] + '" data-scroll-to="sec-' + p[0] + '">' + esc(p[1]) + '</a>';
                }).join('') +
                '<a href="#sec-references" data-scroll-to="sec-references">References</a>' +
                '<a href="#sec-notes" data-scroll-to="sec-notes">My notes</a>' +
                '</nav>' +
                '</div>' +
                '</article>';

            document.getElementById('bmBtn').addEventListener('click', function () {
                if (!SI_AUTH.user) { _requireLogin('bookmark'); return; }
                var on = SI_STORE.toggleBookmark(t.id);
                this.textContent = on ? '★ Saved' : '☆ Save to library';
                this.classList.toggle('btn-primary', on);
                toast(on ? 'Saved to My Library.' : 'Removed from My Library.');
            });

            /* Read-aloud wiring — delegated to the speech module so the
               behaviour stays identical everywhere it is mounted. */
            var ttsBtn = document.getElementById('ttsBtn');
            if (ttsBtn && SI_SPEECH.supported) {
                SI_SPEECH.attach(ttsBtn, root);
                var rateBtn = document.getElementById('ttsRate');
                if (rateBtn) {
                    var syncRate = function () { rateBtn.textContent = SI_SPEECH.state.rate + '×'; };
                    syncRate();
                    rateBtn.addEventListener('click', function () {
                        SI_SPEECH.cycleRate();
                        syncRate();
                    });
                }
            }
            var box = document.getElementById('noteBox');
            box.addEventListener('blur', function () {
                SI_STORE.saveNote(t.id, box.value);
                toast(SI_AUTH.user ? 'Note saved.' : 'Note saved locally (log in to sync).');
            });
            document.title = t.title + ' · SanjanaIAS';

            var progressBar = document.getElementById('readingProgress');
            if (progressBar) {
                if (window._scrollHandler) window.removeEventListener('scroll', window._scrollHandler);
                window._scrollHandler = function () {
                    var winScroll = document.body.scrollTop || document.documentElement.scrollTop;
                    var height = document.documentElement.scrollHeight - document.documentElement.clientHeight;
                    var scrolled = (winScroll / height) * 100;
                    progressBar.style.width = scrolled + "%";
                };
                window.addEventListener('scroll', window._scrollHandler);
            }
        }
    };

    /* ============================================================
       9. Tutor + Revision
       ============================================================ */
    function findTopicByFragment(frag) {
        if (!frag) return null;
        var lower = frag.toLowerCase().trim();
        var hit = allTopics().filter(function (t) { return t.id.toLowerCase() === lower; })[0];
        if (hit) return hit;
        hit = allTopics().filter(function (t) { return t.title.toLowerCase().indexOf(lower) > -1; })[0];
        if (hit) return hit;
        var results = SI_SEARCH.query(lower, { limit: 1 });
        return results.length ? results[0].topic : null;
    }
    function topicsIn(region) {
        return allTopics().filter(function (t) {
            return t.region === region || (Array.isArray(t.regions) && t.regions.indexOf(region) > -1);
        });
    }
    function topicsWithPaper(paper) {
        return allTopics().filter(function (t) { return (t.gsPapers || []).indexOf(paper) > -1; });
    }
    function topicsInCategory(cat) {
        var c = (cat || '').toLowerCase();
        return allTopics().filter(function (t) {
            var text = ((t.category || '') + ' ' + (t.tags || []).join(' ')).toLowerCase();
            return c && text.indexOf(c) > -1;
        });
    }
    function rankedTopics() { return byImportance(allTopics()); }

    var R = {
        para: function (s) { return '<p>' + esc(s) + '</p>'; },
        bullets: function (items) {
            if (!items || !items.length) return '';
            return '<ul>' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
        },
        numbered: function (items) {
            if (!items || !items.length) return '';
            return '<ol>' + items.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>';
        },
        timeline: function (items) {
            if (!items || !items.length) return '';
            return '<ol>' + items.map(function (e) {
                return '<li><strong>' + esc(e.date) + '</strong> — ' + esc(e.text) + '</li>';
            }).join('') + '</ol>';
        },
        kv: function (pairs) {
            if (!pairs.length) return '';
            return '<dl class="kv">' + pairs.map(function (p) {
                return '<dt>' + esc(p[0]) + '</dt><dd>' + esc(p[1]) + '</dd>';
            }).join('') + '</dl>';
        },
        table: function (headers, rows) {
            var out = '<table class="cmp-table"><thead><tr>';
            headers.forEach(function (h) { out += '<th>' + esc(h) + '</th>'; });
            out += '</tr></thead><tbody>';
            rows.forEach(function (row) {
                out += '<tr>';
                row.forEach(function (c) { out += '<td>' + esc(c) + '</td>'; });
                out += '</tr>';
            });
            return out + '</tbody></table>';
        },
        chips: function (t) { return '<div class="chips">' + chips(t) + '</div>'; },
        mcq: function (q) {
            return '<p><strong>' + esc(q.question).replace(/\n/g, '<br>') + '</strong></p>' +
                '<ol type="a">' + q.options.map(function (o) { return '<li>' + esc(o) + '</li>'; }).join('') + '</ol>' +
                '<p class="fine"><em>Explanation:</em> ' + esc(q.explanation) + '</p>';
        },
        mainsSkeleton: function (q) {
            return '<p><strong>' + q.marks + ' marks · ' + esc(q.paper) + '</strong></p>' +
                '<p>' + esc(q.question) + '</p>' +
                '<p class="fine">Structure:</p><ol>' +
                '<li><strong>Intro:</strong> ' + esc(q.approach.intro) + '</li>' +
                q.approach.body.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') +
                '<li><strong>Conclusion:</strong> ' + esc(q.approach.conclusion) + '</li></ol>';
        }
    };

    var H = {
        summary: function (ctx) {
            var t = ctx.topic;
            var pts = SI_SUMMARY.points(t);
            var out = R.chips(t) +
                '<h4>Summary in three points</h4>' +
                '<ul class="summary-points">' + pts.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
            if (t.whyItMatters && t.whyItMatters.indexOf('Add an editorial note') === -1) {
                out += '<h4>Why it matters</h4>' + R.para(stripHtml(t.whyItMatters));
            }
            return out + relatedBlock(t);
        },
        oneLiner: function (ctx) {
            var t = ctx.topic;
            var line = t.whyItMatters
                ? stripHtml(t.whyItMatters).split(/[.!?]/)[0]
                : stripHtml(t.summary).split(/[.!?]/)[0];
            return R.chips(t) + '<p><strong>In one line:</strong> ' + esc(line) + '.</p>';
        },
        eli5: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            var out = R.chips(t) + R.para('In simple words: ' + stripHtml(t.summary));
            if (s.prelimsNotes && s.prelimsNotes.length) {
                out += '<h4>Remember just this</h4>' + R.bullets(s.prelimsNotes.slice(0, 3));
            }
            return out + relatedBlock(t, 2);
        },
        definition: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            return R.chips(t) + R.para((s.event || t.summary) ? 'Definition: ' + stripHtml(s.event || t.summary) : 'No definition recorded.');
        },
        list: function (ctx) {
            var items = ctx.topics.map(function (t) { return t.title; });
            return '<p>Found ' + items.length + ' topic' + (items.length === 1 ? '' : 's') + ':</p>' + R.bullets(items);
        },
        dataPoints: function (ctx) {
            var t = ctx.topic;
            var data = (t.sections && t.sections.data) || [];
            if (!data.length) return R.chips(t) + '<p class="fine">No structured data points recorded for this topic.</p>';
            return R.chips(t) + '<h4>Key figures</h4>' + R.kv(data.map(function (d) { return [d.label, d.value]; }));
        },
        timeline: function (ctx) {
            var t = ctx.topic;
            var tl = (t.sections && t.sections.timeline) || [];
            return R.chips(t) + '<h4>Timeline</h4>' +
                (tl.length ? R.timeline(tl) : '<p class="fine">No timeline recorded. Summary: ' + esc(stripHtml(t.summary)) + '</p>');
        },
        location: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            return R.chips(t) + R.para(s.geography || ('Primary region: ' + regionLabel(t.region)));
        },
        why: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            var out = R.chips(t);
            if (s.causes) out += '<h4>What caused it</h4>' + R.para(s.causes);
            if (t.whyItMatters) out += '<h4>Why it matters</h4>' + R.para(stripHtml(t.whyItMatters));
            if (s.upsc) out += '<h4>UPSC connection</h4>' + R.para(s.upsc);
            if (!s.causes && !t.whyItMatters && !s.upsc) out += R.para(stripHtml(t.summary));
            return out + relatedBlock(t, 2);
        },
        causes: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.causes || 'No causes recorded.');
        },
        consequences: function (ctx) {
            var s = ctx.topic.sections || {};
            var items = [];
            if (s.challenges) items.push(s.challenges);
            if (s.india) items.push('India angle: ' + s.india);
            if (s.telangana) items.push('Telangana angle: ' + s.telangana);
            return R.chips(ctx.topic) +
                (items.length ? '<h4>Consequences / implications</h4>' + R.bullets(items) : R.para(stripHtml(ctx.topic.summary)));
        },
        background: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            var out = R.chips(t) + R.para(stripHtml(s.background || t.summary));
            if (s.timeline && s.timeline.length) out += '<h4>Timeline</h4>' + R.timeline(s.timeline);
            return out + relatedBlock(t, 2);
        },
        indiaAngle: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            var out = R.chips(t) + R.para(s.india || 'No India-specific implication recorded yet.');
            if (s.telangana) out += '<h4>Telangana angle</h4>' + R.para(s.telangana);
            return out + relatedBlock(t, 2);
        },
        telanganaAngle: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.telangana || 'No Telangana-specific angle recorded.');
        },
        globalAngle: function (ctx) {
            var t = ctx.topic;
            var global = topicsIn('world').filter(function (x) { return x.id !== t.id; }).slice(0, 3);
            return R.chips(t) + R.para('Global context — related world-affairs items:') +
                R.bullets(global.map(function (g) { return g.title; })) + relatedBlock(t, 2);
        },
        stakeholders: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.stakeholders || 'No stakeholders recorded.');
        },
        challenges: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.challenges || 'No challenges recorded.');
        },
        solutions: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.solutions || 'No solutions recorded.');
        },
        prosCons: function (ctx) {
            var t = ctx.topic;
            var s = t.sections || {};
            var pros = [], cons = [];
            if (s.solutions) pros.push(s.solutions);
            if (t.whyItMatters) pros.push(stripHtml(t.whyItMatters));
            if (s.challenges) cons.push(s.challenges);
            return R.chips(t) + '<h4>Positives</h4>' + R.bullets(pros) + '<h4>Concerns</h4>' + R.bullets(cons);
        },
        criticism: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.challenges || 'No critical concerns recorded.') +
                '<p class="fine">Counter-argument: consider equity, implementation, and second-order effects.</p>';
        },
        future: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + R.para(s.solutions || 'No forward-looking solutions recorded yet.');
        },
        recommendation: function (ctx) {
            var s = ctx.topic.sections || {};
            return R.chips(ctx.topic) + '<h4>Way forward</h4>' + R.para(s.solutions || 'No recommendations recorded.');
        },
        compare: function (ctx) {
            var a = ctx.topics[0], b = ctx.topics[1];
            if (!b) return H.summary({ topic: a });
            var rows = [
                ['Region', regionLabel(a.region), regionLabel(b.region)],
                ['Category', a.category || '—', b.category || '—'],
                ['GS Paper', (a.gsPapers || []).join(', ') || '—', (b.gsPapers || []).join(', ') || '—'],
                ['Summary', truncate(stripHtml(a.summary), 120), truncate(stripHtml(b.summary), 120)]
            ];
            return '<h3>Comparing two topics</h3>' +
                '<p><strong>A:</strong> ' + esc(a.title) + '</p>' +
                '<p><strong>B:</strong> ' + esc(b.title) + '</p>' +
                R.table(['Attribute', 'A', 'B'], rows);
        },
        contrastRegions: function () {
            var world = topicsIn('world').slice(0, 3);
            var india = topicsIn('india').slice(0, 3);
            return '<h4>World focus</h4>' + R.bullets(world.map(function (t) { return t.title; })) +
                '<h4>India focus</h4>' + R.bullets(india.map(function (t) { return t.title; }));
        },
        mostImportant: function () {
            var t = rankedTopics()[0];
            return H.summary({ topic: t }) + sourceFooter(t);
        },
        prelimsMcq: function (ctx) {
            var out = '<h3>Prelims practice</h3>';
            ctx.topics.slice(0, 3).forEach(function (t) { out += R.mcq(generateDynamicQuestions(t).prelims); });
            return out + '<p><a class="btn" href="/prelims">Attempt with explanations →</a></p>';
        },
        prelimsStatements: function (ctx) {
            return '<h4>Statement-based question</h4>' + R.mcq(generateDynamicQuestions(ctx.topic).prelims);
        },
        mainsQuestion: function (ctx) {
            var out = '<h3>Mains practice</h3>';
            ctx.topics.slice(0, 2).forEach(function (t) { out += R.mainsSkeleton(generateDynamicQuestions(t).mains); });
            return out + '<p><a class="btn" href="/mains">Write an answer →</a></p>';
        },
        mainsSkeleton: function (ctx) {
            return R.mainsSkeleton(generateDynamicQuestions(ctx.topic).mains);
        },
        mainsEssay: function (ctx) {
            var t = ctx.topic;
            return '<h4>Essay angle</h4>' +
                R.para('Explore "' + t.title + '" — trace causes, weigh consequences, argue a clear position. Use the topic as the spine of a 1,000-word essay.') + R.chips(t);
        },
        interviewQuestion: function (ctx) {
            var t = ctx.topic;
            return '<h4>Interview probe</h4>' +
                R.para('If asked about "' + t.title + '" in 30 seconds, structure as: what → why → what next.') +
                R.chips(t) + R.para(stripHtml(t.summary));
        },
        syllabusMapping: function (ctx) {
            var t = ctx.topic;
            var gs = (t.gsPapers || []).join(' · ') || 'No paper tagged';
            var s = t.sections || {};
            var out = R.chips(t) + '<p><strong>Maps to:</strong> ' + esc(gs) + ' · <strong>Category:</strong> ' + esc(t.category || 'General') + '</p>';
            if (s.upsc) out += '<h4>How to use this in an answer</h4>' + R.para(s.upsc);
            if (s.prelimsNotes && s.prelimsNotes.length) out += '<h4>Facts for Prelims</h4>' + R.bullets(s.prelimsNotes.slice(0, 5));
            return out;
        },
        pyqAnalogy: function (ctx) {
            var t = ctx.topic;
            return '<h4>Likely PYQ analogy</h4>' +
                R.para('A PYQ of similar shape: "Evaluate the significance of ' + t.title.toLowerCase() + '." (250 words)') + R.chips(t);
        },
        related: function (ctx) {
            var rel = SI_SEARCH.related(ctx.topic, 5);
            return '<h4>Related in the library</h4>' + R.bullets(rel.map(function (r) { return r.title; }));
        },
        sources: function (ctx) {
            var srcs = ctx.topic.sources || [];
            if (!srcs.length) return R.chips(ctx.topic) + '<p class="fine">No sources recorded.</p>';
            return '<h4>Sources</h4><ul class="src-list">' + srcs.map(function (s) {
                return '<li><span class="src-type">' + esc(s.type || 'source') + '</span>' +
                    '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.title) + '</a></li>';
            }).join('') + '</ul>';
        },
        stats: function (region) {
            var all = region ? topicsIn(region) : allTopics();
            return '<h4>Library stats' + (region ? ' (' + regionLabel(region) + ')' : '') + '</h4>' + R.kv([
                ['Total topics', String(all.length)],
                ['World', String(topicsIn('world').length)],
                ['India', String(topicsIn('india').length)],
                ['Telangana', String(topicsIn('telangana').length)],
                ['Last updated', all[0] ? fmtDate(all[0].published) : '—']
            ]);
        },
        greeting: function () {
            var weekTopics = allTopics().filter(function (t) {
                return (t.published || '').slice(0, 10) >= getWeekAgoLocal() || t.curated;
            });
            var recent = byImportance(weekTopics).slice(0, 3);

            var out = '<p>Hello! I am Sanjana AI. How can I help you today?</p>';
            out += '<p>I am fully synced with the library from <strong>the last 7 days</strong>. I can explain topics, map them to the syllabus, or generate practice questions.</p>';

            if (recent.length) {
                out += '<h4>Here are the top topics from the past week:</h4>';
                out += '<ul>' + recent.map(function (t) {
                    return '<li><a href="/article/' + encodeURIComponent(t.id) + '">' + esc(t.title) + '</a></li>';
                }).join('') + '</ul>';
            }

            out += '<p>Ask me anything about these, or type <strong>"help"</strong> to see what I can do.</p>';
            return out;
        },
        help: function () {
            return '<h4>What I can answer</h4>' + R.bullets([
                'Explain — "tell me about <topic>"',
                'Why — "why is <topic> important"',
                'Background or timeline',
                'India / Telangana angle',
                'Syllabus — "which GS paper"',
                'Prelims MCQs — "give me a prelims MCQ"',
                'Mains questions — "give me a mains question"',
                'Compare — "<A> vs <B>"',
                'Statistics — "how many topics today"',
                'Related — "what is related to <topic>"'
            ]) + '<p class="fine">I only answer from content already collected here. I don\'t browse the internet.</p>';
        }
    };

    var INTENTS = [
        { name: 'greeting', patterns: [/^(hi|hello|hey|greetings|namaste)[\s!?.,]*$/, /^good (morning|afternoon|evening)[\s!?.,]*$/, /^who are you[\s!?.,]*$/], handler: 'greeting' },
        { name: 'help', patterns: [/^help\b/, /what can you do/, /capabilities/], handler: 'help' },
        { name: 'stats', patterns: [/how many (?:topics|articles)/, /\bstats\b/, /\bcount\b/], handler: 'stats' },
        { name: 'compare', patterns: [/\bcompare\b/, /\bvs\.? /, /\bdifference between\b/, /\bcontrast\b/], handler: 'compare' },
        { name: 'contrastRegions', patterns: [/world vs india/, /india vs world/, /compare regions/], handler: 'contrastRegions' },
        { name: 'mostImportant', patterns: [/top \d+/, /most important/, /rank(?:ing)?/], handler: 'mostImportant' },
        { name: 'prelimsMcq', patterns: [/prelims mcq/, /give me.*mcq/, /practice mcq/, /quiz me/, /objective question/], handler: 'prelimsMcq' },
        { name: 'prelimsStatements', patterns: [/statement based/, /assertion reason/], handler: 'prelimsStatements' },
        { name: 'mainsQuestion', patterns: [/mains question/, /give me.*mains/, /practice.*mains/, /15 marks/], handler: 'mainsQuestion' },
        { name: 'mainsSkeleton', patterns: [/mains skeleton/, /answer structure/, /how to write.*answer/], handler: 'mainsSkeleton' },
        { name: 'mainsEssay', patterns: [/\bessay\b/, /essay angle/], handler: 'mainsEssay' },
        { name: 'interviewQuestion', patterns: [/interview question/, /interview probe/], handler: 'interviewQuestion' },
        { name: 'pyqAnalogy', patterns: [/previous year|pyq|past question/], handler: 'pyqAnalogy' },
        { name: 'timeline', patterns: [/timeline/, /chronology/, /when did/, /sequence of events/], handler: 'timeline' },
        { name: 'indiaAngle', patterns: [/affect india/, /impact on india/, /india'?s? (?:interest|perspective|stand|position)/], handler: 'indiaAngle' },
        { name: 'telanganaAngle', patterns: [/telangana angle/, /telangana perspective/, /telangana connection/], handler: 'telanganaAngle' },
        { name: 'globalAngle', patterns: [/global angle/, /world perspective/, /global context/], handler: 'globalAngle' },
        { name: 'syllabusMapping', patterns: [/syllabus/, /gs paper/, /which paper/, /paper 1|paper 2|paper 3|paper 4/], handler: 'syllabusMapping' },
        { name: 'causes', patterns: [/\bcauses?\b/, /what led to/, /what caused/], handler: 'causes' },
        { name: 'consequences', patterns: [/consequences?/, /implications?/, /impact of/, /effects? of/], handler: 'consequences' },
        { name: 'background', patterns: [/background/, /history/, /context/, /precedent/, /why did/], handler: 'background' },
        { name: 'stakeholders', patterns: [/stakeholders?/, /who is involved/, /key actors/], handler: 'stakeholders' },
        { name: 'challenges', patterns: [/challenges?/, /obstacles?/, /problems?/, /concerns?/], handler: 'challenges' },
        { name: 'solutions', patterns: [/solutions?/, /way forward/, /remedy/, /fix/], handler: 'solutions' },
        { name: 'prosCons', patterns: [/pros and cons/, /advantages and disadvantages/, /strengths? and weaknesses?/], handler: 'prosCons' },
        { name: 'criticism', patterns: [/criticism/, /critique/, /limitations?/, /weakness/], handler: 'criticism' },
        { name: 'future', patterns: [/future/, /what next/, /prospects/], handler: 'future' },
        { name: 'recommendation', patterns: [/recommend/, /what should (?:be done|india do)/, /suggest/], handler: 'recommendation' },
        { name: 'dataPoints', patterns: [/data/, /figures/, /statistics on/, /numbers/], handler: 'dataPoints' },
        { name: 'location', patterns: [/where (?:is|are)/, /location of/, /geography/], handler: 'location' },
        { name: 'definition', patterns: [/what is a\b/, /what is the\b/, /definition of/, /meaning of/], handler: 'definition' },
        { name: 'related', patterns: [/related to/, /similar topics/, /what else/], handler: 'related' },
        { name: 'sources', patterns: [/sources?/, /citations?/, /references?/, /where did you (?:get|find)/], handler: 'sources' },
        { name: 'eli5', patterns: [/simpl/, /easy/, /beginner/, /layman/, /eli5/, /in simple words/, /tl;?dr/], handler: 'eli5' },
        { name: 'oneLiner', patterns: [/one line/, /in one sentence/], handler: 'oneLiner' },
        { name: 'list', patterns: [/list (?:all|the)/, /show (?:all|me)/, /enumerate/], handler: 'list' },
        { name: 'why', patterns: [/why (?:is|does|did|should|this)/, /significance/, /importance/, /matters?/, /relevance/], handler: 'why' },
        { name: 'summary', patterns: [/^(?:what|tell me about|explain|summar)/, /\boverview\b/, /\bsummar(y|ize)\b/], handler: 'summary' }
    ];

    function matchIntent(q) {
        var s = q.toLowerCase();
        for (var i = 0; i < INTENTS.length; i++) {
            for (var j = 0; j < INTENTS[i].patterns.length; j++) {
                if (INTENTS[i].patterns[j].test(s)) return INTENTS[i];
            }
        }
        return { name: 'summary', handler: 'summary' };
    }

    function extractParams(q) {
        var s = q.toLowerCase();
        var params = { q: q };
        if (/\b(world|international|global)\b/.test(s)) params.region = 'world';
        else if (/\btelangana\b/.test(s)) params.region = 'telangana';
        else if (/\bindia\b/.test(s)) params.region = 'india';

        var paper = s.match(/\bgs\s*(i{1,3}|iv)\b/i);
        if (paper) params.paper = 'GS ' + paper[1].toUpperCase();

        var vs = q.match(/(.+?)\s+(?:vs\.?|versus)\s+(.+)/i);
        if (vs) { params.compareA = vs[1].trim(); params.compareB = vs[2].trim(); }
        var cmp = q.match(/compare\s+(.+?)\s+(?:and|with|to)\s+(.+)/i);
        if (cmp && !params.compareA) { params.compareA = cmp[1].trim(); params.compareB = cmp[2].trim(); }
        return params;
    }

    function selectTopics(intent, params) {
        if (intent.handler === 'compare' && params.compareA && params.compareB) {
            return [findTopicByFragment(params.compareA), findTopicByFragment(params.compareB)].filter(Boolean);
        }
        if (intent.handler === 'list') {
            if (params.region) return topicsIn(params.region);
            if (params.paper) return topicsWithPaper(params.paper);
            return allTopics();
        }
        if (['stats', 'help', 'contrastRegions', 'mostImportant'].indexOf(intent.handler) > -1) {
            return allTopics();
        }
        var hits = SI_SEARCH.query(params.q, { limit: 3 });
        if (hits.length) return hits.map(function (h) { return h.topic; });
        /* No retrieval hit. Do NOT silently substitute an unrelated top topic
           (that reads as a confident hallucination). Return empty so the
           tutor can honestly say it is not in the library. Generic framings
           ("what is the syllabus?", "what's new today") still fall back to the
           most important topics because they are about the collection itself. */
        var generic = /^(what|which|show|list|tell|explain)\b.*\b(topics?|news|highlights?|today|today's|this week|library|collection|important)\b/i.test(params.q || '');
        if (generic) return rankedTopics().slice(0, 3);
        return [];
    }

    function sourceFooter(t) {
        var srcs = (t && t.sources ? t.sources : []).filter(function (s) { return s.publisher; }).slice(0, 3);
        var srcPart = srcs.length
            ? 'Sources: ' + srcs.map(function (s) {
                return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.publisher) + '</a>';
            }).join(' · ') + ' — '
            : '';
        return '<div class="src">' + srcPart + 'Grounded in the SanjanaIAS library.</div>';
    }
    function relatedBlock(t, limit) {
        var rel = SI_SEARCH.related(t, limit || 3);
        if (!rel.length) return '';
        return '<h4>Related in the library</h4>' +
            '<ul>' + rel.map(function (r) {
                return '<li><a href="/article/' + encodeURIComponent(r.id) + '">' + esc(r.title) + '</a></li>';
            }).join('') + '</ul>';
    }
    function notFound(q) {
        return {
            html:
                '<h3>Not in the library yet</h3>' +
                '<p>I couldn\'t match <em>' + esc(q) + '</em> to any collected topic.</p>' +
                '<p>I answer only from content already here — I don\'t browse the internet and I don\'t invent facts.</p>' +
                '<h4>Try one of these</h4>' +
                '<ul>' + rankedTopics().slice(0, 4).map(function (t) {
                    return '<li><a href="/article/' + encodeURIComponent(t.id) + '">' + esc(t.title) + '</a></li>';
                }).join('') + '</ul>' +
                '<p class="fine">Or type "help" to see what I can answer.</p>'
        };
    }

    /* ----------------------------------------------------------------
       Sanjana AI tutor — retrieval-augmented answer engine
       ----------------------------------------------------------------
       Pipeline (mirrors a production RAG service, all on-device):
         1. intent   — regex router picks a handler (37 intents)
         2. memory   — deictic follow-ups ("what are its challenges?")
                       resolve to the topic the user was last discussing
         3. retrieve — BM25 + concept expansion selects grounding topics
         4. compose  — handler renders HTML strictly from library content
         5. verify   — confidence score + citation footer are attached
       `answer()` returns a structured object (not just HTML):

         { html, intent, topic, topics, confidence, cached, ms, followUps }

       Answers are memoised in an LRU keyed by query + memory + corpus
       signature, so repeat questions are instant.
       ---------------------------------------------------------------- */
    var SI_TUTOR = (function () {
        var history = [];           // [{ q, intent, topicId, at }] — recent turns
        var MAX_HISTORY = 8;
        var cache = { map: {}, order: [], max: 50 };

        function corpusSig() {
            var t = allTopics();
            return t.length + '|' + (t[0] ? t[0].id : '') + '|' + (t.length ? t[t.length - 1].id : '');
        }
        function lastTopic() {
            for (var i = history.length - 1; i >= 0; i--) {
                if (history[i].topicId) {
                    var t = getTopic(history[i].topicId);
                    if (t) return t;
                }
            }
            return null;
        }
        /* Count informative words in a query (stopwords removed). A bare
           follow-up like "what are the challenges?" leaves one content word
           and is therefore safe to bind to the previous topic. */
        function contentWords(q) {
            return _tokens(q).filter(function (w) { return w.length > 2; });
        }
        function referencesPrevious(q) {
            var s = String(q || '').toLowerCase();
            var pronoun = /(^|\s)(it|its|it's|this|that|these|those|they|them|their|the same|the above|previous|earlier)(\s|$|[?.!,;:])/.test(s);
            // A pure intent command with no topic noun ("background",
            // "challenges", "timeline") also reads as a follow-up on the
            // current thread when there is one.
            var pureIntent = contentWords(q).length === 0 || /^(background|context|history|timeline|challenges|criticism|solutions|way forward|pros and cons|consequences|implications|stakeholders|essay|syllabus|sources|one line|definition|eli5|why)\b/.test(s);
            if (!pronoun && !pureIntent) return false;
            // Never hijack an explicit comparison.
            if (/\b(vs\.?|versus|compare)\b/.test(s)) return false;
            return contentWords(q).length <= 2;
        }
        function followUps(intentName, topic) {
            if (!topic) return [
                { label: 'Explain the top topic', q: 'Explain the most important topic' },
                { label: 'Give me 5 Prelims MCQs', q: 'Give me 5 Prelims MCQs' },
                { label: 'Compare India vs World', q: 'Compare World vs India' }
            ];
            var title = topic.title.length > 42 ? topic.title.slice(0, 42) + '…' : topic.title;
            var pool = {
                summary: [['Why does this matter?', 'Why does this matter?'], ['How does it affect India?', 'How does this affect India?'], ['Give me a Prelims MCQ', 'Give me a Prelims MCQ on this']],
                why: [['What are the challenges?', 'What are the challenges?'], ['Show the timeline', 'Timeline'], ['One-line summary', 'One line summary']],
                prelimsMcq: [['Ask a Mains question', 'Give me a Mains question on this'], ['Explain simply', 'Explain in simple words'], ['Show sources', 'Sources']],
                mainsQuestion: [['Answer structure', 'Mains skeleton'], ['Interview probe', 'Interview question'], ['Explain simply', 'Explain in simple words']],
                indiaAngle: [['Telangana angle', 'Telangana angle'], ['Global context', 'Global angle'], ['Way forward', 'What should be done?']],
                default: [['Why does this matter?', 'Why does this matter?'], ['What are the challenges?', 'What are the challenges?'], ['One-line summary', 'One line summary']]
            };
            var picks = pool[intentName] || pool.default;
            return picks.map(function (p) {
                return { label: p[0], q: p[1] + ' — ' + title };
            });
        }
        function confidenceOf(intentName, topics, q, usingMemory) {
            if (intentName === 'help' || intentName === 'stats' || intentName === 'greeting' || intentName === 'contrastRegions' || intentName === 'mostImportant') return 1;
            if (usingMemory) return 0.9;
            if (!topics || !topics.length) return 0.05;
            var hits = SI_SEARCH.query(q, { limit: 1 });
            if (!hits.length) return 0.2;
            return Math.max(0.35, Math.min(0.99, 0.35 + hits[0].score / 22));
        }
        function record(q, intentName, topic) {
            history.push({ q: q, intent: intentName, topicId: topic ? topic.id : null, at: Date.now() });
            if (history.length > MAX_HISTORY) history.shift();
        }
        function cacheGet(key) {
            if (cache.map[key]) return cache.map[key];
            return null;
        }
        function cachePut(key, val) {
            cache.map[key] = val;
            cache.order.push(key);
            if (cache.order.length > cache.max) delete cache.map[cache.order.shift()];
        }

        function answer(q, opts) {
            opts = opts || {};
            var t0 = Date.now();
            q = String(q == null ? '' : q).trim();

            if (allTopics().length === 0) {
                return {
                    html: '<h3>No content yet</h3><p>The library is empty. Please check back once today\'s current affairs are collected.</p>',
                    intent: 'empty', topic: null, topics: [], confidence: 0, cached: false, ms: 0, followUps: []
                };
            }
            if (!q) {
                return { html: notFound(q).html, intent: 'empty', topic: null, topics: [], confidence: 0, cached: false, ms: 0, followUps: followUps('default', null) };
            }

            var intent = matchIntent(q);
            var params = extractParams(q);

            /* ---- Fast paths that don't need topic retrieval ---- */
            var fast = null;
            var fastTopic = null;
            if (intent.handler === 'help') fast = H.help();
            else if (intent.handler === 'stats') fast = H.stats();
            else if (intent.handler === 'contrastRegions') fast = H.contrastRegions();
            else if (intent.handler === 'greeting') fast = H.greeting();
            else if (intent.handler === 'list') fast = null; // list needs topic selection
            else if (intent.handler === 'mostImportant') {
                fast = H.mostImportant();
                // Record which topic was shown so follow-ups ("its challenges?")
                // can resolve against it instead of losing the thread.
                fastTopic = rankedTopics()[0] || null;
            }
            if (fast !== null) {
                record(q, intent.name, fastTopic);
                var fastRes = {
                    html: fast, intent: intent.name,
                    topic: fastTopic ? { id: fastTopic.id, title: fastTopic.title } : null,
                    topics: fastTopic ? [{ id: fastTopic.id, title: fastTopic.title }] : [],
                    confidence: confidenceOf(intent.name, fastTopic ? [fastTopic] : [], q, false), cached: false, ms: Date.now() - t0,
                    followUps: followUps(intent.name, fastTopic)
                };
                return fastRes;
            }

            /* ---- Conversation memory: resolve "it/this/those" ---- */
            var prev = lastTopic();
            var usingMemory = !!(prev && referencesPrevious(q) && !opts.noMemory);
            var memKey = usingMemory ? prev.id : '';

            var cacheKey = corpusSig() + '|' + q.toLowerCase() + '|' + intent.name + '|' + memKey + '|' + (params.region || '') + '|' + (params.paper || '');
            var hit = cacheGet(cacheKey);
            if (hit && !opts.noCache) {
                record(q, hit.intent, hit.topic);
                var copy = Object.assign({}, hit);
                copy.cached = true;
                copy.ms = Date.now() - t0;
                return copy;
            }

            var topics;
            if (usingMemory) {
                // Bind the follow-up to the topic the conversation is about.
                topics = [prev];
            } else {
                topics = selectTopics(intent, params);
            }

            var result;
            if (!topics.length) {
                result = notFound(q);
                result.followUps = followUps('default', null);
                result.confidence = confidenceOf(intent.name, [], q, false);
            } else {
                var ctx = { topic: topics[0], topics: topics, params: params, q: q };
                var html;
                try {
                    html = H[intent.handler](ctx);
                } catch (e) {
                    console.error('[Tutor] handler failed:', intent.name, e);
                    html = '<p>The tutor hit an error building this answer. Try rephrasing.</p>';
                }
                // Extra grounding footer for memory-resolved follow-ups.
                var memNote = usingMemory
                    ? '<p class="fine" style="margin-top:8px;">Answering about <strong>' + esc(truncate(prev.title, 70)) + '</strong> from your previous question.</p>'
                    : '';
                result = {
                    html: memNote + html + sourceFooter(ctx.topic),
                    intent: intent.name,
                    topic: topics[0] ? { id: topics[0].id, title: topics[0].title } : null,
                    topics: topics.map(function (t) { return { id: t.id, title: t.title }; }),
                    confidence: confidenceOf(intent.name, topics, q, usingMemory),
                    cached: false,
                    ms: Date.now() - t0,
                    followUps: followUps(intent.name, topics[0])
                };
            }

            result.intent = result.intent || intent.name;
            result.topic = result.topic || (topics[0] ? { id: topics[0].id, title: topics[0].title } : null);
            result.topics = result.topics || [];
            result.ms = Date.now() - t0;
            cachePut(cacheKey, result);
            record(q, result.intent, result.topic ? getTopic(result.topic.id) : null);
            return result;
        }

        return {
            answer: answer,
            history: function () { return history.slice(); },
            reset: function () { history = []; cache = { map: {}, order: [], max: 50 }; },
            lastTopic: lastTopic
        };
    })();

    var SI_REVISION = {
        render: function (root) {
            var cutoff30 = Date.now() - 30 * 86400000;
            var read = SI_STORE.read();
            var readIds = Object.keys(read)
                .filter(function (id) { return read[id] > cutoff30; })
                .sort(function (a, b) { return read[b] - read[a]; });
            var readTopics = readIds.map(getTopic).filter(Boolean);
            var missedMap = SI_STORE.missed();
            var missedQs = Object.keys(missedMap)
                .filter(function (id) { return missedMap[id] > cutoff30; })
                .map(function (id) {
                    var topicId = id.replace('p-', '');
                    var t = getTopic(topicId);
                    return { id: id, q: t ? generateDynamicQuestions(t).prelims : null };
                });
            var bookmarks = SI_STORE.bookmarks().map(getTopic).filter(Boolean);
            var weekAgo = Date.now() - 7 * 86400000;
            var thisWeek = allTopics().filter(function (t) { return new Date(t.published || 0).getTime() > weekAgo; });

            root.innerHTML =
                '<section class="panel"><div class="panel-head"><h2>Continue reading</h2><span class="chip">' + readTopics.length + ' read</span></div>' +
                (readTopics.length ? '<div class="card-grid">' + readTopics.slice(0, 6).map(card).join('') + '</div>' : '<p class="fine">Nothing read yet.</p>') +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>Questions to retry</h2><span class="chip">' + missedQs.length + '</span></div>' +
                (missedQs.length ? missedQs.map(function (item) {
                    if (!item.q) {
                        return '<div class="list-row"><div class="lr-body"><h3>Question for an expired topic</h3><p class="fine">This topic is no longer available.</p></div>' +
                            '<button class="btn" data-clear="' + esc(item.id) + '" type="button">Mark revised</button></div>';
                    }
                    return '<div class="list-row"><div class="lr-body"><h3>' + esc(item.q.question).replace(/\n/g, '<br>') + '</h3><p>' + esc(item.q.explanation) + '</p></div>' +
                        '<button class="btn" data-clear="' + esc(item.id) + '" type="button">Mark revised</button></div>';
                }).join('') : '<p class="fine">No missed questions.</p>') +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>Saved for later</h2><span class="chip">' + bookmarks.length + '</span></div>' +
                (bookmarks.length ? '<div class="card-grid">' + bookmarks.slice(0, 6).map(card).join('') + '</div>' : '<p class="fine">No bookmarks yet.</p>') +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>This week\'s collection</h2><span class="chip">' + thisWeek.length + '</span></div>' +
                (thisWeek.length ? '<div class="card-grid">' + byImportance(thisWeek).slice(0, 6).map(card).join('') + '</div>' : '<p class="fine">No new topics in the last seven days.</p>') +
                '</section>';

            $$('[data-clear]', root).forEach(function (btn) {
                btn.addEventListener('click', function () {
                    SI_STORE.removeMissed(btn.dataset.clear);
                    toast('Removed from the retry list.');
                    SI_REVISION.render(root);
                });
            });
        }
    };

    /* ============================================================
       10. Pages
       ============================================================ */
    function sectionPage(region, container) {
        var todayStr = getEffectiveToday();
        var topics = allTopics().filter(function (t) {
            return t.region === region || (Array.isArray(t.regions) && t.regions.indexOf(region) > -1);
        });

        container.innerHTML =
            '<header class="page-head">' +
            '<p class="eyebrow">' + esc(region === 'telangana' ? 'State Affairs' : region === 'india' ? 'National Affairs' : 'International Affairs') + '</p>' +
            '<h1>' + esc(regionLabel(region)) + '</h1>' +
            '<p class="lede">' + (region === 'world'
                ? 'Global developments organised by UPSC relevance.'
                : region === 'india'
                    ? 'Parliament, policy, economy, judiciary, science, environment and security.'
                    : 'A dedicated state research desk.') + '</p>' +
            '</header>' +
            '<div class="time-toggle" id="timeToggle" style="margin-bottom: 20px; display: flex; gap: 8px;">' +
            '<button class="btn btn-primary" data-time="daily" type="button">Today</button>' +
            '<button class="btn" data-time="weekly" type="button">This Week</button>' +
            '</div>' +
            '<div class="filter-bar">' +
            '<input type="search" id="localSearch" placeholder="Filter ' + regionLabel(region) + ' topics…" aria-label="Filter">' +
            '<select id="paperFilter" aria-label="Paper"><option value="">All papers</option><option>GS I</option><option>GS II</option><option>GS III</option><option>GS IV</option><option>Prelims</option></select>' +
            '<select id="sortFilter" aria-label="Sort"><option value="date">Newest first</option><option value="importance">Most important</option></select>' +
            '</div>' +
            '<p class="result-count" id="resultCount"></p>' +
            '<div class="card-grid" id="grid"></div>' +
            '<p class="disclaimer">Coverage includes relevant developments.</p>';

        var grid = $('#grid', container);
        var count = $('#resultCount', container);
        var search = $('#localSearch', container);
        var paper = $('#paperFilter', container);
        var sort = $('#sortFilter', container);
        var activeTime = 'daily';

        $('#timeToggle', container).addEventListener('click', function (e) {
            var btn = e.target.closest('button'); if (!btn) return;
            activeTime = btn.dataset.time;
            $$('#timeToggle button', container).forEach(function (b) { b.classList.toggle('btn-primary', b === btn); });
            draw();
        });

        function draw() {
            var list = topics.slice();

            if (activeTime === 'daily') {
                list = list.filter(function (t) { return getLocalDateStr(t.published) === todayStr || getLocalDateStr(t.updated) === todayStr || t.curated; });
            } else if (activeTime === 'weekly') {
                var weekAgo = getWeekAgoLocal();
                list = list.filter(function (t) { return getLocalDateStr(t.published) >= weekAgo || getLocalDateStr(t.updated) >= weekAgo || t.curated; });
            }
            if (paper.value) list = list.filter(function (t) { return (t.gsPapers || []).indexOf(paper.value) > -1; });
            var q = search.value.trim().toLowerCase();
            if (q) list = list.filter(function (t) {
                return (t.title + ' ' + t.summary + ' ' + (t.tags || []).join(' ')).toLowerCase().indexOf(q) > -1;
            });
            list = sort.value === 'importance' ? byImportance(list) : byDate(list);
            grid.innerHTML = list.map(card).join('') || emptyStateHTML(regionLabel(region).toLowerCase());
            count.textContent = list.length + ' topic' + (list.length === 1 ? '' : 's') + ' in ' + regionLabel(region);
        }
        [search, paper, sort].forEach(function (el) { el.addEventListener('input', draw); });
        draw();
    }

    var Pages = {
        dashboard: function (main) {
            var todayStr = getEffectiveToday();
            var weekAgo = getWeekAgoLocal();
            var activeTime = 'daily';

            function renderDash() {
                var allT = allTopics();

                var topics = allT.filter(function (t) {
                    if (activeTime === 'daily') return getLocalDateStr(t.published) === todayStr || getLocalDateStr(t.updated) === todayStr || t.curated;
                    if (activeTime === 'weekly') return getLocalDateStr(t.published) >= weekAgo || getLocalDateStr(t.updated) >= weekAgo || t.curated;
                    return true; // all
                });
                var byRegion = function (r) { return topics.filter(function (t) { return t.region === r || (Array.isArray(t.regions) && t.regions.indexOf(r) > -1); }).length; };
                var ranked = byImportance(topics);
                var tod = ranked[0];

                main.innerHTML =
                    staleFeedBanner() +
                    '<div class="time-toggle" id="dashTimeToggle" style="margin-bottom: 20px; display: flex; gap: 8px;">' +
                    '<button class="btn ' + (activeTime === 'daily' ? 'btn-primary' : '') + '" data-time="daily" type="button">Today</button>' +
                    '<button class="btn ' + (activeTime === 'weekly' ? 'btn-primary' : '') + '" data-time="weekly" type="button">This Week</button>' +
                    '</div>' +
                    '<section class="hero-block">' +
                    '<p class="eyebrow" id="todayLabel"></p>' +
                    '<h1>' + (activeTime === 'daily' ? 'Daily' : activeTime === 'weekly' ? 'Weekly' : 'All-Time') + ' Overview</h1>' +
                    '<p class="lede">Your world. Your nation. Your state. Your preparation.</p>' +
                    (function () {
                        var s = SI_STORE.streak();
                        if (!s) return '';
                        return '<a class="streak-pill" href="/progress" title="Open your progress">🔥 ' + s + '-day streak</a>';
                    })() +
                    '<div class="stat-row">' +
                    '<div class="stat"><strong>' + String(byRegion('world')).padStart(2, '0') + '</strong><span>World topics</span></div>' +
                    '<div class="stat"><strong>' + String(byRegion('india')).padStart(2, '0') + '</strong><span>India topics</span></div>' +
                    '<div class="stat"><strong>' + String(byRegion('telangana')).padStart(2, '0') + '</strong><span>Telangana topics</span></div>' +
                    '</div>' +
                    '</section>' +
                    '<section class="panel"><div class="panel-head"><h2>Most important topics</h2><a class="link" href="/briefing">Full briefing →</a></div>' +
                    '<div class="topic-list">' + (ranked.length ? ranked.slice(0, 5).map(function (t, i) { return listRow(t, i); }).join('') : emptyStateHTML('collected')) + '</div></section>' +
                    '<section class="split">' +
                    '<div class="panel"><div class="panel-head"><h2>Topic of the day</h2></div>' +
                    (tod ? '<a class="tod" href="/article/' + encodeURIComponent(tod.id) + '">' +
                        '<img src="' + esc(topicImage(tod)) + '" alt="" onerror="this.onerror=null; this.src=\'' + getFallbackImage(tod.region, tod.id) + '\'">' +
                        '<div><div class="chips">' + chips(tod) + '</div>' +
                        '<h3>' + esc(tod.title) + '</h3>' + summaryPointsHTML(tod) +
                        '<span class="link">Open complete research →</span></div></a>' : '<p class="fine">No topics yet.</p>') +
                    '</div>' +
                    '<div class="panel"><div class="panel-head"><h2>Preparation plan</h2></div>' +
                    '<ul class="plan">' +
                    '<li><a href="/briefing">Read important topics</a><span>30 min</span></li>' +
                    '<li><a href="/prelims">Prelims practice</a><span>15 min</span></li>' +
                    '<li><a href="/mains">Mains answer practice</a><span>15 min</span></li>' +
                    '</ul>' +
                    '<p class="fine">Design example durations, not prescribed study time.</p>' +
                    '<a class="btn btn-primary block" href="/ai-tutor">Ask Sanjana AI about today\'s news</a>' +
                    '</div>' +
                    '</section>' +
                    '<section class="panel"><div class="panel-head"><h2>Browse by region</h2></div>' +
                    '<div class="region-tiles">' +
                    '<a class="region-tile world" href="/world"><span>World</span><small>' + byRegion('world') + ' topics</small></a>' +
                    '<a class="region-tile india" href="/india"><span>India</span><small>' + byRegion('india') + ' topics</small></a>' +
                    '<a class="region-tile telangana" href="/telangana"><span>Telangana</span><small>' + byRegion('telangana') + ' topics</small></a>' +
                    '</div>' +
                    '</section>' +
                    '<section class="panel"><div class="panel-head"><h2>Latest across SanjanaIAS</h2><a class="link" href="/world">All research →</a></div>' +
                    '<div class="card-grid">' + (topics.length ? byDate(topics).slice(0, 6).map(card).join('') : emptyStateHTML('available')) + '</div></section>' +
                    '<p class="disclaimer">SanjanaIAS is an independent educational platform. It is not affiliated with UPSC or the Government of India.</p>';

                var el = $('#todayLabel');
                if (el) el.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });

                $('#dashTimeToggle').addEventListener('click', function (e) {
                    var btn = e.target.closest('button'); if (!btn) return;
                    activeTime = btn.dataset.time;
                    $$('#dashTimeToggle button').forEach(function (b) { b.classList.toggle('btn-primary', b === btn); });
                    renderDash();
                });
            }

            renderDash();
        },

        weekly: function (main) {
            var weekAgo = getWeekAgoLocal();
            var topics = allTopics().filter(function (t) { return getLocalDateStr(t.published) >= weekAgo || getLocalDateStr(t.updated) >= weekAgo || t.curated; });
            var byRegion = function (r) { return topics.filter(function (t) { return t.region === r; }).length; };
            var ranked = byImportance(topics);
            var tod = ranked[0];

            main.innerHTML =
                '<section class="hero-block">' +
                '<p class="eyebrow" id="weeklyLabel"></p>' +
                '<h1>Weekly Overview</h1>' +
                '<p class="lede">Your world. Your nation. Your state. Your preparation. (Showing news from the last 7 days)</p>' +
                '<div class="stat-row">' +
                '<div class="stat"><strong>' + String(byRegion('world')).padStart(2, '0') + '</strong><span>World topics</span></div>' +
                '<div class="stat"><strong>' + String(byRegion('india')).padStart(2, '0') + '</strong><span>India topics</span></div>' +
                '<div class="stat"><strong>' + String(byRegion('telangana')).padStart(2, '0') + '</strong><span>Telangana topics</span></div>' +
                '</div>' +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>This Week\'s Most Important Topics</h2><a class="link" href="/briefing">Full briefing →</a></div>' +
                '<div class="topic-list">' + ranked.slice(0, 5).map(function (t, i) { return listRow(t, i); }).join('') + '</div></section>' +
                '<section class="split">' +
                '<div class="panel"><div class="panel-head"><h2>Topic of the week</h2></div>' +
                (tod ? '<a class="tod" href="/article/' + encodeURIComponent(tod.id) + '">' +
                    '<img src="' + esc(topicImage(tod)) + '" alt="" onerror="this.onerror=null; this.src=\'' + getFallbackImage(tod.region, tod.id) + '\'">' +
                    '<div><div class="chips">' + chips(tod) + '</div>' +
                    '<h3>' + esc(tod.title) + '</h3>' + summaryPointsHTML(tod) +
                    '<span class="link">Open complete research →</span></div></a>' : '<p class="fine">No topics yet.</p>') +
                '</div>' +
                '<div class="panel"><div class="panel-head"><h2>Weekly preparation plan</h2></div>' +
                '<ul class="plan">' +
                '<li><a href="/briefing">Read important topics</a><span>30 min/day</span></li>' +
                '<li><a href="/prelims">Prelims practice</a><span>15 min/day</span></li>' +
                '<li><a href="/mains">Mains answer practice</a><span>15 min/day</span></li>' +
                '</ul>' +
                '<p class="fine">Design example durations, not prescribed study time.</p>' +
                '<a class="btn btn-primary block" href="/ai-tutor">Ask Sanjana AI about this week\'s news</a>' +
                '</div>' +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>Browse by region</h2></div>' +
                '<div class="region-tiles">' +
                '<a class="region-tile world" href="/world"><span>World</span><small>' + byRegion('world') + ' topics</small></a>' +
                '<a class="region-tile india" href="/india"><span>India</span><small>' + byRegion('india') + ' topics</small></a>' +
                '<a class="region-tile telangana" href="/telangana"><span>Telangana</span><small>' + byRegion('telangana') + ' topics</small></a>' +
                '</div>' +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>Latest across SanjanaIAS</h2><a class="link" href="/world">All research →</a></div>' +
                '<div class="card-grid">' + byDate(topics).slice(0, 6).map(card).join('') + '</div></section>' +
                '<p class="disclaimer">SanjanaIAS is an independent educational platform. It is not affiliated with UPSC or the Government of India. Sample topics marked <em>illustrative</em> demonstrate layout and classification.</p>';

            var el = $('#weeklyLabel');
            if (el) el.textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
        },
        subjects: function (main) {
            var todayStr = getEffectiveToday();
            var activeTime = 'daily';

            var subjects = [
                { name: 'Indian Polity & Governance', keywords: ['polity', 'governance', 'constitution'] },
                { name: 'Indian Economy & Agriculture', keywords: ['economy', 'agriculture', 'banking'] },
                { name: 'Environment & Ecology', keywords: ['environment', 'ecology', 'climate'] },
                { name: 'Science & Technology', keywords: ['science & technology', 'science', 'technology'] },
                { name: 'International Relations', keywords: ['international relations'] },
                { name: 'History, Art & Culture', keywords: ['history', 'art & culture', 'culture'] },
                { name: 'Geography & Disaster Management', keywords: ['geography', 'disaster'] },
                { name: 'Social Issues & Schemes', keywords: ['social', 'welfare', 'scheme'] }
            ];

            function renderSubjects() {
                var html = '<header class="page-head"><p class="eyebrow">UPSC Core Subjects</p><h1>Subject-wise Current Affairs</h1><p class="lede">Current affairs integrated directly across the core syllabus.</p></header>' +
                    '<div class="time-toggle" id="subTimeToggle" style="margin-bottom: 20px; display: flex; gap: 8px;">' +
                    '<button class="btn ' + (activeTime === 'daily' ? 'btn-primary' : '') + '" data-time="daily" type="button">Today</button>' +
                    '<button class="btn ' + (activeTime === 'weekly' ? 'btn-primary' : '') + '" data-time="weekly" type="button">This Week</button>' +
                    '</div>';

                var weekAgo = getWeekAgoLocal();

                var allT = allTopics();

                subjects.forEach(function (subj) {
                    var matchedTopics = allT.filter(function (t) {
                        // Apply Time Filter first
                        if (activeTime === 'daily' && getLocalDateStr(t.published) !== todayStr && getLocalDateStr(t.updated) !== todayStr && !t.curated) return false;
                        if (activeTime === 'weekly' && getLocalDateStr(t.published) < weekAgo && getLocalDateStr(t.updated) < weekAgo && !t.curated) return false;

                        // Apply Subject Filter
                        var text = (t.category + ' ' + (t.tags || []).join(' ')).toLowerCase();
                        return subj.keywords.some(function (k) { return text.indexOf(k) > -1; });
                    });

                    html += '<section class="panel"><div class="panel-head"><h2>' + subj.name + '</h2><span class="chip">' + matchedTopics.length + ' topics</span></div>';
                    if (matchedTopics.length) {
                        html += '<div class="card-grid">' + matchedTopics.slice(0, 6).map(card).join('') + '</div>';
                    } else {
                        html += '<p class="fine" style="text-align: center; padding: 24px; background: var(--surface-2); border-radius: 12px; border: 1px dashed var(--border);">No topics found for this subject today.<br><br><a href="/weekly" class="btn btn-primary btn-sm">Explore Weekly News</a></p>';
                    }
                    html += '</section>';
                });

                main.innerHTML = html;

                $('#subTimeToggle').addEventListener('click', function (e) {
                    var btn = e.target.closest('button'); if (!btn) return;
                    $$('#subTimeToggle button', main).forEach(function (b) { b.classList.toggle('btn-primary', b === btn); });
                    activeTime = btn.dataset.time;
                    renderSubjects();
                });
            }

            renderSubjects();
        },

        world: function (main) { sectionPage('world', main); },

        india: function (main) { sectionPage('india', main); },
        telangana: function (main) { sectionPage('telangana', main); },

        briefing: function (main) {
            var todayStr = getEffectiveToday();
            var allT = allTopics();

            // STRICTLY FILTER FOR TODAY'S NEWS
            var topics = allT.filter(function (t) {
                return getLocalDateStr(t.published) === todayStr || getLocalDateStr(t.updated) === todayStr || t.curated;
            });

            var headerHTML = '<header class="page-head"><p class="eyebrow">Consolidated daily report</p><h1>Daily Briefing</h1>' +
                '<p class="lede">' + new Date().toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) + '</p></header>' +
                staleFeedBanner();

            // IF NO NEWS TODAY, SHOW EMPTY STATE AND STOP
            if (!topics.length) {
                main.innerHTML = headerHTML + emptyStateHTML('available for the briefing');
                return;
            }

            var ranked = byImportance(topics);
            var tod = ranked[0];
            var facts = [];
            topics.forEach(function (t) { (t.sections && t.sections.data || []).forEach(function (d) { facts.push({ data: d, topic: t }); }); });

            main.innerHTML =
                headerHTML +
                '<section class="panel"><div class="panel-head"><h2>Part A — Today\'s most important topics</h2></div>' +
                '<div class="topic-list">' + (ranked.slice(0, 6).map(function (t, i) { return listRow(t, i); }).join('') || '<p class="fine">No topics collected yet.</p>') + '</div></section>' +
                '<section class="panel"><div class="panel-head"><h2>Part B — Geographic summaries</h2></div>' +
                '<div class="three-col">' +
                ['world', 'india', 'telangana'].map(function (r) {
                    var list = byImportance(topics.filter(function (t) { return t.region === r; })).slice(0, 3);
                    return '<div class="mini-col"><h3>' + regionLabel(r) + '</h3><ul class="mini-list">' +
                        (list.length ? list.map(function (t) {
                            return '<li><a href="/article/' + encodeURIComponent(t.id) + '">' + esc(t.title) + '</a></li>';
                        }).join('') : '<li class="fine">Nothing collected yet.</li>') + '</ul></div>';
                }).join('') +
                '</div></section>' +
                '<section class="panel"><div class="panel-head"><h2>Part C — Topic of the day, in depth</h2></div>' +
                (tod ? '<h3>' + esc(tod.title) + '</h3><div class="chips">' + chips(tod) + '</div>' +
                    summaryPointsHTML(tod) +
                    '<p class="fine">' + esc(tod.sections && tod.sections.india || '') + '</p>' +
                    '<a class="btn" href="/article/' + encodeURIComponent(tod.id) + '">Read the full research page</a>'
                    : '<p class="fine">No topic available.</p>') +
                '</section>' +
                '<section class="panel"><div class="panel-head"><h2>Part D — Important facts</h2></div>' +
                '<ul class="fact-list">' +
                (facts.slice(0, 8).map(function (f) {
                    return '<li><strong>' + esc(f.data.label) + ':</strong> ' + esc(f.data.value) +
                        ' <a class="mini-link" href="/article/' + encodeURIComponent(f.topic.id) + '">source</a></li>';
                }).join('') || '<li class="fine">No facts collected yet.</li>') +
                '</ul></section>' +
                '<section class="split">' +
                '<div class="panel"><div class="panel-head"><h2>Part E — Daily quiz</h2></div>' +
                '<p class="fine">Questions drawn from the day\'s collected topics.</p>' +
                '<a class="btn btn-primary" href="/prelims">Start today\'s quiz</a></div>' +
                '<div class="panel"><div class="panel-head"><h2>Part F — Daily revision</h2></div>' +
                '<p class="fine">A quick recap of topics you previously studied.</p>' +
                '<a class="btn" href="/revision">Open revision tracker</a></div>' +
                '</section>' +
                '<p class="disclaimer">Counts reflect the current local library.</p>';
        },

        article: function (main, params) {
            SI_ARTICLE.render(main, params.id);
        },

        syllabus: function (main) {
            main.innerHTML =
                '<header class="page-head"><p class="eyebrow">GS Paper I – IV mapping</p><h1>Syllabus Explorer</h1>' +
                '<p class="lede">Each topic is tagged to a GS paper and to Prelims-relevant facts. This view reverses the mapping.</p></header>' +
                State.syllabus.map(function (p) {
                    var linked = allTopics().filter(function (t) { return (t.gsPapers || []).indexOf(p.code) > -1; });
                    return '<details class="panel syllabus-block" ' + (p.code === 'GS II' ? 'open' : '') + '>' +
                        '<summary><strong>' + esc(p.code) + '</strong> — ' + esc(p.name) + ' <span class="chip">' + linked.length + ' topics</span></summary>' +
                        '<p class="fine">' + esc(p.note || '') + '</p>' +
                        '<ul class="syllabus-areas">' + p.areas.map(function (a) { return '<li><strong>' + esc(a) + '</strong></li>'; }).join('') + '</ul>' +
                        '<div class="card-grid compact">' +
                        (linked.slice(0, 6).map(card).join('') || '<p class="fine">No topics collected for this paper yet.</p>') +
                        '</div></details>';
                }).join('') +
                '<p class="disclaimer">Syllabus areas are maintained from official UPSC notification headings. Topic counts reflect only content collected by SanjanaIAS.</p>';
        },

        'ai-tutor': function (main) {
            main.innerHTML =
                '<header class="page-head" style="margin-bottom: 20px;"><p class="eyebrow">UPSC-focused learning assistant</p><h1>Sanjana AI Tutor</h1>' +
                '<p class="lede">Grounded in this week\'s library — ask, follow up, and drill into any topic.</p></header>' +
                '<div class="chat-shell">' +
                '<div class="chat-log" id="chatLog" aria-live="polite"></div>' +
                '<div class="chat-input-wrapper">' +
                '<form class="chat-form" id="chatForm">' +
                '<input id="chatInput" type="text" autocomplete="off" placeholder="Ask about this week\'s news..." aria-label="Ask Sanjana">' +
                '<button class="btn btn-primary chat-send-btn" type="submit" aria-label="Send">' +
                '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>' +
                '</button>' +
                '</form>' +
                '</div>' +
                '<div class="suggestions" id="suggestions"></div>' +
                '</div>' +
                '<div class="notice" style="margin-top: 16px; background: transparent; border: none; padding: 0; font-size: 0.8rem; text-align: center;"><strong>Note:</strong> Sanjana AI only answers from the collected library and does not browse the internet.</div>';

            var log = $('#chatLog', main);
            var input = $('#chatInput', main);
            var form = $('#chatForm', main);
            var sug = $('#suggestions', main);

            function add(html, cls) {
                var div = document.createElement('div');
                div.className = 'msg ' + (cls || '');
                var avatar = cls === 'user'
                    ? '<div class="msg-avatar user-avatar"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg></div>'
                    : '<div class="msg-avatar bot-avatar">✦</div>';
                var content = '<div class="msg-content">' + html + '</div>';

                div.innerHTML = cls === 'user' ? content + avatar : avatar + content;
                log.appendChild(div);
                log.scrollTop = log.scrollHeight;
                return div;
            }
            add('<p>Hello! I am Sanjana AI. Ask me about any topic in today\'s library — I will point you to the summary, the UPSC relevance, and the original sources.</p>', 'bot');

            var presets = ['Explain today\'s most important topic', 'How does this affect India?', 'Give me 5 Prelims MCQs', 'Ask me a difficult Mains question', 'What is the syllabus connection?'];
            function renderPresets(list) {
                sug.innerHTML = list.map(function (p) { return '<button class="chip chip-btn" type="button">' + esc(p.label || p) + '</button>'; }).join('');
            }
            renderPresets(presets);
            sug.addEventListener('click', function (e) {
                var b = e.target.closest('button'); if (!b) return;
                input.value = b.textContent; form.requestSubmit();
            });

            /* Typewriter renderer.
               The tutor returns fully-formed HTML, which we can't stream token
               by token without re-parsing tags. Instead we reveal the answer
               one text node at a time (tree-walk), which gives the same
               progressive "streaming" feel while preserving markup, links and
               lists. A blinking caret rides along and is removed at the end. */
            function streamHTML(target, html, done) {
                var holder = document.createElement('div');
                holder.innerHTML = html;
                var nodes = [];
                (function walk(el) {
                    Array.prototype.slice.call(el.childNodes).forEach(function (n) {
                        if (n.nodeType === 3) nodes.push(n);
                        else if (n.nodeType === 1) walk(n);
                    });
                })(holder);
                nodes.forEach(function (n) {
                    n._full = n.nodeValue;
                    n.nodeValue = '';
                });
                var caret = document.createElement('span');
                caret.className = 'stream-caret';
                target.innerHTML = '';
                target.appendChild(holder);
                target.appendChild(caret);

                var idx = 0;
                function step() {
                    if (idx >= nodes.length) {
                        caret.remove();
                        if (done) done();
                        return;
                    }
                    var node = nodes[idx];
                    var full = node._full;
                    // Reveal in small chunks so total time stays ~0.9s.
                    var chunk = Math.max(2, Math.ceil(full.length / 14));
                    var pos = 0;
                    (function tick() {
                        pos = Math.min(full.length, pos + chunk);
                        node.nodeValue = full.slice(0, pos);
                        log.scrollTop = log.scrollHeight;
                        if (pos < full.length) {
                            setTimeout(tick, 18);
                        } else {
                            idx++;
                            setTimeout(step, 8);
                        }
                    })();
                }
                step();
                return caret;
            }

            function ask(q) {
                if (!q) return;
                if (!SI_AUTH.user && _getGuestCount('tutor') >= 3) {
                    _requireLogin('ask more questions');
                    return;
                }
                if (!SI_AUTH.user) _incGuestCount('tutor');

                add('<p class="you">' + esc(q) + '</p>', 'user');
                input.value = '';

                var pending = add(
                    '<div class="thinking-dots"><span></span><span></span><span></span></div>', 'bot'
                );
                var content = pending.querySelector('.msg-content');

                setTimeout(function () {
                    var res;
                    try {
                        res = SI_TUTOR.answer(q);
                    } catch (e) {
                        console.error('[Tutor] answer failed:', e);
                        content.innerHTML = '<p>I could not build an answer just now. Please try again.</p>';
                        return;
                    }

                    // Streaming reveal
                    streamHTML(content, res.html, function () {
                        // Confidence chip + follow-up suggestions
                        var conf = typeof res.confidence === 'number' ? Math.round(res.confidence * 100) : null;
                        var meta = document.createElement('div');
                        meta.className = 'msg-meta';
                        meta.style.cssText = 'margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;';
                        if (conf !== null) {
                            meta.innerHTML = '<span class="chip" title="How strongly this answer is grounded in retrieved topics">' +
                                (conf >= 70 ? '● High confidence' : conf >= 40 ? '◐ Medium confidence' : '○ Low confidence') +
                                '</span>' + (res.cached ? '<span class="chip">⚡ cached</span>' : '');
                        }
                        content.appendChild(meta);

                        if (res.followUps && res.followUps.length) {
                            var fu = document.createElement('div');
                            fu.className = 'msg-followups';
                            fu.style.cssText = 'margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;';
                            fu.innerHTML = res.followUps.map(function (f) {
                                return '<button class="chip chip-btn" type="button" data-follow="' + esc(f.q) + '">' + esc(f.label) + '</button>';
                            }).join('');
                            fu.addEventListener('click', function (e) {
                                var b = e.target.closest('[data-follow]');
                                if (b) ask(b.getAttribute('data-follow'));
                            });
                            content.appendChild(fu);
                        }
                        log.scrollTop = log.scrollHeight;
                    });
                }, 500);
            }

            form.addEventListener('submit', function (e) {
                e.preventDefault();
                ask(input.value.trim());
            });

            // Keyboard shortcut: Enter submits, Shift+Enter newline (no textarea here)
            input.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') input.blur();
            });
        },

        prelims: function (main) {
            main.innerHTML =
                '<header class="page-head"><p class="eyebrow">MCQs and factual revision</p><h1>Prelims Practice</h1>' +
                '<p class="lede">Select a timeframe, fetch the topics, and start your quiz.</p></header>' +

                '<div class="panel" id="prelimsFilterPanel" style="margin-bottom: 24px;">' +
                '<div style="display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end;">' +
                '<div style="flex: 1; min-width: 150px;">' +
                '<label class="field-label" style="font-size: 0.75rem; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; display: block;">Scope</label>' +
                '<select id="quizScope" style="width: 100%; padding: 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text);">' +
                '<option value="today">Today</option>' +
                '<option value="week">This Week</option>' +
                '<option value="custom">Custom Date</option>' +
                '<option value="library">My Library (Saved/Missed)</option>' +
                '</select>' +
                '</div>' +
                '<div id="dateWrapper" style="flex: 1; min-width: 150px; display: none;">' +
                '<label class="field-label" style="font-size: 0.75rem; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; display: block;">Select Date</label>' +
                '<select id="quizDate" style="width: 100%; padding: 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text);"></select>' +
                '</div>' +
                '<button class="btn btn-primary" id="fetchBtn" style="height: 42px;">Fetch Topics</button>' +
                '</div></div>' +

                '<div id="fetchResults" style="display: none;">' +
                '<div class="panel" style="text-align: center;">' +
                '<h3 id="fetchMsg" style="margin-top: 0;">Found 0 questions</h3>' +

                '<div style="display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; align-items: flex-end; margin-bottom: 24px; text-align: left;">' +
                '<div style="flex: 1; min-width: 200px;">' +
                '<label class="field-label" style="font-size: 0.75rem; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; display: block;">Filter by Topic</label>' +
                '<select id="quizTopicFilter" style="width: 100%; padding: 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text);">' +
                '<option value="">All Fetched Topics</option>' +
                '</select>' +
                '</div>' +
                '<div style="flex: 1; min-width: 150px;">' +
                '<label class="field-label" style="font-size: 0.75rem; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; display: block;">Number of Questions</label>' +
                '<select id="quizCount" style="width: 100%; padding: 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text);">' +
                '<option value="5">5 Questions</option>' +
                '<option value="10" selected>10 Questions</option>' +
                '<option value="20">20 Questions</option>' +
                '<option value="50">50 Questions</option>' +
                '<option value="all">All Questions</option>' +
                '</select>' +
                '</div>' +
                '</div>' +

                '<button class="btn btn-primary" id="startQuizBtn" style="padding: 12px 32px; font-size: 1.05rem; width: 100%;">Start Quiz</button>' +
                '</div>' +
                '</div>' +

                '<div id="quizStage" class="panel" style="display: none;"></div>' +
                '<div id="quizResult"></div>';

            var bank = [];
            allTopics().forEach(function (t) {
                bank.push(generateDynamicQuestions(t).prelims);
            });
            var stage = $('#quizStage', main);
            var result = $('#quizResult', main);
            var fetchResults = $('#fetchResults', main);
            var filterPanel = $('#prelimsFilterPanel', main);
            var fetchedQuestions = [];

            // Populate custom date dropdown with available dates
            var dateSelect = $('#quizDate', main);
            var dates = new Set();
            allTopics().forEach(function (t) { if (t.published) dates.add(t.published.slice(0, 10)); });
            dateSelect.innerHTML = Array.from(dates).sort().reverse().map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join('') || '<option value="">No dates available</option>';

            $('#quizScope', main).addEventListener('change', function () {
                $('#dateWrapper', main).style.display = this.value === 'custom' ? 'block' : 'none';
            });

            $('#fetchBtn', main).addEventListener('click', function () {
                var scope = $('#quizScope', main).value;
                var specificDate = dateSelect.value;
                var allT = allTopics();

                var targetDate = getEffectiveToday();

                if (scope === 'library') {
                    var missedIds = Object.keys(SI_STORE.missed());
                    var bmTopicIds = SI_STORE.bookmarks();
                    fetchedQuestions = bank.filter(function (q) {
                        return missedIds.indexOf(q.id) > -1 || bmTopicIds.indexOf(q.topicId) > -1;
                    });
                } else {
                    var validTopicIds = allT.filter(function (t) {
                        var pub = getLocalDateStr(t.published);
                        var upd = getLocalDateStr(t.updated);
                        if (scope === 'today') return pub === targetDate || upd === targetDate || t.curated;
                        if (scope === 'week') return pub >= getWeekAgoLocal() || upd >= getWeekAgoLocal() || t.curated;
                        if (scope === 'custom') {
                            if (!specificDate) return false;
                            return pub === specificDate;
                        }
                        return false;
                    }).map(function (t) { return t.id; });

                    fetchedQuestions = bank.filter(function (q) { return validTopicIds.indexOf(q.topicId) > -1; });

                    // Fallback removed: strictly enforce the selected timeframe
                }

                $('#fetchMsg', main).innerHTML = fetchedQuestions.length ? 'Found ' + fetchedQuestions.length + ' questions.' : 'Sorry, no questions for today.<br><br><a href="/weekly" class="btn btn-primary" style="padding: 10px 20px;">Take a look at Weekly News</a>';

                // Populate the topic filter dropdown
                var topicFilter = $('#quizTopicFilter', main);
                topicFilter.innerHTML = '<option value="">All Fetched Topics</option>';
                var uniqueTopics = {};
                fetchedQuestions.forEach(function (q) {
                    uniqueTopics[q.topicId] = true;
                });
                Object.keys(uniqueTopics).forEach(function (tid) {
                    var t = getTopic(tid);
                    if (t) {
                        topicFilter.innerHTML += '<option value="' + tid + '">' + esc(t.title.slice(0, 60)) + '…</option>';
                    }
                });

                fetchResults.style.display = 'block';
                stage.style.display = 'none';
                result.innerHTML = '';
            });

            var state = null;
            $('#startQuizBtn', main).addEventListener('click', function () {
                if (!fetchedQuestions.length) { toast('No questions found for this filter.'); return; }

                if (!SI_AUTH.user && _getGuestCount('quiz') >= 3) {
                    _requireLogin('take another quiz');
                    return;
                }
                if (!SI_AUTH.user) _incGuestCount('quiz');

                // Apply topic filter
                var selectedTopic = $('#quizTopicFilter', main).value;
                var pool = fetchedQuestions;
                if (selectedTopic) {
                    pool = pool.filter(function (q) { return q.topicId === selectedTopic; });
                }

                // Apply count filter
                var count = $('#quizCount', main).value;
                pool = shuffle(pool); // Shuffle before slicing
                if (count !== 'all') {
                    pool = pool.slice(0, parseInt(count, 10));
                }

                if (!pool.length) {
                    toast('No questions available for this topic.');
                    return;
                }

                filterPanel.style.display = 'none';
                fetchResults.style.display = 'none';
                stage.style.display = 'block';

                state = { list: pool, i: 0, score: 0, answered: false, answers: [] };
                result.innerHTML = '';
                render();
            });

            function render() {
                var q = state.list[state.i];
                var topic = getTopic(q.topicId);
                stage.innerHTML =
                    '<div class="quiz-meta"><span class="chip">Question ' + (state.i + 1) + ' / ' + state.list.length + '</span>' +
                    '<span class="chip">' + esc(q.paper) + '</span>' +
                    (topic ? '<a class="chip chip-link" href="/article/' + encodeURIComponent(topic.id) + '">' + esc(topic.title.slice(0, 48)) + '…</a>' : '') + '</div>' +
                    '<h2 class="quiz-q">' + esc(q.question).replace(/\r?\n/g, '<br>') + '</h2>' +
                    '<div class="options" id="options">' +
                    q.options.map(function (o, idx) {
                        return '<button class="option" data-idx="' + idx + '" type="button"><span class="opt-key">' + 'abcd'[idx] + '</span>' + esc(o) + '</button>';
                    }).join('') +
                    '</div>' +
                    '<div id="feedback" aria-live="polite"></div>' +
                    '<div class="quiz-actions"><button class="btn btn-primary" id="nextQ" disabled>Next</button></div>';

                $('#options', stage).addEventListener('click', function (e) {
                    var b = e.target.closest('.option'); if (!b || state.answered) return;
                    var pick = Number(b.dataset.idx);
                    state.answered = true;
                    var correct = pick === q.answer;
                    if (correct) state.score++;
                    state.answers.push({ qid: q.id, pick: pick, correct: correct });
                    $$('.option', stage).forEach(function (el, idx) {
                        el.classList.add('locked');
                        if (idx === q.answer) el.classList.add('correct');
                        if (idx === pick && !correct) el.classList.add('wrong');
                    });
                    $('#feedback', stage).innerHTML = '<div class="explain ' + (correct ? 'ok' : 'bad') + '"><strong>' + (correct ? 'Correct.' : 'Not quite.') + '</strong> ' + esc(q.explanation) + '</div>';
                    if (!correct) SI_STORE.addMissed(q.id);
                    var next = $('#nextQ', stage);
                    next.disabled = false;
                    next.textContent = state.i + 1 < state.list.length ? 'Next question' : 'Finish';
                });
                $('#nextQ', stage).addEventListener('click', function () {
                    state.i++; state.answered = false;
                    if (state.i < state.list.length) render(); else finish();
                });

                /* Keyboard: A–D or 1–4 selects an option, Enter/→ advances. */
                if (window._quizKeyHandler) document.removeEventListener('keydown', window._quizKeyHandler);
                window._quizKeyHandler = function (e) {
                    // Ignore if the quiz stage is gone (route change) or hidden.
                    if (!state || !document.body.contains(stage) || stage.style.display === 'none') return;
                    var tag = (e.target && e.target.tagName) || '';
                    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
                    var key = e.key.toLowerCase();
                    var idx = -1;
                    if (key >= 'a' && key <= 'd') idx = key.charCodeAt(0) - 97;
                    else if (key >= '1' && key <= '4') idx = Number(key) - 1;
                    if (idx > -1 && !state.answered) {
                        var btn = stage.querySelector('.option[data-idx="' + idx + '"]');
                        if (btn) { btn.click(); e.preventDefault(); }
                    } else if ((key === 'enter' || key === 'arrowright') && state.answered) {
                        var nx = $('#nextQ', stage);
                        if (nx && !nx.disabled) { nx.click(); e.preventDefault(); }
                    }
                };
                document.addEventListener('keydown', window._quizKeyHandler);
            }

            function finish() {
                var total = state.list.length;
                var pct = total ? Math.round((state.score / total) * 100) : 0;
                SI_STORE.saveQuiz({ at: Date.now(), score: state.score, total: total, answers: state.answers });
                stage.style.display = 'none';

                var tier = pct >= 80 ? { cls: 'tier-great', label: 'Excellent', emoji: '🏆' }
                    : pct >= 60 ? { cls: 'tier-good', label: 'Good', emoji: '👍' }
                        : pct >= 40 ? { cls: 'tier-retry', label: 'Keep practising', emoji: '📘' }
                            : { cls: 'tier-low', label: 'Needs revision', emoji: '🔁' };

                // Per-question review, joining the saved answers back to the bank.
                var reviewHTML = state.answers.map(function (a, i) {
                    var q = state.list[i];
                    if (!q) return '';
                    var yourOpt = q.options[a.pick] != null ? q.options[a.pick] : '—';
                    var rightOpt = q.options[q.answer] != null ? q.options[q.answer] : '—';
                    return '<div class="quiz-summary-item ' + (a.correct ? 'ok' : 'bad') + '">' +
                        '<div><strong>' + (i + 1) + '. ' + esc(truncate(stripHtml(q.question), 110)) + '</strong>' +
                        '<span>' + (a.correct ? 'You answered: ' : 'You chose: ') + esc(yourOpt) +
                        (a.correct ? '' : ' · Correct: ' + esc(rightOpt)) + '</span>' +
                        (!a.correct && q.explanation ? '<span>' + esc(q.explanation) + '</span>' : '') +
                        '</div></div>';
                }).join('');

                result.innerHTML = '<div class="panel score-panel">' +
                    '<div class="result-tier ' + tier.cls + '">' + tier.emoji + ' ' + tier.label + '</div>' +
                    '<h2>' + state.score + ' / ' + total + ' correct — ' + pct + '%</h2>' +
                    '<div class="bar"><span style="width:' + pct + '%"></span></div>' +
                    '<p class="fine">Wrong answers were added to your revision list.</p>' +
                    (reviewHTML ? '<details class="review-details" style="margin:12px 0;"><summary class="btn btn-sm" style="display:inline-flex;cursor:pointer;">Review all ' + total + ' answers</summary>' +
                        '<div class="quiz-summary-list">' + reviewHTML + '</div></details>' : '') +
                    '<div class="row-actions"><a class="btn" href="/revision">Review missed questions</a>' +
                    '<button class="btn btn-primary" id="againBtn" type="button">Start Over</button></div></div>';

                if (pct >= 70) confettiBurst(1500);

                $('#againBtn', result).addEventListener('click', function () {
                    /* Reset cleanly back to the filter step. Clearing the
                       fetched pool is intentional; also restore the fetch
                       panel's message and the count selector so a second run
                       behaves exactly like the first. */
                    filterPanel.style.display = 'block';
                    fetchResults.style.display = 'none';
                    $('#fetchMsg', main).innerHTML = 'Found 0 questions';
                    var tf = $('#quizTopicFilter', main);
                    if (tf) tf.innerHTML = '<option value="">All Fetched Topics</option>';
                    stage.innerHTML = '';
                    stage.style.display = 'none';
                    result.innerHTML = '';
                    fetchedQuestions = [];
                    state = null;
                });
            }
        },

        mains: function (main, params) {
            main.innerHTML =
                '<header class="page-head"><p class="eyebrow">Analytical questions and answer writing</p><h1>Mains Practice</h1>' +
                '<p class="lede">Write your answer, check it against a structured self-evaluation list, then compare with the model approach.</p></header>' +
                '<div class="filter-bar" id="mainsFilters" style="margin-bottom: 12px; display: flex; gap: 8px; flex-wrap: wrap;">' +
                '<button class="btn btn-primary" data-paper="" type="button">All Papers</button>' +
                '<button class="btn" data-paper="GS I" type="button">GS I</button>' +
                '<button class="btn" data-paper="GS II" type="button">GS II</button>' +
                '<button class="btn" data-paper="GS III" type="button">GS III</button>' +
                '<button class="btn" data-paper="GS IV" type="button">GS IV</button>' +
                '</div>' +
                '<div class="filter-bar" id="mainsTimeFilter" style="margin-bottom: 20px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">' +
                '<button class="btn btn-primary" data-time="today" type="button">Today</button>' +
                '<button class="btn" data-time="week" type="button">This Week</button>' +
                '<button class="btn" data-time="custom" type="button">Custom Date</button>' +
                '<button class="btn" data-time="library" type="button">My Library (Drafts)</button>' +
                '<select id="mainsDate" style="display: none; padding: 8px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text);"></select>' +
                '</div>' +
                '<div class="mains-layout">' +
                '<div class="mains-list" id="mainsList"></div>' +
                '<div class="mains-work" id="mainsWork"><p class="fine">Select a question to begin.</p></div>' +
                '</div>' +
                '<p class="disclaimer">Automated answer evaluation requires a language model. Until one is connected, SanjanaIAS provides a structured self-evaluation checklist — it does not grade your answer.</p>';

            var bank = [];
            allTopics().forEach(function (t) {
                bank.push(generateDynamicQuestions(t).mains);
            });
            var list = $('#mainsList', main);
            var work = $('#mainsWork', main);
            var saved = SI_STORE.mains();
            if (params && params.draft) { setTimeout(function () { renderQ(params.draft); }, 100); }
            var activePaper = '';
            var activeTime = 'today';
            var mainsDateSelect = $('#mainsDate', main);

            // Populate custom date dropdown with available dates
            var dates = new Set();
            allTopics().forEach(function (t) { if (t.published) dates.add(t.published.slice(0, 10)); });
            mainsDateSelect.innerHTML = Array.from(dates).sort().reverse().map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join('') || '<option value="">No dates available</option>';

            function renderMainsList() {
                var specificDate = mainsDateSelect.value;
                var filtered = bank.filter(function (q) {
                    if (activePaper && q.paper !== activePaper) return false;

                    if (activeTime === 'library') {
                        var draftIds = Object.keys(SI_STORE.mains());
                        return draftIds.indexOf(q.id) > -1;
                    }

                    var t = getTopic(q.topicId);
                    var pub = getLocalDateStr(t && t.published);
                    var upd = getLocalDateStr(t && t.updated);

                    if (activeTime === 'today') { var eff = getEffectiveToday(); return pub === eff || upd === eff || (t && t.curated); }
                    if (activeTime === 'week') return pub >= getWeekAgoLocal() || upd >= getWeekAgoLocal() || (t && t.curated);
                    if (activeTime === 'custom') {
                        if (!specificDate) return false;
                        return pub === specificDate;
                    }
                    return false;
                });

                // Fallback removed: strictly enforce the selected timeframe

                list.innerHTML = filtered.map(function (q) {
                    return '<button class="mains-item" data-id="' + q.id + '" type="button">' +
                        '<span class="chip">' + esc(q.paper) + '</span>' +
                        '<span class="chip">' + q.marks + ' marks</span>' +
                        (saved[q.id] ? '<span class="chip chip-ok">draft saved</span>' : '') +
                        '<p>' + esc(q.question) + '</p></button>';
                }).join('') || '<div style="text-align: center; padding: 24px;"><p class="fine" style="margin-bottom: 16px;">Sorry, no Mains questions found for today.</p><a href="/weekly" class="btn btn-primary">Take a look at Weekly News</a></div>';
            }
            renderMainsList();

            $('#mainsFilters', main).addEventListener('click', function (e) {
                var b = e.target.closest('button'); if (!b) return;
                $$('#mainsFilters button', main).forEach(function (x) { x.classList.toggle('btn-primary', x === b); });
                activePaper = b.dataset.paper;
                renderMainsList();
            });

            $('#mainsTimeFilter', main).addEventListener('click', function (e) {
                var b = e.target.closest('button'); if (!b) return;
                $$('#mainsTimeFilter button', main).forEach(function (x) { x.classList.toggle('btn-primary', x === b); });
                activeTime = b.dataset.time;
                mainsDateSelect.style.display = activeTime === 'custom' ? 'inline-block' : 'none';
                renderMainsList();
            });

            mainsDateSelect.addEventListener('change', renderMainsList);

            list.addEventListener('click', function (e) {
                var b = e.target.closest('.mains-item'); if (!b) return;
                renderQ(b.dataset.id);
            });

            function renderQ(id) {
                var q = bank.filter(function (x) { return x.id === id; })[0]; if (!q) return;
                var topic = getTopic(q.topicId);
                var draft = (SI_STORE.mains()[id] || {});
                work.innerHTML =
                    '<h2>' + esc(q.question) + '</h2>' +
                    '<div class="chips"><span class="chip">' + esc(q.paper) + '</span><span class="chip">' + q.marks + ' marks</span>' +
                    (topic ? '<a class="chip chip-link" href="/article/' + encodeURIComponent(topic.id) + '">' + esc(topic.title.slice(0, 50)) + '…</a>' : '') + '</div>' +
                    '<label class="field-label" for="answerBox">Your answer</label>' +
                    '<textarea id="answerBox" class="answer-box" placeholder="Introduction → body → challenges → way forward → conclusion">' + esc(draft.text || '') + '</textarea>' +
                    '<div class="word-count"><span id="wordCount">0</span> words · target ' + (q.marks === 15 ? 250 : q.marks * 15) + '</div>' +
                    '<h3>Self-evaluation checklist</h3>' +
                    '<ul class="checklist" id="checklist">' +
                    (q.checklist || []).map(function (c, i) {
                        return '<li><label><input type="checkbox" data-i="' + i + '" ' + (draft['c' + i] ? 'checked' : '') + '> ' + esc(c) + '</label></li>';
                    }).join('') +
                    '</ul>' +
                    '<div class="row-actions"><button class="btn btn-primary" id="saveBtn" type="button">Save draft</button>' +
                    '<button class="btn" id="revealBtn" type="button">Show model approach</button></div>' +
                    '<div id="approachBox" hidden><h3>Model approach</h3>' +
                    '<p><strong>Introduction:</strong> ' + esc(q.approach.intro) + '</p>' +
                    '<ol>' + q.approach.body.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ol>' +
                    '<p><strong>Conclusion:</strong> ' + esc(q.approach.conclusion) + '</p></div>';

                var box = $('#answerBox', work);
                var wc = $('#wordCount', work);
                function update() { wc.textContent = box.value.trim().split(/\s+/).filter(Boolean).length; }
                box.addEventListener('input', update); update();

                $('#saveBtn', work).addEventListener('click', function () {
                    var data = { text: box.value };
                    $$('#checklist input', work).forEach(function (inp) { data['c' + inp.dataset.i] = inp.checked; });
                    var success = SI_STORE.saveMains(id, data);
                    if (success) {
                        toast('Draft saved to My Library.');
                        saved = SI_STORE.mains(); // Refresh saved state
                        renderMainsList();        // Refresh chip
                    }
                });
                $('#revealBtn', work).addEventListener('click', function () {
                    $('#approachBox', work).hidden = false;
                });
            }
        },

        library: function (main) {
            main.innerHTML =
                '<header class="page-head"><p class="eyebrow">Saved and personal</p><h1>My Library</h1>' +
                '<p class="lede">Bookmarks, notes and Mains drafts synced to your account.</p></header>' +
                '<div class="tabs" id="tabs">' +
                '<button class="tab active" data-tab="bookmarks" type="button">Bookmarks</button>' +
                '<button class="tab" data-tab="notes" type="button">Notes</button>' +
                '<button class="tab" data-tab="mains" type="button">Mains drafts</button>' +
                '<button class="tab" data-tab="reset" type="button">Data</button>' +
                '</div>' +
                '<div id="tabBody"></div>';

            var body = $('#tabBody', main);
            function draw(tab) {
                if (tab === 'bookmarks') {
                    var bmIds = SI_STORE.bookmarks();
                    body.innerHTML = '<div class="card-grid">' + (bmIds.map(function (id) {
                        var t = getTopic(id);
                        if (!t) {
                            return '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">' +
                                '<span class="fine">Topic no longer available (expired)</span>' +
                                '<button class="btn btn-sm danger" data-del-bm="' + esc(id) + '" type="button">Delete</button></div>';
                        }
                        return '<div class="bm-wrap">' + card(t) +
                            '<button class="btn btn-sm danger" data-del-bm="' + esc(t.id) + '" type="button">Delete bookmark</button></div>';
                    }).join('') || '<p class="fine">Nothing bookmarked yet. Use the ☆ on any card.</p>') + '</div>';
                    $$('[data-del-bm]', body).forEach(function (b) {
                        b.addEventListener('click', function () {
                            SI_STORE.deleteBookmark(b.dataset.delBm);
                            toast('Bookmark deleted.');
                            draw('bookmarks');
                        });
                    });
                } else if (tab === 'notes') {
                    var notes = SI_STORE.notes();
                    var noteIds = Object.keys(notes);
                    body.innerHTML = noteIds.map(function (id) {
                        var t = getTopic(id);
                        var heading = t
                            ? '<h3><a href="/article/' + encodeURIComponent(t.id) + '">' + esc(t.title) + '</a></h3>'
                            : '<p class="fine">Topic no longer available</p>';
                        return '<div class="panel note-row">' + heading +
                            '<textarea data-note="' + esc(id) + '" rows="4">' + esc(notes[id].text) + '</textarea>' +
                            '<p class="fine">Last saved ' + fmtFromMs(notes[id].at) + '</p>' +
                            '<button class="btn btn-sm danger" data-del-note="' + esc(id) + '" type="button">Delete note</button></div>';
                    }).join('') || '<p class="fine">No notes yet.</p>';
                    $$('textarea[data-note]', body).forEach(function (ta) {
                        ta.addEventListener('change', function () { SI_STORE.saveNote(ta.dataset.note, ta.value); toast('Note saved.'); });
                    });
                    $$('[data-del-note]', body).forEach(function (b) {
                        b.addEventListener('click', function () {
                            if (!confirm('Delete this note?')) return;
                            SI_STORE.deleteNote(b.dataset.delNote);
                            toast('Note deleted.');
                            draw('notes');
                        });
                    });
                } else if (tab === 'mains') {
                    var drafts = SI_STORE.mains();
                    var rows2 = Object.keys(drafts).map(function (id) {
                        var topicId = id.replace('m-', '');
                        var t = getTopic(topicId);
                        return { id: id, q: t ? generateDynamicQuestions(t).mains : null, d: drafts[id] };
                    });
                    body.innerHTML = rows2.map(function (r) {
                        if (!r.q) {
                            return '<div class="panel" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">' +
                                '<span class="fine">Draft for a topic no longer in the library (expired)</span>' +
                                '<button class="btn btn-sm danger" data-del-mains="' + esc(r.id) + '" type="button">Delete draft</button></div>';
                        }
                        return '<div class="panel"><p class="fine">' + esc(r.q.paper) + ' · ' + r.q.marks + ' marks</p>' +
                            '<h3>' + esc(r.q.question) + '</h3>' +
                            '<p class="answer-preview">' + esc((r.d.text || '').slice(0, 400)) + ((r.d.text || '').length > 400 ? '…' : '') + '</p>' +
                            '<div class="row-actions"><a class="btn" href="/mains?draft=' + esc(r.id) + '">Continue writing →</a>' +
                            '<button class="btn btn-sm danger" data-del-mains="' + esc(r.id) + '" type="button">Delete draft</button></div></div>';
                    }).join('') || '<p class="fine">No Mains drafts saved.</p>';
                    $$('[data-del-mains]', body).forEach(function (b) {
                        b.addEventListener('click', function () {
                            if (!confirm('Delete this draft?')) return;
                            SI_STORE.deleteMains(b.dataset.delMains);
                            toast('Draft deleted.');
                            draw('mains');
                        });
                    });
                } else if (tab === 'reset') {
                    body.innerHTML = '<div class="panel"><h3>Local data</h3>' +
                        '<p class="fine">Erase your bookmarks, notes, drafts and progress.</p>' +
                        '<button class="btn danger" id="resetBtn" type="button">Erase all my data</button></div>';
                    $('#resetBtn', body).addEventListener('click', async function () {
                        if (confirm('Erase bookmarks, notes, drafts and progress?')) {
                            await SI_STORE.reset();
                            toast('All data erased.');
                            draw('bookmarks');
                        }
                    });
                }
            }
            $('#tabs', main).addEventListener('click', function (e) {
                var b = e.target.closest('.tab'); if (!b) return;
                $$('.tab', main).forEach(function (t) { t.classList.toggle('active', t === b); });
                draw(b.dataset.tab);
            });
            draw('bookmarks');
        },

        revision: function (main) {
            main.innerHTML =
                '<header class="page-head"><p class="eyebrow">Daily · Weekly · Monthly</p><h1>Revision</h1>' +
                '<p class="lede">Read topics and missed questions from the last 30 days. Older entries drop off automatically.</p></header>' +
                '<div id="revisionRoot"></div>';
            SI_REVISION.render($('#revisionRoot', main));
        },

        progress: function (main) {
            var topics = allTopics();
            var read = SI_STORE.read();
            var days = SI_STORE.days();
            var quiz = SI_STORE.quiz();
            var bm = SI_STORE.bookmarks();
            var missed = SI_STORE.missed();
            var readCount = topics.filter(function (t) { return read[t.id]; }).length;
            var pct = topics.length ? Math.round((readCount / topics.length) * 100) : 0;

            function regionBar(r) {
                var all = topics.filter(function (t) { return t.region === r; });
                var done = all.filter(function (t) { return read[t.id]; }).length;
                var p = all.length ? Math.round((done / all.length) * 100) : 0;
                return '<div class="progress-row"><span>' + regionLabel(r) + '</span><div class="bar"><span style="width:' + p + '%"></span></div><span class="fine">' + done + '/' + all.length + '</span></div>';
            }

            var streak = SI_STORE.streak();
            var bestStreak = SI_STORE.bestStreak();
            var streakMsg = streak === 0
                ? 'Read one topic today to start a new streak.'
                : streak === 1 ? 'Day one. Come back tomorrow to build the habit.'
                    : 'Keep going — you are ' + streak + ' days in a row.';
            var streakNote = bestStreak > streak ? ' Personal best: ' + bestStreak + ' days.' : '';

            main.innerHTML =
                '<header class="page-head"><p class="eyebrow">Study and practice history</p><h1>Progress</h1>' +
                '<p class="lede">A private record of what you have read and practised, synced to your account.</p></header>' +
                '<div class="stat-row">' +
                '<div class="stat"><strong>' + readCount + '</strong><span>topics read</span></div>' +
                '<div class="stat"><strong>' + bm.length + '</strong><span>bookmarks</span></div>' +
                '<div class="stat"><strong>' + (quiz.best || 0) + '</strong><span>best quiz score</span></div>' +
                '<div class="stat"><strong>' + days.length + '</strong><span>active days</span></div>' +
                '</div>' +
                '<div class="panel"><div class="panel-head"><h2>Study streak</h2><span class="chip">' + (streak > 0 ? '🔥 active' : 'not started') + '</span></div>' +
                '<div class="streak-card">' +
                '<div class="streak-flame' + (streak > 0 ? '' : ' cold') + '" aria-hidden="true">' + (streak > 0 ? '🔥' : '📖') + '</div>' +
                '<div class="streak-copy"><div class="streak-num">' + streak + '<span class="fine" style="font-size:.8rem;font-weight:600;"> day' + (streak === 1 ? '' : 's') + '</span></div>' +
                '<p>' + esc(streakMsg + streakNote) + '</p></div>' +
                '</div>' +
                '</div>' +
                '<div class="panel"><div class="panel-head"><h2>Activity</h2><span class="chip">last 26 weeks</span></div>' +
                activityHeatmap(days, 26) +
                '<p class="fine" style="margin-top:12px;">' + (SI_AUTH.user ? 'Synced to your account.' : 'Stored on this device — log in to sync across devices.') + '</p>' +
                '</div>' +
                '<div class="panel"><h2>Library coverage</h2>' +
                '<div class="progress-row"><span>Overall</span><div class="bar"><span style="width:' + pct + '%"></span></div><span class="fine">' + pct + '%</span></div>' +
                regionBar('world') + regionBar('india') + regionBar('telangana') +
                '</div>' +
                '<div class="panel"><h2>Recent quiz attempts</h2>' +
                ((quiz.attempts || []).slice(-8).reverse().map(function (a) {
                    return '<div class="attempt"><span>' + fmtFromMs(a.at) + '</span><strong>' + (a.score == null ? 0 : a.score) + '/' + (a.total == null ? '—' : a.total) + '</strong></div>';
                }).join('') || '<p class="fine">No attempts yet.</p>') +
                '</div>' +
                '<div class="panel"><h2>Needs another review</h2>' +
                (Object.keys(missed).length ? '<a class="btn" href="/revision">' + Object.keys(missed).length + ' missed questions →</a>' : '<p class="fine">Nothing flagged. Good.</p>') +
                '</div>';
        }
    };

    /* Build a GitHub-style contribution grid for the last `weeks` weeks.
       Returns HTML: 7 rows (Mon–Sun) × N columns, oldest first. */
    function activityHeatmap(days, weeks) {
        weeks = weeks || 26;
        var active = {};
        (days || []).forEach(function (d) {
            var ms = _dayMs(d);
            if (!isNaN(ms)) active[d] = 1;
        });
        var oneDay = 86400000;
        var today = new Date();
        // Align to local midnight without timezone drift.
        var todayMs = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
        var dow = new Date(todayMs).getUTCDay(); // 0=Sun..6=Sat
        var daysSinceMonday = (dow + 6) % 7;     // Monday-first grid
        var startMs = todayMs - (daysSinceMonday + (weeks - 1) * 7) * oneDay;

        var cells = '';
        for (var col = 0; col < weeks; col++) {
            for (var row = 0; row < 7; row++) {
                var ms = startMs + (col * 7 + row) * oneDay;
                var d = new Date(ms);
                var key = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
                var isToday = key === getTodayLocal();
                cells += '<span class="heat-cell' + (isToday ? ' today' : '') + '" data-level="' + (active[key] ? 3 : 0) + '" title="' + key + (active[key] ? ' — studied' : ' — no activity') + '"></span>';
            }
        }
        return '<div class="heatmap" role="img" aria-label="Study activity over the last ' + weeks + ' weeks">' + cells + '</div>' +
            '<div class="heat-legend"><span>Less</span>' +
            '<span class="heat-cell" data-level="0"></span><span class="heat-cell" data-level="1"></span>' +
            '<span class="heat-cell" data-level="2"></span><span class="heat-cell" data-level="3"></span>' +
            '<span class="heat-cell" data-level="4"></span><span>More</span></div>';
    }

    /* ============================================================
       11. Shell wiring + router + boot
       ============================================================ */
    var PAGE_TITLES = {
        dashboard: 'Overview', weekly: 'Weekly Overview', subjects: 'Subjects', world: 'World', india: 'India', telangana: 'Telangana',
        briefing: 'Daily Briefing', article: 'Research', syllabus: 'Syllabus Explorer',
        'ai-tutor': 'Sanjana AI Tutor', prelims: 'Prelims Practice', mains: 'Mains Practice',
        library: 'My Library', revision: 'Revision', progress: 'Progress'
    };

    function parsePath() {
        var path = window.location.pathname.slice(1); // Remove leading slash
        if (!path || path === 'index.html') return { page: 'dashboard', params: {} };

        var parts = path.split('/').filter(Boolean);
        var page = parts[0] || 'dashboard';
        var params = {};

        // Handle /article/slug-name (Must be exactly 2 parts)
        if (page === 'article') {
            if (parts.length !== 2) return { page: 'invalid_404', params: {} };
            params.id = safeDecode(parts[1]);
        } else {
            // All other pages must be exactly 1 part (e.g., just /dashboard)
            if (parts.length > 1) return { page: 'invalid_404', params: {} };
        }

        // Handle query strings if any remain
        var qIdx = window.location.search.indexOf('?');
        if (qIdx > -1) {
            var query = window.location.search.slice(qIdx + 1);
            query.split('&').filter(Boolean).forEach(function (pair) {
                var kv = pair.split('=');
                params[safeDecode(kv[0])] = safeDecode((kv[1] || '').replace(/\+/g, ' '));
            });
        }

        return { page: page, params: params };
    }

    function markActive(page) {
        $$('.nav-item, .bottom-nav a').forEach(function (a) {
            var target = a.dataset.page;
            var isActive = target === page;
            a.classList.toggle('active', isActive);
            if (isActive) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
    }

    function route() {
        var r = parsePath();
        var page = r.page;
        var main = $('#main');

        /* Stop read-aloud when leaving an article (or switching articles). */
        if (SI_SPEECH.state.speaking) {
            var sameArticle = page === 'article' && SI_SPEECH.state.topicId === r.params.id;
            if (!sameArticle) SI_SPEECH.hardStop();
        } else if (page !== 'article') {
            // Clear any stale sentence cache when leaving articles entirely.
            if (SI_SPEECH.state.sentences.length) SI_SPEECH.hardStop();
        }
        if (page === 'article' && r.params && r.params.id) SI_SPEECH.state.topicId = r.params.id;

        /* Drop the quiz keyboard handler when navigating away from Prelims. */
        if (window._quizKeyHandler && page !== 'prelims') {
            document.removeEventListener('keydown', window._quizKeyHandler);
            window._quizKeyHandler = null;
        }

        if (!Pages[page]) {
            markActive('');
            document.title = 'Page Not Found · SanjanaIAS';
            main.innerHTML = '<div class="panel" style="text-align:center; padding: 60px 20px; max-width: 600px; margin: 40px auto; border-radius: 16px; border: 1px solid var(--border); background: var(--surface); box-shadow: var(--shadow);">' +
                '<h1 style="font-size: 6rem; color: var(--gold); margin: 0 0 16px; line-height: 1; font-family: var(--serif); font-weight: 800;">404</h1>' +
                '<h2 style="margin-top: 0; font-size: 1.5rem;">Page not found</h2>' +
                '<p class="fine" style="margin-bottom: 24px; font-size: 1rem; line-height: 1.6;">The page you are looking for does not exist, has been moved, or is temporarily unavailable.</p>' +
                '<div style="display: flex; gap: 12px; justify-content: center; flex-wrap: wrap;">' +
                '<button class="btn" onclick="history.back()">← Go Back</button>' +
                '<a class="btn btn-primary" href="/dashboard">Go to Overview</a>' +
                '<a class="btn" href="/ai-tutor">Ask Sanjana AI</a>' +
                '</div>' +
                '</div>';
            document.body.classList.remove('nav-open');
            return;
        }
        markActive(page);
        document.title = (PAGE_TITLES[page] || 'SanjanaIAS') + ' · SanjanaIAS';
        window.scrollTo(0, 0);
        document.body.classList.remove('nav-open');
        try {
            Pages[page](main, r.params);
        }
        catch (err) {
            console.error('[SanjanaIAS] page error:', err);
            main.innerHTML = '<div class="panel"><h1>Something went wrong</h1><p class="fine">' + esc(String(err && err.message || err)) + '</p>' +
                '<a class="btn" href="/dashboard">Back to dashboard</a></div>';
        }
    }

    function wireShell() {
        /* Smart Header (Hide on scroll down, show on scroll up) */
        var lastScrollTop = 0;
        var header = $('.site-header');
        window.addEventListener('scroll', function () {
            if (window.innerWidth > 900) return; // Fix: only hide on mobile
            var st = window.pageYOffset || document.documentElement.scrollTop;
            if (st > lastScrollTop && st > 60) {
                header.classList.add('hide-header'); // scrolling down
            } else {
                header.classList.remove('hide-header'); // scrolling up
            }
            lastScrollTop = st <= 0 ? 0 : st;
        }, false);

        /* Theme toggle */
        function syncThemeMeta() {
            var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            var meta = document.querySelector('meta[name="theme-color"]');
            if (meta) meta.setAttribute('content', isDark ? '#0b1121' : '#1e40af');
            var btn = $('#themeToggle');
            if (btn) btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
            var pop = $('#popupDarkMode');
            if (pop) pop.textContent = isDark ? 'Light Mode' : 'Dark Mode';
        }
        $('#themeToggle').addEventListener('click', function () {
            var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
            document.documentElement.setAttribute('data-theme', next);
            lsSet('sanjana.theme', next);
            syncThemeMeta();
        });
        syncThemeMeta();

        /* Eye Protection Toggle */
        var eyeBtn = $('#eyeToggle');
        if (eyeBtn) {
            eyeBtn.addEventListener('click', function () {
                var isActive = document.documentElement.classList.toggle('eye-care-active');
                this.classList.toggle('active', isActive);
                this.setAttribute('aria-pressed', isActive ? 'true' : 'false');
                lsSet('sanjana.eyecare', isActive);
            });
            if (lsGet('sanjana.eyecare', '') === 'true') {
                eyeBtn.classList.add('active');
                eyeBtn.setAttribute('aria-pressed', 'true');
            }
        }

        /* Night-Time Premium Popup */
        setTimeout(function () {
            var hour = new Date().getHours();
            var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            var isEyeCare = document.documentElement.classList.contains('eye-care-active');
            var popupShown = lsGet('sanjana.night_popup_shown', '');
            var popup = $('#premiumPopup');
            if (!popup) return;

            // If it's between 7 PM and 6 AM, and they are not in dark/warm mode, and haven't seen the popup today
            if ((hour >= 19 || hour < 6) && !isDark && !isEyeCare && popupShown !== new Date().toDateString()) {
                popup.classList.add('show');

                var closePopup = function () {
                    popup.classList.remove('show');
                    lsSet('sanjana.night_popup_shown', new Date().toDateString());
                };

                var pd = $('#popupDarkMode');
                if (pd) pd.onclick = function () {
                    document.documentElement.setAttribute('data-theme', 'dark');
                    lsSet('sanjana.theme', 'dark');
                    syncThemeMeta();
                    closePopup();
                };

                var pe = $('#popupEyeCare');
                if (pe) pe.onclick = function () {
                    document.documentElement.classList.add('eye-care-active');
                    lsSet('sanjana.eyecare', 'true');
                    if (eyeBtn) { eyeBtn.classList.add('active'); eyeBtn.setAttribute('aria-pressed', 'true'); }
                    closePopup();
                };

                var pc = $('#popupClose');
                if (pc) pc.onclick = closePopup;
            }
        }, 3000); // Triggers 3 seconds after page load

        /* Mobile nav toggle */
        $('#navToggle').addEventListener('click', function () {
            document.body.classList.toggle('nav-open');
            var isOpen = document.body.classList.contains('nav-open');
            this.setAttribute('aria-expanded', isOpen);
            this.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
        });
        $('#sidebar').addEventListener('click', function (e) {
            if (e.target.closest('a')) document.body.classList.remove('nav-open');
        });
        document.addEventListener('click', function (e) {
            if (document.body.classList.contains('nav-open') &&
                !e.target.closest('#sidebar') &&
                !e.target.closest('#navToggle')) {
                document.body.classList.remove('nav-open');
            }
        });

        /* Search overlay — now a full command palette:
           - jump to any page
           - run app actions (toggle theme, open tutor, take quiz)
           - search the library with the semantic engine
           - full keyboard nav (↑ ↓ Enter Esc) */
        var overlay = $('#overlay');
        var input = $('#overlayInput');
        var results = $('#overlayResults');
        var region = '';
        var activeIndex = -1;
        var items = [];   // flattened selectable rows for keyboard nav

        var PAGES_QUICK = [
            { page: 'dashboard', label: 'Overview', hint: 'Daily current affairs dashboard', ico: '▦' },
            { page: 'briefing', label: 'Daily Briefing', hint: 'Today\'s ranked brief', ico: '☰' },
            { page: 'world', label: 'World News', hint: 'International affairs', ico: '🌐' },
            { page: 'india', label: 'India News', hint: 'National affairs', ico: '★' },
            { page: 'telangana', label: 'Telangana News', hint: 'State affairs', ico: '📍' },
            { page: 'subjects', label: 'Subjects', hint: 'Browse by GS subject', ico: '📚' },
            { page: 'syllabus', label: 'Syllabus Explorer', hint: 'Map syllabus to topics', ico: '✦' },
            { page: 'ai-tutor', label: 'Sanjana AI Tutor', hint: 'Ask questions about the news', ico: '✧' },
            { page: 'prelims', label: 'Prelims Practice', hint: 'MCQ quiz', ico: '◉' },
            { page: 'mains', label: 'Mains Practice', hint: 'Answer writing', ico: '✎' },
            { page: 'revision', label: 'Revision', hint: 'Missed questions and reading history', ico: '↻' },
            { page: 'progress', label: 'Progress', hint: 'Streak, heatmap, coverage', ico: '📈' },
            { page: 'library', label: 'My Library', hint: 'Bookmarks, notes, drafts', ico: '🔖' }
        ];

        function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
        var ACTIONS = [
            { label: 'Toggle dark mode', hint: 'Switch light/dark theme', ico: '◐', run: function () { $('#themeToggle').click(); } },
            { label: 'Toggle eye protection', hint: 'Warm reading mode', ico: '◑', run: function () { var b = $('#eyeToggle'); if (b) b.click(); } },
            { label: 'Ask Sanjana AI about the news', hint: 'Open the AI tutor', ico: '✧', run: function () { go('/ai-tutor'); } },
            { label: 'Take a Prelims quiz', hint: 'Today\'s MCQs', ico: '◉', run: function () { go('/prelims'); } },
            { label: 'Write a Mains answer', hint: 'Practice answer writing', ico: '✎', run: function () { go('/mains'); } },
            { label: 'View my progress', hint: 'Streak and activity heatmap', ico: '📈', run: function () { go('/progress'); } }
        ];

        function go(href) {
            closeSearch();
            if (href.charAt(0) === '/') {
                window.history.pushState({}, '', href);
                route();
            }
        }

        function rowHTML(ico, title, sub, href, kbd) {
            return '<a class="cmdk-row" href="' + esc(href || '#') + '">' +
                '<span class="cmdk-ico" aria-hidden="true">' + ico + '</span>' +
                '<span class="cmdk-text"><strong>' + esc(title) + '</strong><span>' + esc(sub) + '</span></span>' +
                (kbd ? '<kbd>' + esc(kbd) + '</kbd>' : '') +
                '</a>';
        }

        function renderResults() {
            var q = input.value.trim();
            var ql = q.toLowerCase();
            items = [];
            var html = '';

            if (!q) {
                // No query: show quick pages + actions.
                html += '<div class="cmdk-section">Jump to</div>';
                PAGES_QUICK.slice(0, 6).forEach(function (p) {
                    items.push({ type: 'link', href: '/' + p.page });
                    html += rowHTML(p.ico, p.label, p.hint, '/' + p.page);
                });
                html += '<div class="cmdk-section">Actions</div>';
                ACTIONS.forEach(function (a, i) {
                    items.push({ type: 'action', action: a });
                    html += rowHTML(a.ico, a.label, a.hint, '#', '↵');
                });
                html += '<div class="cmdk-section">Try</div>' +
                    '<p class="res-empty" style="padding:12px;text-align:left;font-size:.85rem;">Type a topic, scheme, place or question — e.g. <em>farmer protest</em>, <em>kisan</em>, <em>rbi</em>, <em>gaganyaan</em>.</p>';
                results.innerHTML = html;
                activeIndex = -1;
                return;
            }

            // Match pages first
            var pageHits = PAGES_QUICK.filter(function (p) {
                return p.label.toLowerCase().indexOf(ql) > -1 || p.hint.toLowerCase().indexOf(ql) > -1;
            });
            if (pageHits.length) {
                html += '<div class="cmdk-section">Pages</div>';
                pageHits.forEach(function (p) {
                    items.push({ type: 'link', href: '/' + p.page });
                    html += rowHTML(p.ico, p.label, p.hint, '/' + p.page);
                });
            }

            // Match actions
            var actionHits = ACTIONS.filter(function (a) {
                return a.label.toLowerCase().indexOf(ql) > -1 || a.hint.toLowerCase().indexOf(ql) > -1;
            });
            if (actionHits.length) {
                html += '<div class="cmdk-section">Actions</div>';
                actionHits.forEach(function (a) {
                    items.push({ type: 'action', action: a });
                    html += rowHTML(a.ico, a.label, a.hint, '#', '↵');
                });
            }

            // Library results via semantic search
            var hits = SI_SEARCH.query(q, { region: region, limit: 12 });
            if (hits.length) {
                html += '<div class="cmdk-section">Library</div>';
                hits.forEach(function (h) {
                    var href = '/article/' + encodeURIComponent(h.topic.id);
                    items.push({ type: 'link', href: href });
                    html += rowHTML('📄', h.topic.title,
                        regionLabel(h.topic.region) + ' · ' + (h.topic.category || 'General') + ' · ' + (h.topic.gsPapers || []).join(', '),
                        href);
                });
            }

            if (!pageHits.length && !actionHits.length && !hits.length) {
                html = '<p class="res-empty">No match in the collected library yet. Try a broader term, or ask the AI tutor.</p>';
            }
            results.innerHTML = html;
            activeIndex = -1;
        }

        function moveActive(delta) {
            var rows = $$('.cmdk-row', results);
            if (!rows.length) return;
            activeIndex = (activeIndex + delta + rows.length) % rows.length;
            rows.forEach(function (r, i) { r.setAttribute('aria-selected', i === activeIndex ? 'true' : 'false'); });
            var cur = rows[activeIndex];
            if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
        }

        function activateActive() {
            var rows = $$('.cmdk-row', results);
            if (activeIndex >= 0 && rows[activeIndex]) { rows[activeIndex].click(); return; }
            if (rows.length === 1) rows[0].click();
        }

        function openSearch() {
            overlay.classList.add('open');
            setTimeout(function () { try { input.focus(); } catch (e) { } }, 30);
            renderResults();
        }
        function closeSearch() {
            overlay.classList.remove('open');
            activeIndex = -1;
        }

        $('#searchTrigger').addEventListener('click', openSearch);
        $('#overlayClose').addEventListener('click', closeSearch);
        overlay.addEventListener('click', function (e) { if (e.target === overlay) closeSearch(); });
        input.addEventListener('input', renderResults);
        $('#overlayFilters').addEventListener('click', function (e) {
            var b = e.target.closest('button'); if (!b) return;
            region = b.dataset.region;
            $$('#overlayFilters button').forEach(function (x) { x.classList.toggle('active', x === b); });
            renderResults();
        });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown') { e.preventDefault(); moveActive(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); moveActive(-1); }
            else if (e.key === 'Enter') {
                e.preventDefault();
                if (items.length && activeIndex >= 0) activateActive();
                else if (items.length && items.length === 1) activateActive();
                else if (items.length) { activeIndex = 0; activateActive(); }
            }
        });
        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
            if (e.key === 'Escape') {
                closeSearch();
                document.body.classList.remove('nav-open');
                var m = document.getElementById('authModal');
                if (m) m.classList.remove('open');
            }
        });
        results.addEventListener('click', function (e) {
            var row = e.target.closest('.cmdk-row');
            if (!row) return;
            var idx = $$('.cmdk-row', results).indexOf(row);
            var item = items[idx];
            if (item && item.type === 'action') {
                e.preventDefault();
                closeSearch();
                item.action.run();
                return;
            }
            if (row.getAttribute('href') && row.getAttribute('href') !== '#') closeSearch();
        });

        /* Bookmark delegation */
        document.addEventListener('click', function (e) {
            var b = e.target.closest('[data-bm]');
            if (!b) return;
            e.preventDefault();
            if (!SI_AUTH.user) {
                _requireLogin('bookmark');
                return;
            }
            var on = SI_STORE.toggleBookmark(b.dataset.bm);
            b.classList.toggle('on', on);
            b.textContent = on ? '★' : '☆';
            toast(on ? 'Saved to My Library.' : 'Removed from My Library.');
        });

        /* Smooth-scroll delegation for the article TOC */
        document.addEventListener('click', function (e) {
            var a = e.target.closest('[data-scroll-to]');
            if (!a) return;
            e.preventDefault();
            var el = document.getElementById(a.dataset.scrollTo);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }

    async function loadFeed() {
        /* 1. Supabase (preferred when configured) */
        if (supabaseClient) {
            try {
                var cutoff = getWeekAgoLocal();
                var sb = await supabaseClient
                    .from('topics')
                    .select('*')
                    .or('published.gte.' + new Date(cutoff).toISOString() + ',curated.eq.true')
                    .order('published', { ascending: false });
                if (!sb.error && Array.isArray(sb.data) && sb.data.length) {
                    var sevenDaysAgo = new Date(Date.now() - 7 * 86400000).getTime();
                    sb.data = sb.data.filter(function (row) {
                        var d = new Date(row.published || 0).getTime();
                        var u = new Date(row.updated || 0).getTime();
                        return row.curated || (!isNaN(d) && d >= sevenDaysAgo) || (!isNaN(u) && u >= sevenDaysAgo);
                    });
                    State.news = {
                        updated: new Date().toISOString(),
                        topics: sb.data.map(function (row) {
                            return {
                                id: row.slug || row.id,
                                title: row.title,
                                region: row.region,
                                regions: row.regions || [row.region],
                                category: row.category,
                                tags: row.tags || [],
                                gsPapers: row.gs_papers || [],
                                summary: row.summary,
                                summaryPoints: row.summary_points || row.summaryPoints,
                                whyItMatters: row.why_it_matters,
                                image: row.image,
                                imageCredit: row.image_credit,
                                readTime: row.read_time || 5,
                                published: row.published,
                                updated: row.updated,
                                importance: row.importance || 0,
                                importanceReason: row.importance_reason,
                                curated: !!row.curated,
                                sources: row.sources || [],
                                sections: row.sections || {}
                            };
                        })
                    };
                    return;
                }
            } catch (e) {
                /* fall through to JSON / seed */
            }
        }

        /* 2. Static JSON (written by the collector) */
        try {
            var res = await fetch('/data/news.json', { cache: 'no-store' });
            if (res.ok) {
                var json = await res.json();
                if (json && Array.isArray(json.topics) && json.topics.length) {
                    var c7 = getWeekAgoLocal();
                    var sevenDaysAgo = new Date(Date.now() - 7 * 86400000).getTime();
                    json.topics = json.topics.filter(function (t) {
                        var d = new Date(t.published || 0).getTime();
                        var u = new Date(t.updated || 0).getTime();
                        return t.curated || (!isNaN(d) && d >= sevenDaysAgo) || (!isNaN(u) && u >= sevenDaysAgo);
                    });
                    State.news = json;
                    return;
                }
            }
        } catch (e) {
            /* file:// or offline — fall back to seed */
        }

        /* 3. Seed */
        State.news = SEED_NEWS;
    }

    async function boot() {
        var seo = document.getElementById('seo-static-content');
        if (seo) seo.remove();
        wireShell();
        wireAuthUI();
        await loadFeed();
        await SI_AUTH.init();
        await _loadUserData();
        SI_AUTH.onChange(async function () {
            await _loadUserData();
            SI_STORE.touchDay();
            route();
        });
        var upd = $('#lastUpdated');
        if (upd && State.news.updated) upd.textContent = 'Updated ' + fmtRelative(State.news.updated);
        SI_STORE.touchDay();
        route();
        window.addEventListener('hashchange', route);
        document.dispatchEvent(new CustomEvent('si:ready'));
    }

    function wireAuthUI() {
        var modal = document.getElementById('authModal');
        var body = document.getElementById('authBody');
        var btn = document.getElementById('authBtn');
        var closeBtn = document.getElementById('authClose');
        if (!modal || !btn) return;

        function open(msg) {
            if (SI_AUTH.user) renderAccount();
            else {
                renderLogin();
                if (msg) {
                    var err = document.getElementById('auError');
                    if (err) err.textContent = msg;
                }
            }
            modal.classList.add('open');
            setTimeout(function () {
                var first = body.querySelector('input, select, textarea');
                if (first) first.focus();
            }, 50);
        }
        function close() { modal.classList.remove('open'); }

        window._openAuthModal = open;
        btn.addEventListener('click', function () { open(); });
        closeBtn.addEventListener('click', close);
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });

        // Trap focus inside the modal
        modal.addEventListener('keydown', function (e) {
            if (e.key !== 'Tab') return;
            var focusable = body.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
            if (!focusable.length) return;
            var first = focusable[0];
            var last = focusable[focusable.length - 1];

            if (e.shiftKey) {
                if (document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                }
            } else {
                if (document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });

        function renderLogin() {
            body.innerHTML =
                '<form id="loginForm">' +
                '<div style="text-align:center; margin-bottom: 16px;">' +
                '<img src="/logo.png" alt="Logo" width="48" height="48" style="border-radius: 12px; margin: 0 auto;">' +
                '</div>' +
                '<h2>Log in</h2>' +
                '<label for="auUsername">Username</label><input id="auUsername" type="text" autocomplete="username" required>' +
                '<label for="auPassword">Password</label><input id="auPassword" type="password" autocomplete="current-password" required>' +
                '<p class="auth-error" id="auError"></p>' +
                '<button class="btn btn-primary block" type="submit">Log in</button>' +
                '</form>' +
                '<a class="auth-link" id="auToSignup">Create an account</a>' +
                '<a class="auth-link" id="auToForgot">Forgot password?</a>';

            document.getElementById('loginForm').addEventListener('submit', async function (e) {
                e.preventDefault();
                var u = document.getElementById('auUsername').value.trim();
                var p = document.getElementById('auPassword').value;
                var err = document.getElementById('auError');
                err.textContent = '';
                if (!u || !p) { err.textContent = 'Username or password is incorrect.'; return; }
                var r = await SI_AUTH.signIn(u, p);
                if (r.error) { err.textContent = r.error; return; }
                close();
                toast('Welcome back, ' + u + '.');
            });
            document.getElementById('auToSignup').addEventListener('click', renderSignup);
            document.getElementById('auToForgot').addEventListener('click', renderForgot);
        }

        function renderSignup() {
            body.innerHTML =
                '<form id="signupForm">' +
                '<div style="text-align:center; margin-bottom: 16px;">' +
                '<img src="/logo.png" alt="Logo" width="48" height="48" style="border-radius: 12px; margin: 0 auto;">' +
                '</div>' +
                '<h2>Create account</h2>' +
                '<label for="auUsername">Username</label><input id="auUsername" type="text" autocomplete="username" placeholder="3–24 letters, numbers, underscores">' +
                '<label for="auPassword">Password</label><input id="auPassword" type="password" autocomplete="new-password" placeholder="At least 8 characters">' +
                '<label for="auSQ">Security question</label>' +
                '<select id="auSQ">' +
                '<option>What is your mother\'s maiden name?</option>' +
                '<option>What was the name of your first pet?</option>' +
                '<option>What city were you born in?</option>' +
                '<option>What is your favourite book?</option>' +
                '<option>What was your first school?</option>' +
                '</select>' +
                '<label for="auSA">Security answer</label><input id="auSA" type="text" autocomplete="off">' +
                '<p class="auth-error" id="auError"></p>' +
                '<button class="btn btn-primary block" type="submit">Create account</button>' +
                '</form>' +
                '<a class="auth-link" id="auToLogin">Already have an account? Log in</a>';

            document.getElementById('signupForm').addEventListener('submit', async function (e) {
                e.preventDefault();
                var u = document.getElementById('auUsername').value.trim();
                var p = document.getElementById('auPassword').value;
                var sq = document.getElementById('auSQ').value;
                var sa = document.getElementById('auSA').value.trim();
                var err = document.getElementById('auError');
                err.textContent = '';
                var r = await SI_AUTH.signUp(u, p, sq, sa);
                if (r.error) { err.textContent = r.error; return; }
                close();
                toast('Account created. You are logged in.');
            });
            document.getElementById('auToLogin').addEventListener('click', renderLogin);
        }

        function renderForgot() {
            body.innerHTML =
                '<h2>Reset password</h2>' +
                '<label for="auUsername">Username</label><input id="auUsername" type="text" autocomplete="username">' +
                '<button class="btn block" id="auLookup" type="button">Next</button>' +
                '<p class="auth-error" id="auError"></p>' +
                '<a class="auth-link" id="auToLogin">Back to login</a>';
            document.getElementById('auToLogin').addEventListener('click', renderLogin);
            document.getElementById('auLookup').addEventListener('click', async function () {
                var u = document.getElementById('auUsername').value.trim();
                var err = document.getElementById('auError');
                err.textContent = '';
                if (!u) { err.textContent = 'Enter your username.'; return; }
                var sq = await SI_AUTH.getSecurityQuestion(u);
                if (!sq) { err.textContent = 'No account found.'; return; }
                renderAnswerStep(u, sq);
            });
        }

        function renderAnswerStep(username, question) {
            body.innerHTML =
                '<h2>Reset password</h2>' +
                '<p class="auth-user">Username: <strong>' + esc(username) + '</strong></p>' +
                '<label for="auSA">' + esc(question) + '</label><input id="auSA" type="text" autocomplete="off">' +
                '<label for="auNewPass">New password</label><input id="auNewPass" type="password" autocomplete="new-password" placeholder="At least 8 characters">' +
                '<p class="auth-error" id="auError"></p>' +
                '<button class="btn btn-primary block" id="auReset" type="button">Reset password</button>' +
                '<a class="auth-link" id="auToLogin">Back to login</a>';
            document.getElementById('auToLogin').addEventListener('click', renderLogin);
            document.getElementById('auReset').addEventListener('click', async function () {
                var sa = document.getElementById('auSA').value.trim();
                var np = document.getElementById('auNewPass').value;
                var err = document.getElementById('auError');
                err.textContent = '';
                var r = await SI_AUTH.resetPassword(username, sa, np);
                if (r.error) { err.textContent = r.error; return; }
                toast('Password reset. You can log in now.');
                renderLogin();
            });
        }

        function renderAccount() {
            var u = SI_AUTH.username();
            body.innerHTML =
                '<h2>Your account</h2>' +
                '<p class="auth-user">Logged in as <strong>' + esc(u) + '</strong></p>' +
                '<button class="btn danger block" id="auLogout" type="button">Log out</button>' +
                '<button class="btn block" id="auErase" type="button" style="margin-top:8px">Erase all my data</button>';
            document.getElementById('auLogout').addEventListener('click', async function () {
                await SI_AUTH.signOut();
                _mem = { bookmarks: [], read: {}, notes: {}, missed: {}, mains: {}, quiz: { attempts: [], best: 0 }, days: [] };
                close(); route(); toast('Logged out.');
            });
            document.getElementById('auErase').addEventListener('click', async function () {
                if (!confirm('Erase bookmarks, notes, drafts, revision and progress?')) return;
                await SI_STORE.reset();
                close(); route(); toast('All your data erased.');
            });
        }
    }

    if (typeof document !== 'undefined') {
        // Intercept link clicks for SPA routing
        document.addEventListener('click', function (e) {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return; // Fix ctrl-click

            var link = e.target.closest('a');
            if (!link) return;
            var href = link.getAttribute('href');
            if (!href) return;

            if (href.indexOf('http') === 0 ||
                href.startsWith('mailto:') ||
                href.startsWith('tel:') ||
                href.endsWith('.html') ||
                href.startsWith('#') ||
                link.classList.contains('skip') ||
                link.target === '_blank') {
                return;
            }

            e.preventDefault();
            window.history.pushState({}, '', href);
            route(); // Re-render the page
        });

        window.addEventListener('popstate', route);

        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
        else boot();
    }

    /* ============================================================
       12. Exports
       ============================================================ */
    var exported = {
        SI_RSS: SI_RSS,
        SI_CLASSIFY: SI_CLASSIFY,
        SI_DEDUPE: SI_DEDUPE,
        SI_RELEVANCE: SI_RELEVANCE,
        SI_STORE: SI_STORE,
        SI_SEARCH: SI_SEARCH,
        SI_SUMMARY: SI_SUMMARY,
        SI_ARTICLE: SI_ARTICLE,
        SI_TUTOR: SI_TUTOR,
        SI_REVISION: SI_REVISION,
        SI_SPEECH: SI_SPEECH,
        computeStreak: computeStreak,
        getEffectiveToday: getEffectiveToday,
        isStaleDay: isStaleDay,
        computeBestStreak: computeBestStreak,
        SEED_NEWS: SEED_NEWS,
        generateDynamicQuestions: generateDynamicQuestions,
        SEED_SOURCES: SEED_SOURCES,
        SEED_SYLLABUS: SEED_SYLLABUS,
        SEED_QUESTIONS: SEED_QUESTIONS,
        ILLUSTRATIONS: ILLUSTRATIONS,
        getFallbackImage: getFallbackImage,
        State: State
    };

    if (typeof module === 'object' && module.exports) {
        module.exports = exported;
    } else {
        Object.keys(exported).forEach(function (k) { root[k] = exported[k]; });
    }
})(typeof self !== 'undefined' ? self : globalThis);