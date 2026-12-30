import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import type { Article, Reporter, UrlRedirect } from '../types/news';
import { SCHEMA_LIMITS } from '../types/news';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_HOMEPAGE_SECTIONS,
  DEFAULT_REPORTERS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_STATIC_PAGES,
  DEFAULT_SUBCATEGORIES,
} from './defaultSeedData';
import { auth, db, FIREBASE_RUNTIME_INFO } from './firebase';
import { calculateReadingTime, clampString, sanitizeRichHtml, sanitizeTags } from './utils';

export const BLOGGER_FEED_ASSET_URL = '/assets/aistudio/bharatstate-feed_fa2dfd45.xml';
export const MIGRATION_PROGRESS_STORAGE_KEY = `bs_blogger_migration_progress_v2_${FIREBASE_RUNTIME_INFO.projectId}`;

// ============================================================================
// DEVANAGARI -> SEO ASCII TRANSLITERATION
// ============================================================================

const DEVANAGARI_MAP: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au',
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
  क़: 'q', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f',
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ं': 'n', 'ँ': 'n', 'ः': 'h', '्': '',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

export function transliterateHindiToSlug(title: string, postIdSuffix: string): string {
  let out = '';
  for (let i = 0; i < title.length; i++) {
    const ch = title[i];
    if (DEVANAGARI_MAP[ch] !== undefined) {
      out += DEVANAGARI_MAP[ch];
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
    } else {
      out += ' ';
    }
  }
  const base = out
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 96)
    .replace(/-$/g, '');

  const cleanSuffix = postIdSuffix.replace(/[^a-z0-9]/gi, '').slice(-6).toLowerCase() || 'news';
  const slug = base.length >= 3 ? `${base}-${cleanSuffix}` : `bharat-state-${cleanSuffix}`;
  return slug.slice(0, SCHEMA_LIMITS.SLUG_MAX);
}

/**
 * Deterministic Firestore document ID for a legacy Blogger path (e.g. "/2026/11/blog-post_448.html")
 */
export function encodeRedirectDocId(originalPath: string): string {
  const normalized = normalizePermalinkPath(originalPath);
  const safe = normalized
    .replace(/^\/+/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 118);
  return `redir_${safe || 'legacy'}`;
}

export function normalizePermalinkPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/^https?:\/\/[^/]+/i, '');
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withSlash.replace(/\/+/g, '/').toLowerCase();
}

// ============================================================================
// CONSERVATIVE DISTRICT & TOPIC CLASSIFICATION (NO GUESSWORK -> ताज़ा खबरें)
// ============================================================================

const BKD_DISTRICTS: { name: string; keys: string[] }[] = [
  { name: 'झाँसी', keys: ['झांसी', 'झाँसी', 'मऊरानीपुर', 'बबीना', 'मोंठ', 'गरौठा', 'गुरसराय', 'पारीछा', 'चिरगांव', 'बरुआसागर'] },
  { name: 'बांदा', keys: ['बांदा', 'बाँदा', 'अतर्रा', 'बबेरू', 'नरैनी', 'तिंदवारी', 'पैलानी', 'कमासिन', 'बिसंडा'] },
  { name: 'हमीरपुर', keys: ['हमीरपुर', 'राठ', 'मौदहा', 'सुमेरपुर', 'कुरारा', 'सरीला', 'मुस्करा'] },
  { name: 'चित्रकूट', keys: ['चित्रकूट', 'कर्वी', 'मानिकपुर', 'राजापुर', 'पहाड़ी'] },
  { name: 'महोबा', keys: ['महोबा', 'चरखारी', 'कुलपहाड़', 'कबरई', 'पनवाड़ी'] },
  { name: 'जालौन', keys: ['जालौन', 'उरई', 'कालपी', 'कोंच', 'माधौगढ़'] },
  { name: 'ललितपुर', keys: ['ललितपुर', 'तालबेहट', 'महरौनी'] },
];

const UP_DISTRICTS: { name: string; keys: string[] }[] = [
  { name: 'अलीगढ़', keys: ['अलीगढ़', 'अलीगढ', 'एएमयू', 'AMU', 'हरदुआगंज', 'खैर', 'अतरौली', 'इगलास', 'गभाना'] },
  { name: 'लखनऊ', keys: ['लखनऊ', 'कैसरबाग', 'गोमतीनगर', 'हजरतगंज'] },
  { name: 'प्रयागराज', keys: ['प्रयागराज', 'महाकुंभ', 'संगम'] },
  { name: 'कानपुर', keys: ['कानपुर'] },
  { name: 'आगरा', keys: ['आगरा'] },
  { name: 'वाराणसी', keys: ['वाराणसी', 'बनारस', 'काशी'] },
  { name: 'अयोध्या', keys: ['अयोध्या'] },
  { name: 'मीरजापुर', keys: ['मीरजापुर', 'मिर्जापुर', 'चुनार', 'मड़िहान'] },
  { name: 'सोनभद्र', keys: ['सोनभद्र', 'रॉबर्ट्सगंज', 'ओबरा', 'दुद्धी'] },
  { name: 'चंदौली', keys: ['चंदौली', 'चकिया', 'मुगलसराय'] },
  { name: 'रायबरेली', keys: ['रायबरेली'] },
  { name: 'बागपत', keys: ['बागपत'] },
  { name: 'मऊ', keys: ['मऊ पुलिस', 'मऊ:', 'मऊ '] },
  { name: 'कासगंज', keys: ['कासगंज', 'सोरों', 'गंजडुंडवारा', 'सिढ़पुरा', 'सिढ़पुरा', 'सहावर'] },
  { name: 'एटा', keys: ['एटा-', 'एटा ', 'एटा:'] },
  { name: 'कुशीनगर', keys: ['कुशीनगर'] },
  { name: 'नोएडा', keys: ['नोएडा', 'ग्रेटर नोएडा'] },
  { name: 'गाजियाबाद', keys: ['गाजियाबाद'] },
  { name: 'मेरठ', keys: ['मेरठ'] },
  { name: 'मथुरा', keys: ['मथुरा', 'वृंदावन'] },
  { name: 'हाथरस', keys: ['हाथरस'] },
  { name: 'गोरखपुर', keys: ['गोरखपुर'] },
  { name: 'बरेली', keys: ['बरेली'] },
  { name: 'मुरादाबाद', keys: ['मुरादाबाद'] },
  { name: 'फतेहपुर', keys: ['फतेहपुर'] },
  { name: 'कौशांबी', keys: ['कौशांबी', 'कौशाम्बी'] },
  { name: 'प्रतापगढ़', keys: ['प्रतापगढ़'] },
  { name: 'जौनपुर', keys: ['जौनपुर'] },
  { name: 'बलिया', keys: ['बलिया'] },
  { name: 'गाजीपुर', keys: ['गाजीपुर'] },
  { name: 'आजमगढ़', keys: ['आजमगढ़'] },
  { name: 'सुल्तानपुर', keys: ['सुल्तानपुर', 'सुलतानपुर'] },
  { name: 'उन्नाव', keys: ['उन्नाव'] },
  { name: 'बुलंदशहर', keys: ['बुलंदशहर'] },
  { name: 'शाहजहांपुर', keys: ['शाहजहांपुर'] },
  { name: 'सीतापुर', keys: ['सीतापुर'] },
  { name: 'हरदोई', keys: ['हरदोई'] },
  { name: 'बाराबंकी', keys: ['बाराबंकी'] },
  { name: 'बहराइच', keys: ['बहराइच'] },
  { name: 'इटावा', keys: ['इटावा'] },
  { name: 'सहारनपुर', keys: ['सहारनपुर'] },
  { name: 'मुजफ्फरनगर', keys: ['मुजफ्फरनगर'] },
];

const NATIONAL_KEYS = [
  'जशपुर', 'छत्तीसगढ़', 'सरगुजा', 'फरसाबहार', 'पत्थलगांव', 'कुनकुरी', 'बगीचा', 'रायपुर', 'बिलासपुर',
  'नई दिल्ली', 'दिल्ली', 'महाराष्ट्र', 'मुंबई', 'मध्य प्रदेश', 'भोपाल', 'इंदौर', 'बिहार', 'पटना',
  'राजस्थान', 'जयपुर', 'गुजरात', 'पंजाब', 'हरियाणा', 'उत्तराखंड', 'कश्मीर', 'जम्मू',
  'संसद', 'सुप्रीम कोर्ट', 'प्रधानमंत्री', 'राष्ट्रपति', 'भारतीय सेना', 'शताब्दी एक्सप्रेस', 'केंद्र सरकार', 'भारत सरकार',
];

const TOPIC_RULES: { id: string; labelHi: string; keys: string[] }[] = [
  { id: 'cat_rajneeti', labelHi: 'राजनीति', keys: ['मुख्यमंत्री', 'डिप्टी सीएम', 'उपमुख्यमंत्री', 'विधायक', 'सांसद', 'मंत्री', 'भाजपा', 'बीजेपी', 'समाजवादी पार्टी', 'सपा ', 'कांग्रेस', 'बसपा', 'चुनाव', 'मतदान', 'विधानसभा', 'लोकसभा', 'कैबिनेट', 'अखिलेश यादव', 'योगी आदित्यनाथ', 'केशव प्रसाद मौर्य', 'विष्णुदेव साय', 'राहुल गांधी', 'नरेंद्र मोदी', 'सियासत', 'राजनीतिक'] },
  { id: 'cat_shiksha', labelHi: 'शिक्षा', keys: ['विश्वविद्यालय', 'यूनिवर्सिटी', 'एएमयू', 'AMU', 'विद्यालय', 'स्कूल', 'महाविद्यालय', 'कॉलेज', 'छात्र-छात्रा', 'विद्यार्थियों', 'शिक्षक', 'प्रधानाचार्य', 'बोर्ड परीक्षा', 'परीक्षाफल', 'पाठशाला', 'शिक्षा विभाग', 'दीक्षांत'] },
  { id: 'cat_khel', labelHi: 'खेल', keys: ['क्रिकेट', 'वॉलीबॉल', 'टूर्नामेंट', 'खेलो इंडिया', 'खेल महोत्सव', 'कबड्डी', 'फुटबॉल', 'हॉकी', 'बैडमिंटन', 'खिलाड़ियों', 'स्टेडियम', 'कुश्ती', 'दंगल', 'मैराथन'] },
  { id: 'cat_apradh', labelHi: 'अपराध', keys: ['फायरिंग', 'गोली मार', 'हत्या', 'बदमाश', 'गिरफ्तार', 'मुकदमा', 'साइबर ठग', 'ठगी', 'लूट', 'चोरी', 'डकैती', 'मारपीट', 'दुष्कर्म', 'बलात्कार', 'छेड़छाड़', 'गैंगस्टर', 'भू माफिया', 'माफिया', 'एनकाउंटर', 'मुठभेड़', 'अवैध शराब', 'गांजा', 'तस्करी', 'फांसी', 'आत्महत्या', 'शव बरामद', 'अवैध खनन', 'हुक्का बार', 'पुलिस ने पकड़ा', 'वारदात'] },
  { id: 'cat_swasthya', labelHi: 'स्वास्थ्य', keys: ['अस्पताल', 'मेडिकल कॉलेज', 'स्वास्थ्य शिविर', 'रक्तदान', 'टीकाकरण', 'चिकित्साधिकारी', 'सीएमओ', 'डेंगू', 'मलेरिया', 'नेत्र शिविर', 'स्वास्थ्य विभाग', 'आयुष्मान'] },
  { id: 'cat_dharm', labelHi: 'धर्म और संस्कृति', keys: ['महाकुंभ', 'छठ महापर्व', 'छठ पर्व', 'मंदिर', 'रामनवमी', 'दीपावली', 'दिवाली', 'होली मिलन', 'ईद', 'मोहर्रम', 'कांवड़', 'शोभायात्रा', 'भागवत कथा', 'महायज्ञ', 'जन्माष्टमी', 'नवरात्रि', 'हनुमान जयंती', 'गंगा आरती'] },
  { id: 'cat_rojgar', labelHi: 'रोजगार', keys: ['रोजगार मेला', 'सरकारी भर्ती', 'भर्ती परीक्षा', 'नियुक्ति पत्र', 'कौशल विकास'] },
  { id: 'cat_vyapar', labelHi: 'व्यापार', keys: ['व्यापार मंडल', 'किसान सम्मान', 'कृषि मंडी', 'जीएसटी', 'उद्यमी', 'फसल बीमा', 'धान खरीद', 'गेहूं खरीद', 'अर्थव्यवस्था'] },
  { id: 'cat_manoranjan', labelHi: 'मनोरंजन', keys: ['बॉलीवुड', 'सिनेमा', 'अभिनेता', 'अभिनेत्री', 'फिल्म महोत्सव', 'कवि सम्मेलन', 'मुशायरा'] },
  { id: 'cat_duniya', labelHi: 'दुनिया', keys: ['अमेरिका', 'पाकिस्तान', 'चीन', 'रूस', 'यूक्रेन', 'इजरायल', 'सऊदी अरब', 'अंतर्राष्ट्रीय'] },
];

// ============================================================================
// KNOWN BHARAT STATE REPORTERS EXTRACTED FROM HISTORICAL BYLINES
// ============================================================================

export interface ReporterSeed {
  id: string;
  name: string;
  nameEn: string;
  slug: string;
  designation: string;
  district: string;
  bio: string;
  matchKeys: string[];
}

export const HISTORICAL_REPORTERS: ReporterSeed[] = [
  {
    id: 'rep_bharat_state_desk',
    name: 'भारत स्टेट डेस्क',
    nameEn: 'Bharat State Desk',
    slug: 'bharat-state-desk',
    designation: 'संपादकीय न्यूज़ डेस्क',
    district: 'लखनऊ',
    bio: 'भारत स्टेट का केंद्रीय संपादकीय डेस्क — उत्तर प्रदेश, बुंदेलखंड और राष्ट्रीय समाचार कवरेज।',
    matchKeys: [],
  },
  {
    id: 'rep_arbaz_khan',
    name: 'अरबाज खान',
    nameEn: 'Arbaz Khan',
    slug: 'arbaz-khan-banda',
    designation: 'ब्यूरो संवाददाता — बांदा',
    district: 'बांदा',
    bio: 'बांदा एवं चित्रकूट धाम मंडल से जमीनी प्रशासनिक, सामाजिक व राजनीतिक रिपोर्टिंग।',
    matchKeys: ['अरबाज खान', 'अरबाज़ खान'],
  },
  {
    id: 'rep_chandrabhan_yadav',
    name: 'चंद्रभान यादव',
    nameEn: 'Chandrabhan Yadav',
    slug: 'chandrabhan-yadav-jashpur',
    designation: 'विशेष संवाददाता — जशपुर',
    district: 'जशपुर',
    bio: 'जशपुर व छत्तीसगढ़ क्षेत्र से क्षेत्रीय, शासन और जनसरोकार की रिपोर्टिंग।',
    matchKeys: ['चंद्रभान यादव', 'चन्द्रभान यादव'],
  },
  {
    id: 'rep_tariq_iqbal',
    name: 'तारिक़ इक़बाल',
    nameEn: 'Tariq Iqbal',
    slug: 'tariq-iqbal-jhansi',
    designation: 'वरिष्ठ संवाददाता — झाँसी',
    district: 'झाँसी',
    bio: 'झाँसी मंडल, बुंदेलखंड और रेलवे, शिक्षा व प्रशासनिक मुद्दों की प्रमुख रिपोर्टिंग।',
    matchKeys: ['तारिक़ इक़बाल', 'तारिक इकबाल', 'तारिक़ इक़बाल'],
  },
  {
    id: 'rep_ashish_varshney',
    name: 'आशीष वार्ष्णेय',
    nameEn: 'Ashish Varshney',
    slug: 'ashish-varshney-aligarh',
    designation: 'ब्यूरो संवाददाता — अलीगढ़',
    district: 'अलीगढ़',
    bio: 'अलीगढ़ एवं पश्चिमी उत्तर प्रदेश से अपराध, कानून-व्यवस्था व स्थानीय समाचार कवरेज।',
    matchKeys: ['आशीष वार्ष्णेय'],
  },
  {
    id: 'rep_ved_prakash_saraswat',
    name: 'वेद प्रकाश सारस्वत',
    nameEn: 'Ved Prakash Saraswat',
    slug: 'ved-prakash-saraswat',
    designation: 'संवाददाता — उत्तर प्रदेश',
    district: 'कासगंज',
    bio: 'कासगंज, एटा व उत्तर प्रदेश से क्षेत्रीय व जनहित से जुड़े समाचारों की रिपोर्टिंग।',
    matchKeys: ['वेद प्रकाश सारस्वत'],
  },
  {
    id: 'rep_aslam_khan',
    name: 'असलम खान',
    nameEn: 'Aslam Khan',
    slug: 'aslam-khan-jhansi',
    designation: 'संवाददाता — झाँसी',
    district: 'झाँसी',
    bio: 'झाँसी और बुंदेलखंड से जमीनी खबरों की रिपोर्टिंग।',
    matchKeys: ['असलम खान'],
  },
  {
    id: 'rep_santosh_gupta',
    name: 'संतोष गुप्ता',
    nameEn: 'Santosh Gupta',
    slug: 'santosh-gupta-mirzapur',
    designation: 'संवाददाता — मीरजापुर',
    district: 'मीरजापुर',
    bio: 'मीरजापुर व विंध्याचल मंडल से स्थानीय एवं विकास समाचार कवरेज।',
    matchKeys: ['संतोष गुप्ता'],
  },
  {
    id: 'rep_anuj_jaiswal',
    name: 'अनुज जायसवाल',
    nameEn: 'Anuj Jaiswal',
    slug: 'anuj-jaiswal-sonbhadra',
    designation: 'संवाददाता — सोनभद्र',
    district: 'सोनभद्र',
    bio: 'सोनभद्र जिले से ग्राउंड रिपोर्टिंग।',
    matchKeys: ['अनुज जायसवाल'],
  },
  {
    id: 'rep_dharmendra_kumar',
    name: 'धर्मेन्द्र कुमार',
    nameEn: 'Dharmendra Kumar',
    slug: 'dharmendra-kumar-chandauli',
    designation: 'संवाददाता — चंदौली',
    district: 'चंदौली',
    bio: 'चंदौली एवं पूर्वांचल क्षेत्र के संवाददाता।',
    matchKeys: ['धर्मेन्द्र कुमार', 'धर्मेंद्र कुमार'],
  },
  {
    id: 'rep_pawan_pandey',
    name: 'पवन पाण्डेय',
    nameEn: 'Pawan Pandey',
    slug: 'pawan-pandey-chitrakoot',
    designation: 'संवाददाता — चित्रकूट',
    district: 'चित्रकूट',
    bio: 'चित्रकूट धाम से जमीनी समाचार कवरेज।',
    matchKeys: ['पवन पाण्डेय', 'पवन पांडेय'],
  },
  {
    id: 'rep_om_shankar_shukla',
    name: 'ओम शंकर शुक्ला',
    nameEn: 'Om Shankar Shukla',
    slug: 'om-shankar-shukla-raebareli',
    designation: 'संवाददाता — रायबरेली',
    district: 'रायबरेली',
    bio: 'रायबरेली से क्षेत्रीय एवं प्रशासनिक समाचार कवरेज।',
    matchKeys: ['ओम शंकर शुक्ला', 'OM SHANKAR SHUKLA'],
  },
];

function decodeXmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function extractXmlTag(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`);
  return block.match(re)?.[1] ?? null;
}

// ============================================================================
// MIGRATION PLAN TYPES
// ============================================================================

export interface ParsedMigrationArticle {
  articleId: string;
  originalBloggerId: string;
  numericPostId: string;
  originalPermalink: string;
  redirectId: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  categoryIds: string[];
  primaryCategoryId: string;
  district: string;
  featuredImage: string;
  gallery: string[];
  videoUrl: string;
  reporterId: string;
  reporterName: string;
  tags: string[];
  seoTitle: string;
  seoDescription: string;
  focusKeywords: string;
  publishedIso: string;
  updatedIso: string;
  isFeatured: boolean;
  featuredOrder: number;
  isBreaking: boolean;
  isTrending: boolean;
  readingTimeMinutes: number;
  wordCount: number;
  imageCount: number;
  upgradedFullResCount: number;
  removedNativeVideoCount: number;
  preservedYoutubeCount: number;
  approxBytes: number;
}

export interface ExcludedFeedRecord {
  originalBloggerId: string;
  numericPostId: string;
  status: string;
  title: string;
  reason: 'draft' | 'soft_trashed' | 'zero_text_greeting_video';
  imageCount: number;
}

export interface BloggerMigrationPlan {
  feedTitle: string;
  blogId: string;
  totalEntries: number;
  liveEntries: number;
  eligibleArticles: ParsedMigrationArticle[];
  excludedRecords: ExcludedFeedRecord[];
  totalImagesInFeed: number;
  totalImagesInEligible: number;
  totalFullResUpgraded: number;
  totalNativeVideosRemoved: number;
  totalYoutubePreserved: number;
  primaryCategoryDistribution: Record<string, number>;
  allCategoryDistribution: Record<string, number>;
  reporterDistribution: Record<string, number>;
  fallbackTazaKhabreinCount: number;
  earliestPublishedIso: string;
  latestPublishedIso: string;
  maxDocumentBytes: number;
}

// ============================================================================
// PARSER & TRANSFORMER
// ============================================================================

export function parseBloggerAtomFeed(xmlText: string): BloggerMigrationPlan {
  const blogId = xmlText.match(/<feed[^>]*>[\s\S]*?<id>(.*?)<\/id>/)?.[1] || '';
  const feedTitle = decodeXmlEntities(
    xmlText.match(/<feed[^>]*>[\s\S]*?<title[^>]*>(.*?)<\/title>/)?.[1] || 'Bharatstate'
  );

  const entryMatches = [...xmlText.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
  const eligibleArticles: ParsedMigrationArticle[] = [];
  const excludedRecords: ExcludedFeedRecord[] = [];

  let liveEntries = 0;
  let totalImagesInFeed = 0;
  let totalImagesInEligible = 0;
  let totalFullResUpgraded = 0;
  let totalNativeVideosRemoved = 0;
  let totalYoutubePreserved = 0;
  let maxDocumentBytes = 0;

  const usedSlugs = new Set<string>();
  const primaryCategoryDistribution: Record<string, number> = {};
  const allCategoryDistribution: Record<string, number> = {};
  const reporterDistribution: Record<string, number> = {};

  for (const em of entryMatches) {
    const raw = em[1];
    const originalBloggerId = (extractXmlTag(raw, 'id') || '').trim();
    const numericPostId = originalBloggerId.split('.post-')[1] || originalBloggerId.replace(/[^0-9a-zA-Z]/g, '').slice(-16);
    const status = (extractXmlTag(raw, 'blogger:status') || 'UNKNOWN').trim();
    const titleRaw = decodeXmlEntities(extractXmlTag(raw, 'title') || '').replace(/\s+/g, ' ').trim();
    const contentRaw = decodeXmlEntities(extractXmlTag(raw, 'content') || '');
    const publishedIso = (extractXmlTag(raw, 'published') || extractXmlTag(raw, 'blogger:created') || new Date().toISOString()).trim();
    const updatedIso = (extractXmlTag(raw, 'updated') || publishedIso).trim();
    const filenameRaw = (extractXmlTag(raw, 'blogger:filename') || '').trim();

    // Count raw images across all entries for audit accuracy
    const rawImgCount = [...contentRaw.matchAll(/<img\b[^>]*>/gi)].length;
    totalImagesInFeed += rawImgCount;

    if (status === 'DRAFT') {
      excludedRecords.push({
        originalBloggerId,
        numericPostId,
        status,
        title: titleRaw || '(शीर्षकहीन ड्राफ्ट)',
        reason: 'draft',
        imageCount: rawImgCount,
      });
      continue;
    }

    if (status !== 'LIVE') {
      excludedRecords.push({
        originalBloggerId,
        numericPostId,
        status,
        title: titleRaw || '(हटाया गया पोस्ट)',
        reason: 'soft_trashed',
        imageCount: rawImgCount,
      });
      continue;
    }

    liveEntries++;

    // Plain text extraction to detect zero-text greeting videos
    const plainTextRaw = contentRaw
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!plainTextRaw) {
      excludedRecords.push({
        originalBloggerId,
        numericPostId,
        status,
        title: titleRaw,
        reason: 'zero_text_greeting_video',
        imageCount: rawImgCount,
      });
      continue;
    }

    // 1. Extract & upgrade all image references (anchor href -> full resolution, no base64!)
    const gallery: string[] = [];
    let upgradedCount = 0;

    let cleanedHtml = contentRaw.replace(
      /<a\b([^>]*?)\bhref=['"]([^'"]+)['"]([^>]*)>\s*<img\b([^>]*?)>\s*<\/a>/gi,
      (_fullMatch, _aPre, hrefUrl: string, _aPost, imgAttrs: string) => {
        const srcMatch = imgAttrs.match(/\bsrc=['"]([^'"]+)['"]/i);
        const origSrc = srcMatch ? srcMatch[1] : '';
        const candidateUrl =
          hrefUrl && /^https?:\/\//i.test(hrefUrl) && !hrefUrl.startsWith('data:')
            ? hrefUrl.trim()
            : origSrc.trim();

        if (!candidateUrl || candidateUrl.startsWith('data:')) {
          return '';
        }
        if (candidateUrl !== origSrc && origSrc) {
          upgradedCount++;
        }
        const safeUrl = clampString(candidateUrl, SCHEMA_LIMITS.URL_MAX);
        if (safeUrl && !gallery.includes(safeUrl) && gallery.length < SCHEMA_LIMITS.GALLERY_MAX) {
          gallery.push(safeUrl);
        }
        return `<figure class="my-5"><img src="${safeUrl}" alt="" loading="lazy" referrerpolicy="no-referrer" class="w-full h-auto rounded-none border border-[#E5E1DA]" /></figure>`;
      }
    );

    // Handle any standalone <img> not wrapped in <a>
    cleanedHtml = cleanedHtml.replace(/<img\b([^>]*?)>/gi, (tag, imgAttrs: string) => {
      if (tag.includes('referrerpolicy="no-referrer"')) return tag;
      const srcMatch = imgAttrs.match(/\bsrc=['"]([^'"]+)['"]/i);
      const rawSrc = srcMatch ? srcMatch[1].trim() : '';
      if (!rawSrc || rawSrc.startsWith('data:')) return '';
      // Upgrade s320 Blogger thumbnail to s1600 if standalone
      const upgradedSrc = rawSrc.includes('blogger.googleusercontent.com')
        ? rawSrc.replace(/\/s320\//, '/s1600/')
        : rawSrc;
      if (upgradedSrc !== rawSrc) upgradedCount++;
      const safeUrl = clampString(upgradedSrc, SCHEMA_LIMITS.URL_MAX);
      if (safeUrl && !gallery.includes(safeUrl) && gallery.length < SCHEMA_LIMITS.GALLERY_MAX) {
        gallery.push(safeUrl);
      }
      return `<img src="${safeUrl}" alt="" loading="lazy" referrerpolicy="no-referrer" class="w-full h-auto my-5 border border-[#E5E1DA]" />`;
    });

    // 2. Remove non-portable native Blogger video objects cleanly (preserving all surrounding text & images)
    let removedNativeVideoCount = 0;
    cleanedHtml = cleanedHtml.replace(
      /<div[^>]*class=['"][^'"]*separator[^'"]*['"][^>]*>\s*<object[^>]*class=['"][^'"]*BLOG_video_class[^'"]*['"][^>]*>[\s\S]*?<\/object>\s*<\/div>/gi,
      () => {
        removedNativeVideoCount++;
        return '';
      }
    );
    cleanedHtml = cleanedHtml.replace(
      /<object[^>]*class=['"][^'"]*BLOG_video_class[^'"]*['"][^>]*>[\s\S]*?<\/object>/gi,
      () => {
        removedNativeVideoCount++;
        return '';
      }
    );

    // 3. Extract verified YouTube iframe embeds into videoUrl (without deleting article text)
    let videoUrl = '';
    let preservedYoutubeCount = 0;
    cleanedHtml = cleanedHtml.replace(
      /<(?:div[^>]*>\s*)?<iframe\b[^>]*?\bsrc=['"]([^'"]*youtube\.com\/embed\/([a-zA-Z0-9_-]{11})[^'"]*)['"][^>]*>[\s\S]*?<\/iframe>(?:\s*<\/div>)?/gi,
      (_match, _embedSrc: string, vidId: string) => {
        if (!videoUrl && vidId) {
          videoUrl = `https://www.youtube.com/watch?v=${vidId}`;
          preservedYoutubeCount++;
        }
        return '';
      }
    );

    // Remove empty trailing <p><br /></p> clutter while preserving original paragraphs & formatting
    cleanedHtml = sanitizeRichHtml(cleanedHtml)
      .replace(/(?:<p>\s*(?:<br\s*\/?>|&nbsp;|\s)*<\/p>\s*)+$/gi, '')
      .replace(/<div[^>]*class=['"][^'"]*separator[^'"]*['"][^>]*>\s*<\/div>/gi, '')
      .trim();

    if (cleanedHtml.length < 10) {
      cleanedHtml = `<p>${plainTextRaw}</p>`;
    }
    cleanedHtml = cleanedHtml.slice(0, SCHEMA_LIMITS.CONTENT_MAX);

    // 4. Clean Excerpt (skip opening "रिपोर्ट :- ..." line for cleaner editorial deck)
    const excerptBase = plainTextRaw
      .replace(/^(?:रिपोर्ट|REPORT|ब्यूरो|संवाददाता)\s*[:\-–—\/]*\s*[^\n।\.]{0,55}/i, '')
      .trim() || plainTextRaw;
    const excerpt = clampString(
      excerptBase.length > 260 ? `${excerptBase.slice(0, 257).trim()}...` : excerptBase,
      SCHEMA_LIMITS.EXCERPT_MAX
    );
    const finalExcerpt = excerpt.length >= 5 ? excerpt : clampString(titleRaw, SCHEMA_LIMITS.EXCERPT_MAX);

    // 5. Reporter Attribution from opening byline (preserving original byline inside HTML!)
    const openingSlice = plainTextRaw.slice(0, 140);
    let matchedReporter = HISTORICAL_REPORTERS[0]; // default: भारत स्टेट डेस्क
    for (const rep of HISTORICAL_REPORTERS) {
      if (rep.matchKeys.length > 0 && rep.matchKeys.some((k) => openingSlice.includes(k))) {
        matchedReporter = rep;
        break;
      }
    }

    // 6. Conservative Category & District Auto-Mapping (NO guessing -> ताज़ा खबरें)
    const probe = `${titleRaw} ${plainTextRaw.slice(0, 360)}`;
    const catSet = new Set<string>();
    let district = '';

    for (const d of BKD_DISTRICTS) {
      if (d.keys.some((k) => probe.includes(k))) {
        district = d.name;
        catSet.add('cat_bundelkhand');
        catSet.add('cat_up');
        break;
      }
    }
    if (!district && (probe.includes('बुंदेलखंड') || probe.includes('बुन्देलखंड'))) {
      catSet.add('cat_bundelkhand');
      catSet.add('cat_up');
    }

    if (!district) {
      for (const d of UP_DISTRICTS) {
        if (d.keys.some((k) => probe.includes(k))) {
          district = d.name;
          catSet.add('cat_up');
          break;
        }
      }
    }
    if (!catSet.has('cat_up') && (probe.includes('उत्तर प्रदेश') || probe.includes('यूपी ') || probe.includes('यूपी:'))) {
      catSet.add('cat_up');
    }

    if (NATIONAL_KEYS.some((k) => probe.includes(k))) {
      catSet.add('cat_desh');
      if (
        !district &&
        (probe.includes('जशपुर') ||
          probe.includes('फरसाबहार') ||
          probe.includes('कुनकुरी') ||
          probe.includes('पत्थलगांव'))
      ) {
        district = 'जशपुर';
      }
    }

    const matchedTopics: string[] = [];
    const autoTags: string[] = [];
    if (district) autoTags.push(district);

    for (const rule of TOPIC_RULES) {
      if (rule.keys.some((k) => probe.includes(k))) {
        matchedTopics.push(rule.id);
        catSet.add(rule.id);
        autoTags.push(rule.labelHi);
      }
    }
    if (videoUrl) {
      catSet.add('cat_video');
      autoTags.push('वीडियो');
    }
    if (catSet.has('cat_bundelkhand')) autoTags.push('बुंदेलखंड');
    if (catSet.has('cat_up')) autoTags.push('उत्तर प्रदेश');

    let primaryCategoryId = 'cat_taza_khabrein';
    if (catSet.size === 0) {
      catSet.add('cat_taza_khabrein');
      autoTags.push('ताज़ा खबरें');
    } else {
      const strongBeatOrder = [
        'cat_khel',
        'cat_shiksha',
        'cat_rojgar',
        'cat_rajneeti',
        'cat_duniya',
        'cat_manoranjan',
        'cat_swasthya',
        'cat_dharm',
        'cat_vyapar',
        'cat_apradh',
      ];
      const topBeat = strongBeatOrder.find((id) => matchedTopics.includes(id));
      if (
        topBeat &&
        ['cat_khel', 'cat_shiksha', 'cat_rojgar', 'cat_rajneeti', 'cat_duniya', 'cat_manoranjan'].includes(topBeat)
      ) {
        primaryCategoryId = topBeat;
      } else if (catSet.has('cat_bundelkhand')) {
        primaryCategoryId = 'cat_bundelkhand';
      } else if (catSet.has('cat_up')) {
        primaryCategoryId = 'cat_up';
      } else if (catSet.has('cat_desh')) {
        primaryCategoryId = 'cat_desh';
      } else if (topBeat) {
        primaryCategoryId = topBeat;
      } else {
        primaryCategoryId = [...catSet][0];
      }
    }

    const categoryIds = [
      primaryCategoryId,
      ...[...catSet].filter((c) => c !== primaryCategoryId),
    ].slice(0, SCHEMA_LIMITS.CATEGORY_IDS_MAX);

    // 7. Unique SEO-friendly slug + redirect mapping
    let slug = transliterateHindiToSlug(titleRaw, numericPostId);
    if (usedSlugs.has(slug)) {
      slug = `${slug.slice(0, 150)}-${numericPostId.slice(-8)}`.slice(0, SCHEMA_LIMITS.SLUG_MAX);
    }
    usedSlugs.add(slug);

    const originalPermalink = filenameRaw ? normalizePermalinkPath(filenameRaw) : `/post/${numericPostId}`;
    const redirectId = encodeRedirectDocId(originalPermalink);
    const articleId = `blogger_${numericPostId}`.slice(0, SCHEMA_LIMITS.ID_MAX);

    const featuredImage = gallery[0] || '';
    const titleClamped = clampString(titleRaw, SCHEMA_LIMITS.TITLE_MAX);
    const words = plainTextRaw.split(/\s+/).length;
    const readingTimeMinutes = calculateReadingTime(cleanedHtml);
    const tags = sanitizeTags(Array.from(new Set(autoTags)));
    const approxBytes = new TextEncoder().encode(
      `${titleClamped}${cleanedHtml}${finalExcerpt}${featuredImage}${gallery.join('')}`
    ).length;

    if (approxBytes > maxDocumentBytes) maxDocumentBytes = approxBytes;
    totalImagesInEligible += gallery.length;
    totalFullResUpgraded += upgradedCount;
    totalNativeVideosRemoved += removedNativeVideoCount;
    totalYoutubePreserved += preservedYoutubeCount;

    primaryCategoryDistribution[primaryCategoryId] =
      (primaryCategoryDistribution[primaryCategoryId] || 0) + 1;
    for (const cid of categoryIds) {
      allCategoryDistribution[cid] = (allCategoryDistribution[cid] || 0) + 1;
    }
    reporterDistribution[matchedReporter.name] =
      (reporterDistribution[matchedReporter.name] || 0) + 1;

    eligibleArticles.push({
      articleId,
      originalBloggerId,
      numericPostId,
      originalPermalink,
      redirectId,
      title: titleClamped,
      slug,
      excerpt: finalExcerpt,
      content: cleanedHtml,
      categoryIds,
      primaryCategoryId,
      district: clampString(district, 100),
      featuredImage,
      gallery,
      videoUrl,
      reporterId: matchedReporter.id,
      reporterName: matchedReporter.name,
      tags,
      seoTitle: clampString(`${titleClamped} — BHARAT STATE`, SCHEMA_LIMITS.SEO_TITLE_MAX),
      seoDescription: clampString(finalExcerpt, SCHEMA_LIMITS.SEO_DESC_MAX),
      focusKeywords: clampString(tags.join(', '), 240),
      publishedIso,
      updatedIso,
      isFeatured: false,
      featuredOrder: 99,
      isBreaking: false,
      isTrending: false,
      readingTimeMinutes,
      wordCount: words,
      imageCount: gallery.length,
      upgradedFullResCount: upgradedCount,
      removedNativeVideoCount,
      preservedYoutubeCount,
      approxBytes,
    });
  }

  // Sort eligible articles chronologically descending (newest first)
  eligibleArticles.sort((a, b) => b.publishedIso.localeCompare(a.publishedIso));

  // Automatically curate top homepage slots (Featured 4 with high-res photos, Breaking 8, Trending 10)
  let featuredSlot = 0;
  for (let i = 0; i < eligibleArticles.length; i++) {
    const art = eligibleArticles[i];
    if (featuredSlot < 4 && art.featuredImage) {
      featuredSlot++;
      art.isFeatured = true;
      art.featuredOrder = featuredSlot;
    }
    if (i < 8) {
      art.isBreaking = true;
    }
    if (i < 12 && art.featuredImage) {
      art.isTrending = true;
    }
  }

  return {
    feedTitle,
    blogId,
    totalEntries: entryMatches.length,
    liveEntries,
    eligibleArticles,
    excludedRecords,
    totalImagesInFeed,
    totalImagesInEligible,
    totalFullResUpgraded,
    totalNativeVideosRemoved,
    totalYoutubePreserved,
    primaryCategoryDistribution,
    allCategoryDistribution,
    reporterDistribution,
    fallbackTazaKhabreinCount: primaryCategoryDistribution['cat_taza_khabrein'] || 0,
    earliestPublishedIso: eligibleArticles[eligibleArticles.length - 1]?.publishedIso || '',
    latestPublishedIso: eligibleArticles[0]?.publishedIso || '',
    maxDocumentBytes,
  };
}

/**
 * Converts ParsedMigrationArticle[] into runtime Article[] for Development Staging Preview
 */
export function buildPreviewArticlesFromPlan(plan: BloggerMigrationPlan): Article[] {
  return plan.eligibleArticles.map((item) => {
    const pubDate = new Date(item.publishedIso);
    const updDate = new Date(item.updatedIso);
    const pubTs = Timestamp.fromDate(Number.isNaN(pubDate.getTime()) ? new Date() : pubDate);
    const updTs = Timestamp.fromDate(Number.isNaN(updDate.getTime()) ? new Date() : updDate);

    return {
      id: item.articleId,
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt,
      content: item.content,
      categoryIds: item.categoryIds,
      primaryCategoryId: item.primaryCategoryId,
      district: item.district,
      featuredImage: item.featuredImage,
      featuredImageCaption: item.district ? `${item.district} — भारत स्टेट` : 'भारत स्टेट समाचार',
      featuredImageAlt: clampString(item.title, 240),
      gallery: item.gallery,
      videoUrl: item.videoUrl,
      reporterId: item.reporterId,
      reporterName: item.reporterName,
      reporterPhoto: '',
      authorId: 'blogger_staging_preview',
      tags: item.tags,
      seoTitle: item.seoTitle,
      seoDescription: item.seoDescription,
      focusKeywords: item.focusKeywords,
      originalBloggerId: item.originalBloggerId,
      originalPermalink: item.originalPermalink,
      status: 'published',
      isFeatured: item.isFeatured,
      featuredOrder: item.featuredOrder,
      isBreaking: item.isBreaking,
      isTrending: item.isTrending,
      isExclusive: false,
      views: 0,
      readingTimeMinutes: item.readingTimeMinutes,
      createdAt: pubTs,
      updatedAt: updTs,
      publishedAt: pubTs,
    };
  });
}

export function buildPreviewReporters(): Reporter[] {
  const now = Timestamp.fromDate(new Date());
  return HISTORICAL_REPORTERS.map((r) => ({
    id: r.id,
    name: r.name,
    nameEn: r.nameEn,
    slug: r.slug,
    photoURL: '',
    designation: r.designation,
    district: r.district,
    bio: r.bio,
    facebookUrl: 'https://www.facebook.com/bharat.state.2025',
    twitterUrl: '',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  }));
}

// ============================================================================
// SAFE RESUMABLE FIRESTORE BATCH MIGRATION EXECUTOR (NO OVERWRITES / NO DELETES)
// ============================================================================

export interface MigrationWriteLogEntry {
  timestamp: string;
  articleId: string;
  redirectId?: string;
  title: string;
  articlePath: string;
  redirectPath?: string;
  outcome: 'imported' | 'skipped_duplicate' | 'failed';
  failedPath?: string;
  errorCode?: string;
  errorMessage?: string;
  durationMs: number;
}

export interface MigrationFailedRecord {
  articleId: string;
  title: string;
  failedPath?: string;
  errorCode?: string;
  error: string;
}

export interface MigrationProgressState {
  startedAt: string;
  updatedAt: string;
  batchSize: number;
  runMode: 'test_1' | 'test_5' | 'full';
  targetLimit?: number;
  totalEligible: number;
  processedCount: number;
  importedCount: number;
  skippedDuplicateCount: number;
  failedCount: number;
  currentBatch: number;
  totalBatches: number;
  status: 'idle' | 'preparing' | 'running' | 'paused' | 'completed' | 'quota_paused' | 'error';
  lastError?: string;
  importedIds: string[];
  skippedIds: string[];
  failedRecords: MigrationFailedRecord[];
  recentLogs: MigrationWriteLogEntry[];
}

export interface MigrationVerificationReport {
  verifiedAt: string;
  firestorePublishedArticles: number;
  firestoreRedirectsCount: number;
  firestoreCategoriesCount: number;
  firestoreReportersCount: number;
  sampleImageChecks: { url: string; ok: boolean }[];
}

export interface DryRunCollectionPlan {
  collection: string;
  writeOrder: number;
  plannedTotal: number;
  alreadyInFirestore: number;
  toCreate: number;
  skippedDuplicates: number;
  notes: string;
}

export interface DryRunDuplicateSample {
  articleId: string;
  originalBloggerId: string;
  slug: string;
  title: string;
  reason: 'article_id_exists' | 'blogger_id_exists' | 'slug_collision';
}

export interface MigrationDryRunReport {
  generatedAt: string;
  projectId: string;
  firestoreDatabaseId: string;
  expectedProjectMatched: boolean;
  authCheck: {
    signedInEmail: string | null;
    emailVerified: boolean;
    uidMatchesContext: boolean;
    isBootstrappedSuperAdmin: boolean;
  };
  feedIntegrity: {
    totalEntries: number;
    liveEntries: number;
    eligibleArticles: number;
    excludedRecords: number;
    inFeedDuplicateArticleIds: number;
    inFeedDuplicateBloggerIds: number;
    inFeedDuplicateSlugs: number;
    inFeedDuplicateRedirectIds: number;
    invalidTimestamps: number;
    missingCategoryRefs: number;
    missingReporterRefs: number;
    oversizedDocs: number;
    schemaValidationFailures: string[];
    earliestPublishedIso: string;
    latestPublishedIso: string;
    maxDocumentBytes: number;
  };
  firestoreDuplicates: {
    articlesAlreadyInFirestore: number;
    matchedByArticleId: number;
    matchedByBloggerId: number;
    slugCollisionsOnNewArticles: number;
    redirectsAlreadyInFirestore: number;
    repairableMissingRedirects: number;
    samples: DryRunDuplicateSample[];
  };
  collections: DryRunCollectionPlan[];
  totalPlannedWrites: number;
  sparkDailyWriteQuotaPercent: number;
  readyToImport: boolean;
  blockers: string[];
}

/**
 * 100% READ-ONLY pre-import duplicate detection & dry-run report.
 * Performs ZERO Firestore writes while auditing target project isolation, auth bootstrap,
 * XML integrity, Firestore rules schema alignment, and live duplicate documents.
 */
export async function runBloggerMigrationDryRun(
  plan: BloggerMigrationPlan,
  adminUid: string
): Promise<MigrationDryRunReport> {
  const blockers: string[] = [];
  const expectedProjectMatched =
    FIREBASE_RUNTIME_INFO.projectId === 'bharatstate-28972' &&
    FIREBASE_RUNTIME_INFO.firestoreDatabaseId === '(default)';

  if (!expectedProjectMatched) {
    blockers.push(
      `Unexpected Firebase target: project="${FIREBASE_RUNTIME_INFO.projectId}", db="${FIREBASE_RUNTIME_INFO.firestoreDatabaseId}" (expected bharatstate-28972 / (default)).`
    );
  }

  const currentUser = auth.currentUser;
  const signedInEmail = currentUser?.email ?? null;
  const emailVerified = Boolean(currentUser?.emailVerified);
  const uidMatchesContext = Boolean(currentUser && currentUser.uid === adminUid);
  const isBootstrappedSuperAdmin = Boolean(
    emailVerified &&
      signedInEmail &&
      signedInEmail.toLowerCase() === 'bundelimenzo@gmail.com'
  );

  if (!currentUser) {
    blockers.push('No active Firebase Auth session. Sign in with an authorized Super Admin Google account.');
  } else if (!emailVerified) {
    blockers.push(`Signed-in email (${signedInEmail || 'unknown'}) is not verified.`);
  } else if (!uidMatchesContext) {
    blockers.push('Active Firebase Auth UID does not match Admin context UID.');
  }

  // 1. In-feed integrity & schema pre-check against planned foundation taxonomy
  const plannedCatIds = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
  const plannedRepIds = new Set([
    ...DEFAULT_REPORTERS.map((r) => r.id),
    ...HISTORICAL_REPORTERS.map((r) => r.id),
  ]);

  const feedArticleIds = new Set<string>();
  const feedBloggerIds = new Set<string>();
  const feedSlugs = new Set<string>();
  const feedRedirectIds = new Set<string>();

  let inFeedDuplicateArticleIds = 0;
  let inFeedDuplicateBloggerIds = 0;
  let inFeedDuplicateSlugs = 0;
  let inFeedDuplicateRedirectIds = 0;
  let invalidTimestamps = 0;
  let missingCategoryRefs = 0;
  let missingReporterRefs = 0;
  let oversizedDocs = 0;
  const schemaValidationFailures: string[] = [];

  for (const item of plan.eligibleArticles) {
    if (feedArticleIds.has(item.articleId)) inFeedDuplicateArticleIds++;
    feedArticleIds.add(item.articleId);
    if (feedBloggerIds.has(item.originalBloggerId)) inFeedDuplicateBloggerIds++;
    feedBloggerIds.add(item.originalBloggerId);
    if (feedSlugs.has(item.slug)) inFeedDuplicateSlugs++;
    feedSlugs.add(item.slug);
    if (feedRedirectIds.has(item.redirectId)) inFeedDuplicateRedirectIds++;
    feedRedirectIds.add(item.redirectId);

    if (
      Number.isNaN(new Date(item.publishedIso).getTime()) ||
      Number.isNaN(new Date(item.updatedIso).getTime())
    ) {
      invalidTimestamps++;
    }
    if (!plannedCatIds.has(item.primaryCategoryId) || item.categoryIds.some((c) => !plannedCatIds.has(c))) {
      missingCategoryRefs++;
    }
    if (!plannedRepIds.has(item.reporterId)) {
      missingReporterRefs++;
    }
    if (item.approxBytes > 900_000) {
      oversizedDocs++;
    }

    const articlePayload: Record<string, unknown> = {
      id: item.articleId,
      title: clampString(item.title, SCHEMA_LIMITS.TITLE_MAX),
      slug: item.slug,
      excerpt: clampString(item.excerpt, SCHEMA_LIMITS.EXCERPT_MAX),
      content: item.content.slice(0, SCHEMA_LIMITS.CONTENT_MAX),
      categoryIds: item.categoryIds.slice(0, SCHEMA_LIMITS.CATEGORY_IDS_MAX),
      primaryCategoryId: item.primaryCategoryId,
      reporterId: item.reporterId,
      reporterName: clampString(item.reporterName, SCHEMA_LIMITS.NAME_MAX),
      authorId: adminUid || 'dry_run_admin_uid',
      tags: sanitizeTags(item.tags),
    };
    const redirectPayload: Record<string, unknown> | null = item.originalPermalink
      ? {
          id: item.redirectId,
          originalPath: clampString(item.originalPermalink, 240),
          targetSlug: item.slug,
          articleId: item.articleId,
          originalBloggerId: clampString(item.originalBloggerId, 128),
        }
      : null;

    const valErr = validateMigrationArticlePayload(
      articlePayload,
      redirectPayload,
      plannedCatIds,
      plannedRepIds
    );
    if (valErr) {
      schemaValidationFailures.push(`${item.articleId}: ${valErr}`);
    }
  }

  if (inFeedDuplicateArticleIds > 0) {
    blockers.push(`${inFeedDuplicateArticleIds} duplicate article IDs detected in XML archive.`);
  }
  if (invalidTimestamps > 0) {
    blockers.push(`${invalidTimestamps} articles have invalid publication timestamps.`);
  }
  if (missingCategoryRefs > 0) {
    blockers.push(`${missingCategoryRefs} articles reference undefined categories.`);
  }
  if (missingReporterRefs > 0) {
    blockers.push(`${missingReporterRefs} articles reference undefined reporters.`);
  }
  if (oversizedDocs > 0) {
    blockers.push(`${oversizedDocs} articles exceed safe 900 KB document size.`);
  }
  if (schemaValidationFailures.length > 0) {
    blockers.push(`${schemaValidationFailures.length} articles failed Firestore rules pre-flight validation.`);
  }

  // 2. Live read-only Firestore duplicate scan (ZERO writes)
  let existingCatIds = new Set<string>();
  let existingSubIds = new Set<string>();
  let existingRepIds = new Set<string>();
  let existingSecIds = new Set<string>();
  let existingPageIds = new Set<string>();
  let existingSettingIds = new Set<string>();
  let existingBrkCount = 0;
  const existingArticleIds = new Set<string>();
  const existingBloggerIds = new Set<string>();
  const existingSlugs = new Set<string>();
  const existingRedirectIds = new Set<string>();

  try {
    const [catSnap, subSnap, repSnap, secSnap, pageSnap, setSnap, brkSnap, artSnap, redirSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'categories'), limit(100))),
        getDocs(query(collection(db, 'subcategories'), limit(100))),
        getDocs(query(collection(db, 'reporters'), limit(100))),
        getDocs(query(collection(db, 'homepageSections'), limit(50))),
        getDocs(query(collection(db, 'pages'), limit(50))),
        getDocs(query(collection(db, 'settings'), limit(10))),
        getDocs(query(collection(db, 'breakingNews'), limit(30))),
        getDocs(query(collection(db, 'articles'), limit(1500))),
        getDocs(query(collection(db, 'urlRedirects'), limit(1500))),
      ]);

    existingCatIds = new Set(catSnap.docs.map((d) => d.id));
    existingSubIds = new Set(subSnap.docs.map((d) => d.id));
    existingRepIds = new Set(repSnap.docs.map((d) => d.id));
    existingSecIds = new Set(secSnap.docs.map((d) => d.id));
    existingPageIds = new Set(pageSnap.docs.map((d) => d.id));
    existingSettingIds = new Set(setSnap.docs.map((d) => d.id));
    existingBrkCount = brkSnap.size;

    for (const d of artSnap.docs) {
      existingArticleIds.add(d.id);
      const data = d.data() as Partial<Article>;
      if (data.originalBloggerId) existingBloggerIds.add(data.originalBloggerId);
      if (data.slug) existingSlugs.add(data.slug);
    }
    for (const d of redirSnap.docs) {
      existingRedirectIds.add(d.id);
    }
  } catch (scanErr) {
    const code = extractFirestoreErrorCode(scanErr);
    const raw = scanErr instanceof Error ? scanErr.message : String(scanErr);
    blockers.push(`Read-only Firestore pre-scan failed (${code}): ${raw}`);
  }

  let matchedByArticleId = 0;
  let matchedByBloggerId = 0;
  let slugCollisionsOnNewArticles = 0;
  let repairableMissingRedirects = 0;
  let newArticlesToCreate = 0;
  let newRedirectsToCreate = 0;
  const duplicateSamples: DryRunDuplicateSample[] = [];

  for (const item of plan.eligibleArticles) {
    const byId = existingArticleIds.has(item.articleId);
    const byBlogger = existingBloggerIds.has(item.originalBloggerId);
    if (byId || byBlogger) {
      if (byId) matchedByArticleId++;
      else matchedByBloggerId++;

      if (duplicateSamples.length < 20) {
        duplicateSamples.push({
          articleId: item.articleId,
          originalBloggerId: item.originalBloggerId,
          slug: item.slug,
          title: item.title,
          reason: byId ? 'article_id_exists' : 'blogger_id_exists',
        });
      }

      if (byId && item.originalPermalink && !existingRedirectIds.has(item.redirectId)) {
        repairableMissingRedirects++;
        newRedirectsToCreate++;
      }
      continue;
    }

    newArticlesToCreate++;
    if (existingSlugs.has(item.slug)) {
      slugCollisionsOnNewArticles++;
      if (duplicateSamples.length < 20) {
        duplicateSamples.push({
          articleId: item.articleId,
          originalBloggerId: item.originalBloggerId,
          slug: item.slug,
          title: item.title,
          reason: 'slug_collision',
        });
      }
    }
    if (item.originalPermalink && !existingRedirectIds.has(item.redirectId)) {
      newRedirectsToCreate++;
    }
  }

  const allPlannedReporters = [...plannedRepIds];
  const catsToCreate = DEFAULT_CATEGORIES.filter((c) => !existingCatIds.has(c.id)).length;
  const subsToCreate = DEFAULT_SUBCATEGORIES.filter((s) => !existingSubIds.has(s.id)).length;
  const repsToCreate = allPlannedReporters.filter((id) => !existingRepIds.has(id)).length;
  const secsToCreate = DEFAULT_HOMEPAGE_SECTIONS.filter((s) => !existingSecIds.has(s.id)).length;
  const pagesToCreate = DEFAULT_STATIC_PAGES.filter((p) => !existingPageIds.has(p.slug)).length;
  const settingsToCreate = existingSettingIds.has('public') ? 0 : 1;
  const brkPlanned = Math.min(8, plan.eligibleArticles.length);
  const brkToCreate = existingBrkCount === 0 && newArticlesToCreate > 0 ? brkPlanned : 0;
  const activityLogToCreate = 1;

  const collections: DryRunCollectionPlan[] = [
    {
      collection: 'categories',
      writeOrder: 1,
      plannedTotal: DEFAULT_CATEGORIES.length,
      alreadyInFirestore: DEFAULT_CATEGORIES.length - catsToCreate,
      toCreate: catsToCreate,
      skippedDuplicates: DEFAULT_CATEGORIES.length - catsToCreate,
      notes: 'Parent taxonomy — committed in Batch 1 before subcategories & articles',
    },
    {
      collection: 'reporters',
      writeOrder: 1,
      plannedTotal: allPlannedReporters.length,
      alreadyInFirestore: allPlannedReporters.length - repsToCreate,
      toCreate: repsToCreate,
      skippedDuplicates: allPlannedReporters.length - repsToCreate,
      notes: '4 core + 12 historical bylines — committed in Batch 1 before articles',
    },
    {
      collection: 'homepageSections',
      writeOrder: 1,
      plannedTotal: DEFAULT_HOMEPAGE_SECTIONS.length,
      alreadyInFirestore: DEFAULT_HOMEPAGE_SECTIONS.length - secsToCreate,
      toCreate: secsToCreate,
      skippedDuplicates: DEFAULT_HOMEPAGE_SECTIONS.length - secsToCreate,
      notes: 'Homepage layout blocks — committed in Batch 1',
    },
    {
      collection: 'pages',
      writeOrder: 1,
      plannedTotal: DEFAULT_STATIC_PAGES.length,
      alreadyInFirestore: DEFAULT_STATIC_PAGES.length - pagesToCreate,
      toCreate: pagesToCreate,
      skippedDuplicates: DEFAULT_STATIC_PAGES.length - pagesToCreate,
      notes: 'Institutional & policy pages — committed in Batch 1',
    },
    {
      collection: 'settings',
      writeOrder: 1,
      plannedTotal: 1,
      alreadyInFirestore: settingsToCreate === 0 ? 1 : 0,
      toCreate: settingsToCreate,
      skippedDuplicates: settingsToCreate === 0 ? 1 : 0,
      notes: 'settings/public — committed in Batch 1',
    },
    {
      collection: 'subcategories',
      writeOrder: 2,
      plannedTotal: DEFAULT_SUBCATEGORIES.length,
      alreadyInFirestore: DEFAULT_SUBCATEGORIES.length - subsToCreate,
      toCreate: subsToCreate,
      skippedDuplicates: DEFAULT_SUBCATEGORIES.length - subsToCreate,
      notes: 'Child taxonomy — committed in Batch 2 strictly after categories exist',
    },
    {
      collection: 'articles',
      writeOrder: 3,
      plannedTotal: plan.eligibleArticles.length,
      alreadyInFirestore: matchedByArticleId + matchedByBloggerId,
      toCreate: newArticlesToCreate,
      skippedDuplicates: matchedByArticleId + matchedByBloggerId,
      notes: 'Sequential standalone writes after categories & reporters exist',
    },
    {
      collection: 'urlRedirects',
      writeOrder: 4,
      plannedTotal: plan.eligibleArticles.filter((a) => Boolean(a.originalPermalink)).length,
      alreadyInFirestore: plan.eligibleArticles.filter(
        (a) => Boolean(a.originalPermalink) && existingRedirectIds.has(a.redirectId)
      ).length,
      toCreate: newRedirectsToCreate,
      skippedDuplicates: plan.eligibleArticles.filter(
        (a) => Boolean(a.originalPermalink) && existingRedirectIds.has(a.redirectId)
      ).length,
      notes: 'Written immediately after each parent articles/{id} passes existsAfter()',
    },
    {
      collection: 'breakingNews',
      writeOrder: 5,
      plannedTotal: brkPlanned,
      alreadyInFirestore: existingBrkCount,
      toCreate: brkToCreate,
      skippedDuplicates: existingBrkCount > 0 ? brkPlanned : 0,
      notes: 'Top 8 ticker items (full run only when breakingNews is empty)',
    },
    {
      collection: 'activityLogs',
      writeOrder: 6,
      plannedTotal: 1,
      alreadyInFirestore: 0,
      toCreate: activityLogToCreate,
      skippedDuplicates: 0,
      notes: 'Immutable migration audit log entry (full run only)',
    },
  ];

  const totalPlannedWrites = collections.reduce((sum, c) => sum + c.toCreate, 0);
  const sparkDailyWriteQuotaPercent = Number(((totalPlannedWrites / 20000) * 100).toFixed(2));

  return {
    generatedAt: new Date().toISOString(),
    projectId: FIREBASE_RUNTIME_INFO.projectId,
    firestoreDatabaseId: FIREBASE_RUNTIME_INFO.firestoreDatabaseId,
    expectedProjectMatched,
    authCheck: {
      signedInEmail,
      emailVerified,
      uidMatchesContext,
      isBootstrappedSuperAdmin,
    },
    feedIntegrity: {
      totalEntries: plan.totalEntries,
      liveEntries: plan.liveEntries,
      eligibleArticles: plan.eligibleArticles.length,
      excludedRecords: plan.excludedRecords.length,
      inFeedDuplicateArticleIds,
      inFeedDuplicateBloggerIds,
      inFeedDuplicateSlugs,
      inFeedDuplicateRedirectIds,
      invalidTimestamps,
      missingCategoryRefs,
      missingReporterRefs,
      oversizedDocs,
      schemaValidationFailures: schemaValidationFailures.slice(0, 20),
      earliestPublishedIso: plan.earliestPublishedIso,
      latestPublishedIso: plan.latestPublishedIso,
      maxDocumentBytes: plan.maxDocumentBytes,
    },
    firestoreDuplicates: {
      articlesAlreadyInFirestore: matchedByArticleId + matchedByBloggerId,
      matchedByArticleId,
      matchedByBloggerId,
      slugCollisionsOnNewArticles,
      redirectsAlreadyInFirestore: existingRedirectIds.size,
      repairableMissingRedirects,
      samples: duplicateSamples,
    },
    collections,
    totalPlannedWrites,
    sparkDailyWriteQuotaPercent,
    readyToImport: blockers.length === 0,
    blockers,
  };
}

export function loadSavedMigrationProgress(): MigrationProgressState | null {
  try {
    const raw = localStorage.getItem(MIGRATION_PROGRESS_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as MigrationProgressState;
  } catch {
    return null;
  }
}

export function saveMigrationProgress(state: MigrationProgressState): void {
  try {
    localStorage.setItem(MIGRATION_PROGRESS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Non-fatal storage limit
  }
}

export function clearSavedMigrationProgress(): void {
  try {
    localStorage.removeItem(MIGRATION_PROGRESS_STORAGE_KEY);
  } catch {
    // Non-fatal
  }
}

/**
 * Ensures required categories (including ताज़ा खबरें), historical reporters, homepage sections,
 * static pages, and site settings exist in Firestore WITHOUT overwriting or deleting any existing documents.
 */
async function ensureFoundationCollectionsNonDestructive(adminUid: string): Promise<{
  createdCategories: number;
  createdReporters: number;
  createdSections: number;
}> {
  const [catSnap, repSnap, subSnap, secSnap, pageSnap, setSnap] = await Promise.all([
    getDocs(query(collection(db, 'categories'), limit(100))),
    getDocs(query(collection(db, 'reporters'), limit(100))),
    getDocs(query(collection(db, 'subcategories'), limit(100))),
    getDocs(query(collection(db, 'homepageSections'), limit(50))),
    getDocs(query(collection(db, 'pages'), limit(50))),
    getDocs(query(collection(db, 'settings'), limit(10))),
  ]);

  const existingCatIds = new Set(catSnap.docs.map((d) => d.id));
  const existingRepIds = new Set(repSnap.docs.map((d) => d.id));
  const existingSubIds = new Set(subSnap.docs.map((d) => d.id));
  const existingSecIds = new Set(secSnap.docs.map((d) => d.id));
  const existingPageIds = new Set(pageSnap.docs.map((d) => d.id));
  const existingSettingIds = new Set(setSnap.docs.map((d) => d.id));

  let createdCategories = 0;
  let createdReporters = 0;
  let createdSections = 0;

  // Batch 1: Categories, Reporters, HomepageSections, Pages, Settings
  const batch1 = writeBatch(db);
  let ops1 = 0;

  for (const cat of DEFAULT_CATEGORIES) {
    if (!existingCatIds.has(cat.id)) {
      batch1.set(doc(db, 'categories', cat.id), {
        ...cat,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCategories++;
      ops1++;
    }
  }

  const allReporters = [
    ...DEFAULT_REPORTERS,
    ...HISTORICAL_REPORTERS.map((r) => ({
      id: r.id,
      name: r.name,
      nameEn: r.nameEn,
      slug: r.slug,
      photoURL: '',
      designation: r.designation,
      district: r.district,
      bio: r.bio,
      facebookUrl: 'https://www.facebook.com/bharat.state.2025',
      twitterUrl: '',
      isActive: true,
    })),
  ];

  for (const rep of allReporters) {
    if (!existingRepIds.has(rep.id)) {
      batch1.set(doc(db, 'reporters', rep.id), {
        ...rep,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingRepIds.add(rep.id);
      createdReporters++;
      ops1++;
    }
  }

  for (const sec of DEFAULT_HOMEPAGE_SECTIONS) {
    if (!existingSecIds.has(sec.id)) {
      batch1.set(doc(db, 'homepageSections', sec.id), {
        ...sec,
        updatedAt: serverTimestamp(),
      });
      createdSections++;
      ops1++;
    }
  }

  for (const pg of DEFAULT_STATIC_PAGES) {
    if (!existingPageIds.has(pg.slug)) {
      batch1.set(doc(db, 'pages', pg.slug), {
        slug: pg.slug,
        titleHi: pg.titleHi,
        titleEn: pg.titleEn,
        content: pg.content,
        seoTitle: clampString(`${pg.titleHi} — BHARAT STATE`, SCHEMA_LIMITS.SEO_TITLE_MAX),
        seoDescription: clampString(`भारत स्टेट का आधिकारिक ${pg.titleEn} पृष्ठ।`, SCHEMA_LIMITS.SEO_DESC_MAX),
        isPublished: true,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
      ops1++;
    }
  }

  if (!existingSettingIds.has('public')) {
    batch1.set(doc(db, 'settings', 'public'), {
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: serverTimestamp(),
    });
    ops1++;
  }

  if (ops1 > 0) {
    await batch1.commit();
  }

  // Batch 2: Subcategories (after parent categories exist)
  const batch2 = writeBatch(db);
  let ops2 = 0;
  for (const sub of DEFAULT_SUBCATEGORIES) {
    if (!existingSubIds.has(sub.id)) {
      batch2.set(doc(db, 'subcategories', sub.id), {
        ...sub,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops2++;
    }
  }
  if (ops2 > 0) {
    await batch2.commit();
  }

  return { createdCategories, createdReporters, createdSections };
}

export interface ExecuteMigrationOptions {
  plan: BloggerMigrationPlan;
  adminUid: string;
  adminName: string;
  batchSize?: number; // Logical reporting batch size (50-100); writes commit sequentially per document
  maxArticlesToImport?: number; // Optional cap for staged tests (e.g. 1 or 5 pending articles)
  onProgress: (state: MigrationProgressState) => void;
  shouldStop?: () => boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_SLUG_RE = /^[a-z0-9-]+$/;

function extractFirestoreErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/permission[- ]denied|missing or insufficient permissions/i.test(msg)) return 'permission-denied';
  if (/resource[- ]exhausted|quota|429/i.test(msg)) return 'resource-exhausted';
  if (/unauthenticated/i.test(msg)) return 'unauthenticated';
  return 'unknown';
}

function formatWriteErrorDiagnostic(params: {
  path: string;
  err: unknown;
  email: string | null;
  emailVerified: boolean;
}): { code: string; message: string } {
  const code = extractFirestoreErrorCode(params.err);
  const rawMessage = params.err instanceof Error ? params.err.message : String(params.err);
  if (code === 'permission-denied') {
    return {
      code,
      message: `Firestore denied write to "${params.path}" (code: permission-denied; signedIn: ${params.email || 'none'}; verified: ${params.emailVerified}; project: ${FIREBASE_RUNTIME_INFO.projectId}; db: ${FIREBASE_RUNTIME_INFO.firestoreDatabaseId}). Raw: ${rawMessage}`,
    };
  }
  return {
    code,
    message: `Firestore write failed at "${params.path}" (code: ${code}): ${rawMessage}`,
  };
}

export function validateMigrationArticlePayload(
  articlePayload: Record<string, unknown>,
  redirectPayload: Record<string, unknown> | null,
  existingCategoryIds: Set<string>,
  existingReporterIds: Set<string>
): string | null {
  const id = String(articlePayload.id || '');
  const slug = String(articlePayload.slug || '');
  const title = String(articlePayload.title || '');
  const excerpt = String(articlePayload.excerpt || '');
  const content = String(articlePayload.content || '');
  const primaryCategoryId = String(articlePayload.primaryCategoryId || '');
  const reporterId = String(articlePayload.reporterId || '');
  const authorId = String(articlePayload.authorId || '');
  const categoryIds = Array.isArray(articlePayload.categoryIds) ? articlePayload.categoryIds : [];

  if (!id || id.length > 128 || !VALID_ID_RE.test(id)) return `Invalid article.id ("${id}")`;
  if (title.length < 3 || title.length > 320) return `Invalid article.title length (${title.length})`;
  if (!slug || slug.length > 180 || !VALID_SLUG_RE.test(slug)) return `Invalid article.slug ("${slug}")`;
  if (excerpt.length < 5 || excerpt.length > 600) return `Invalid article.excerpt length (${excerpt.length})`;
  if (content.length < 10 || content.length > 120000) return `Invalid article.content length (${content.length})`;
  if (categoryIds.length < 1 || categoryIds.length > 5) return `Invalid article.categoryIds count (${categoryIds.length})`;
  if (!VALID_ID_RE.test(String(categoryIds[0] || ''))) return `Invalid article.categoryIds[0]`;
  if (!VALID_ID_RE.test(primaryCategoryId)) return `Invalid article.primaryCategoryId ("${primaryCategoryId}")`;
  if (!existingCategoryIds.has(primaryCategoryId)) {
    return `Referenced category doc "categories/${primaryCategoryId}" does not exist in Firestore`;
  }
  if (!VALID_ID_RE.test(reporterId)) return `Invalid article.reporterId ("${reporterId}")`;
  if (!existingReporterIds.has(reporterId)) {
    return `Referenced reporter doc "reporters/${reporterId}" does not exist in Firestore`;
  }
  if (!VALID_ID_RE.test(authorId)) return `Invalid article.authorId`;

  if (redirectPayload) {
    const rid = String(redirectPayload.id || '');
    const origPath = String(redirectPayload.originalPath || '');
    const targetSlug = String(redirectPayload.targetSlug || '');
    if (!rid || rid.length > 128 || !VALID_ID_RE.test(rid)) return `Invalid urlRedirect.id ("${rid}")`;
    if (origPath.length < 1 || origPath.length > 240) return `Invalid urlRedirect.originalPath length (${origPath.length})`;
    if (!targetSlug || targetSlug.length > 180 || !VALID_SLUG_RE.test(targetSlug)) {
      return `Invalid urlRedirect.targetSlug ("${targetSlug}")`;
    }
  }
  return null;
}

export async function executeResumableBloggerMigration({
  plan,
  adminUid,
  adminName,
  batchSize = 50,
  maxArticlesToImport,
  onProgress,
  shouldStop,
}: ExecuteMigrationOptions): Promise<MigrationProgressState> {
  const safeBatchSize = Math.max(50, Math.min(100, batchSize));
  const totalEligible = plan.eligibleArticles.length;
  const runMode: MigrationProgressState['runMode'] =
    maxArticlesToImport === 1 ? 'test_1' : maxArticlesToImport === 5 ? 'test_5' : 'full';
  const totalBatches =
    maxArticlesToImport && maxArticlesToImport > 0
      ? 1
      : Math.ceil(totalEligible / safeBatchSize);

  const state: MigrationProgressState = {
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    batchSize: safeBatchSize,
    runMode,
    targetLimit: maxArticlesToImport,
    totalEligible,
    processedCount: 0,
    importedCount: 0,
    skippedDuplicateCount: 0,
    failedCount: 0,
    currentBatch: 0,
    totalBatches,
    status: 'preparing',
    importedIds: [],
    skippedIds: [],
    failedRecords: [],
    recentLogs: [],
  };

  const pushLog = (entry: MigrationWriteLogEntry) => {
    state.recentLogs = [entry, ...state.recentLogs].slice(0, 60);
  };

  onProgress({ ...state });
  saveMigrationProgress(state);

  // Step 0: Verify active Firebase Auth identity & refresh ID token cleanly before any writes
  const currentUser = auth.currentUser;
  if (!currentUser) {
    state.status = 'error';
    state.lastError =
      'No active Firebase Auth session detected on the shared SDK instance. Please sign in again with an authorized Super Admin account.';
    state.updatedAt = new Date().toISOString();
    saveMigrationProgress(state);
    onProgress({ ...state });
    return state;
  }
  if (currentUser.uid !== adminUid) {
    state.status = 'error';
    state.lastError =
      'Authenticated Firebase UID mismatch between AuthContext and active Firebase Auth SDK. Please refresh and sign in again.';
    state.updatedAt = new Date().toISOString();
    saveMigrationProgress(state);
    onProgress({ ...state });
    return state;
  }
  if (!currentUser.emailVerified) {
    state.status = 'error';
    state.lastError = `Signed-in account (${currentUser.email || 'unknown'}) does not have a verified email token required by Firestore security rules.`;
    state.updatedAt = new Date().toISOString();
    saveMigrationProgress(state);
    onProgress({ ...state });
    return state;
  }

  try {
    await currentUser.getIdToken(true);
  } catch (tokenErr) {
    state.status = 'error';
    state.lastError = `Unable to refresh Firebase Auth ID token before migration: ${
      tokenErr instanceof Error ? tokenErr.message : String(tokenErr)
    }`;
    state.updatedAt = new Date().toISOString();
    saveMigrationProgress(state);
    onProgress({ ...state });
    return state;
  }

  // Step 1: Ensure categories, reporters, sections exist without overwriting any existing doc
  try {
    await ensureFoundationCollectionsNonDestructive(adminUid);
  } catch (foundationErr) {
    const diag = formatWriteErrorDiagnostic({
      path: 'foundation-collections (categories/reporters/homepageSections/pages/settings/subcategories)',
      err: foundationErr,
      email: currentUser.email,
      emailVerified: currentUser.emailVerified,
    });
    state.status = 'error';
    state.lastError = diag.message;
    state.updatedAt = new Date().toISOString();
    saveMigrationProgress(state);
    onProgress({ ...state });
    return state;
  }

  // Step 2: Duplicate detection & relational reference scan (read-only)
  const [existingArticlesSnap, existingRedirectsSnap, existingCategoriesSnap, existingReportersSnap] =
    await Promise.all([
      getDocs(query(collection(db, 'articles'), limit(1500))),
      getDocs(query(collection(db, 'urlRedirects'), limit(1500))),
      getDocs(query(collection(db, 'categories'), limit(100))),
      getDocs(query(collection(db, 'reporters'), limit(100))),
    ]);

  const existingArticleIds = new Set<string>();
  const existingBloggerIds = new Set<string>();
  const existingSlugs = new Set<string>();
  const existingSlugByArticleId = new Map<string, string>();

  for (const d of existingArticlesSnap.docs) {
    existingArticleIds.add(d.id);
    const data = d.data() as Partial<Article>;
    if (data.originalBloggerId) existingBloggerIds.add(data.originalBloggerId);
    if (data.slug) {
      existingSlugs.add(data.slug);
      existingSlugByArticleId.set(d.id, data.slug);
    }
  }
  const existingRedirectIds = new Set(existingRedirectsSnap.docs.map((d) => d.id));
  const existingCategoryIds = new Set(existingCategoriesSnap.docs.map((d) => d.id));
  const existingReporterIds = new Set(existingReportersSnap.docs.map((d) => d.id));

  state.status = 'running';
  onProgress({ ...state });

  const buildPayloads = (item: ParsedMigrationArticle) => {
    let finalSlug = item.slug;
    if (existingSlugs.has(finalSlug)) {
      finalSlug = `${finalSlug.slice(0, 150)}-${item.numericPostId.slice(-6)}`.slice(
        0,
        SCHEMA_LIMITS.SLUG_MAX
      );
    }

    const pubDate = new Date(item.publishedIso);
    const publishedAtTs = Timestamp.fromDate(
      Number.isNaN(pubDate.getTime()) ? new Date() : pubDate
    );

    const trimmedDistrict = clampString(item.district, 100);
    const trimmedFeaturedImage = clampString(item.featuredImage, SCHEMA_LIMITS.URL_MAX);
    const trimmedVideoUrl = clampString(item.videoUrl, 500);
    const trimmedFocusKeywords = clampString(item.focusKeywords, 240);
    const cleanGallery = item.gallery.slice(0, SCHEMA_LIMITS.GALLERY_MAX);
    const cleanTags = sanitizeTags(item.tags);

    // Omit empty optional string fields so Firestore rules short-circuit !(field in data)
    // while preserving 100% of real metadata, full-res images, galleries, tags, and permalinks.
    const articlePayload: Record<string, unknown> = {
      id: item.articleId,
      title: clampString(item.title, SCHEMA_LIMITS.TITLE_MAX),
      slug: finalSlug,
      excerpt: clampString(item.excerpt, SCHEMA_LIMITS.EXCERPT_MAX),
      content: item.content.slice(0, SCHEMA_LIMITS.CONTENT_MAX),
      categoryIds: item.categoryIds.slice(0, SCHEMA_LIMITS.CATEGORY_IDS_MAX),
      primaryCategoryId: item.primaryCategoryId,
      featuredImageCaption: clampString(
        trimmedDistrict ? `${trimmedDistrict} — भारत स्टेट` : 'भारत स्टेट समाचार',
        SCHEMA_LIMITS.CAPTION_MAX
      ),
      featuredImageAlt: clampString(item.title, 240),
      gallery: cleanGallery,
      reporterId: item.reporterId,
      reporterName: clampString(item.reporterName, SCHEMA_LIMITS.NAME_MAX),
      authorId: adminUid,
      tags: cleanTags,
      seoTitle: clampString(item.seoTitle, SCHEMA_LIMITS.SEO_TITLE_MAX),
      seoDescription: clampString(item.seoDescription, SCHEMA_LIMITS.SEO_DESC_MAX),
      originalBloggerId: clampString(item.originalBloggerId, 128),
      originalPermalink: clampString(item.originalPermalink, 240),
      status: 'published',
      isFeatured: item.isFeatured,
      featuredOrder: item.featuredOrder,
      isBreaking: item.isBreaking,
      isTrending: item.isTrending,
      isExclusive: false,
      views: 0,
      readingTimeMinutes: Math.max(1, Math.min(120, item.readingTimeMinutes || 2)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      publishedAt: publishedAtTs,
    };

    if (trimmedDistrict) articlePayload.district = trimmedDistrict;
    if (trimmedFeaturedImage) articlePayload.featuredImage = trimmedFeaturedImage;
    if (trimmedVideoUrl) articlePayload.videoUrl = trimmedVideoUrl;
    if (trimmedFocusKeywords) articlePayload.focusKeywords = trimmedFocusKeywords;

    const includeRedirect = Boolean(!existingRedirectIds.has(item.redirectId) && item.originalPermalink);
    const redirectPayload: Record<string, unknown> | null = includeRedirect
      ? {
          id: item.redirectId,
          originalPath: clampString(item.originalPermalink, 240),
          targetSlug: finalSlug,
          articleId: item.articleId,
          originalBloggerId: clampString(item.originalBloggerId, 128),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }
      : null;

    return { finalSlug, articlePayload, redirectPayload };
  };

  // Step 3: Sequential per-document execution (1 standalone setDoc for article, then 1 standalone setDoc for redirect).
  // Why sequential standalone writes instead of combined batches?
  // 1) Each document gets its own full 1,000-expression Firestore Security Rules evaluation budget.
  // 2) Zero risk of hitting Firestore's 20-lookup atomic batch limit or concurrent auth/write contention.
  // 3) Exact collection/document path error attribution (articles/{id} vs urlRedirects/{id}).
  let attemptedNewCount = 0;

  for (let idx = 0; idx < totalEligible; idx++) {
    if (shouldStop && shouldStop()) {
      state.status = 'paused';
      state.updatedAt = new Date().toISOString();
      saveMigrationProgress(state);
      onProgress({ ...state });
      return state;
    }

    if (maxArticlesToImport && attemptedNewCount >= maxArticlesToImport) {
      break;
    }

    const item = plan.eligibleArticles[idx];
    state.currentBatch =
      maxArticlesToImport && maxArticlesToImport > 0
        ? 1
        : Math.floor(idx / safeBatchSize) + 1;

    const articlePath = `articles/${item.articleId}`;
    const redirectPath = item.originalPermalink ? `urlRedirects/${item.redirectId}` : undefined;
    const startedMs = performance.now();

    // Non-destructive duplicate protection: never overwrite existing articles
    if (
      existingBloggerIds.has(item.originalBloggerId) ||
      existingArticleIds.has(item.articleId)
    ) {
      // Repair only missing redirect mapping if the article already exists without one
      if (
        existingArticleIds.has(item.articleId) &&
        item.originalPermalink &&
        !existingRedirectIds.has(item.redirectId)
      ) {
        const storedSlug = existingSlugByArticleId.get(item.articleId) || item.slug;
        try {
          await setDoc(doc(db, 'urlRedirects', item.redirectId), {
            id: item.redirectId,
            originalPath: clampString(item.originalPermalink, 240),
            targetSlug: storedSlug,
            articleId: item.articleId,
            originalBloggerId: clampString(item.originalBloggerId, 128),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          existingRedirectIds.add(item.redirectId);
        } catch {
          // Non-fatal redirect repair attempt; do not alter existing article
        }
      }

      state.skippedDuplicateCount++;
      state.skippedIds.push(item.articleId);
      state.processedCount++;
      if (!maxArticlesToImport) {
        if (state.processedCount % 10 === 0 || idx === totalEligible - 1) {
          state.updatedAt = new Date().toISOString();
          onProgress({ ...state });
        }
      }
      continue;
    }

    attemptedNewCount++;

    if (item.approxBytes > 900_000) {
      const errMsg = `Document exceeds safe Firestore size bound (${item.approxBytes} bytes).`;
      state.failedCount++;
      state.failedRecords.push({
        articleId: item.articleId,
        title: item.title,
        failedPath: articlePath,
        errorCode: 'document-too-large',
        error: errMsg,
      });
      state.lastError = errMsg;
      state.processedCount++;
      pushLog({
        timestamp: new Date().toISOString(),
        articleId: item.articleId,
        redirectId: item.redirectId,
        title: item.title,
        articlePath,
        redirectPath,
        outcome: 'failed',
        failedPath: articlePath,
        errorCode: 'document-too-large',
        errorMessage: errMsg,
        durationMs: Math.round(performance.now() - startedMs),
      });
      state.updatedAt = new Date().toISOString();
      saveMigrationProgress(state);
      onProgress({ ...state });
      continue;
    }

    const { finalSlug, articlePayload, redirectPayload } = buildPayloads(item);

    // Pre-flight rule alignment check before touching Firestore
    const validationErr = validateMigrationArticlePayload(
      articlePayload,
      redirectPayload,
      existingCategoryIds,
      existingReporterIds
    );
    if (validationErr) {
      state.failedCount++;
      state.failedRecords.push({
        articleId: item.articleId,
        title: item.title,
        failedPath: articlePath,
        errorCode: 'pre-flight-validation-failed',
        error: validationErr,
      });
      state.lastError = `${articlePath}: ${validationErr}`;
      state.processedCount++;
      pushLog({
        timestamp: new Date().toISOString(),
        articleId: item.articleId,
        redirectId: item.redirectId,
        title: item.title,
        articlePath,
        redirectPath,
        outcome: 'failed',
        failedPath: articlePath,
        errorCode: 'pre-flight-validation-failed',
        errorMessage: validationErr,
        durationMs: Math.round(performance.now() - startedMs),
      });
      state.updatedAt = new Date().toISOString();
      saveMigrationProgress(state);
      onProgress({ ...state });
      continue;
    }

    // Write 1: standalone articles/{articleId}
    try {
      await setDoc(doc(db, 'articles', item.articleId), articlePayload);
    } catch (artErr) {
      const diag = formatWriteErrorDiagnostic({
        path: articlePath,
        err: artErr,
        email: currentUser.email,
        emailVerified: currentUser.emailVerified,
      });

      if (diag.code === 'resource-exhausted') {
        state.status = 'quota_paused';
        state.lastError =
          'Firestore quota limit reached. Progress has been saved — you can safely resume later without duplicating already imported articles.';
        state.updatedAt = new Date().toISOString();
        saveMigrationProgress(state);
        onProgress({ ...state });
        return state;
      }

      state.failedCount++;
      state.failedRecords.push({
        articleId: item.articleId,
        title: item.title,
        failedPath: articlePath,
        errorCode: diag.code,
        error: diag.message,
      });
      state.lastError = diag.message;
      state.processedCount++;
      pushLog({
        timestamp: new Date().toISOString(),
        articleId: item.articleId,
        redirectId: item.redirectId,
        title: item.title,
        articlePath,
        redirectPath,
        outcome: 'failed',
        failedPath: articlePath,
        errorCode: diag.code,
        errorMessage: diag.message,
        durationMs: Math.round(performance.now() - startedMs),
      });
      state.updatedAt = new Date().toISOString();
      saveMigrationProgress(state);
      onProgress({ ...state });
      continue;
    }

    // Record successful article creation immediately so it is never re-created
    existingArticleIds.add(item.articleId);
    existingBloggerIds.add(item.originalBloggerId);
    existingSlugs.add(finalSlug);
    existingSlugByArticleId.set(item.articleId, finalSlug);

    // Write 2: standalone urlRedirects/{redirectId} (article already exists in Firestore so existsAfter passes)
    if (redirectPayload && redirectPath) {
      try {
        await setDoc(doc(db, 'urlRedirects', item.redirectId), redirectPayload);
        existingRedirectIds.add(item.redirectId);
      } catch (redirErr) {
        const diag = formatWriteErrorDiagnostic({
          path: redirectPath,
          err: redirErr,
          email: currentUser.email,
          emailVerified: currentUser.emailVerified,
        });

        if (diag.code === 'resource-exhausted') {
          state.importedCount++;
          state.importedIds.push(item.articleId);
          state.processedCount++;
          state.status = 'quota_paused';
          state.lastError =
            'Firestore quota limit reached after article write. Progress saved — resuming will repair the pending redirect without duplicating the article.';
          state.updatedAt = new Date().toISOString();
          saveMigrationProgress(state);
          onProgress({ ...state });
          return state;
        }

        // Article succeeded, only redirect failed — report exact redirect path!
        state.importedCount++;
        state.importedIds.push(item.articleId);
        state.failedCount++;
        state.failedRecords.push({
          articleId: item.articleId,
          title: item.title,
          failedPath: redirectPath,
          errorCode: diag.code,
          error: `Article saved at ${articlePath}, but redirect write failed: ${diag.message}`,
        });
        state.lastError = diag.message;
        state.processedCount++;
        pushLog({
          timestamp: new Date().toISOString(),
          articleId: item.articleId,
          redirectId: item.redirectId,
          title: item.title,
          articlePath,
          redirectPath,
          outcome: 'failed',
          failedPath: redirectPath,
          errorCode: diag.code,
          errorMessage: diag.message,
          durationMs: Math.round(performance.now() - startedMs),
        });
        state.updatedAt = new Date().toISOString();
        saveMigrationProgress(state);
        onProgress({ ...state });
        continue;
      }
    }

    state.importedCount++;
    state.importedIds.push(item.articleId);
    state.processedCount++;
    pushLog({
      timestamp: new Date().toISOString(),
      articleId: item.articleId,
      redirectId: redirectPayload ? item.redirectId : undefined,
      title: item.title,
      articlePath,
      redirectPath: redirectPayload ? redirectPath : undefined,
      outcome: 'imported',
      durationMs: Math.round(performance.now() - startedMs),
    });

    state.updatedAt = new Date().toISOString();
    saveMigrationProgress(state);
    onProgress({ ...state });
  }

  // Post-hook: only populate breakingNews & audit log on full migration runs (not 1/5 staged tests)
  if (!maxArticlesToImport) {
    try {
      const existingBrk = await getDocs(query(collection(db, 'breakingNews'), limit(5)));
      if (existingBrk.empty && state.importedCount > 0) {
        for (let i = 0; i < Math.min(8, plan.eligibleArticles.length); i++) {
          const art = plan.eligibleArticles[i];
          const brkId = `brk_blogger_${art.numericPostId}`.slice(0, SCHEMA_LIMITS.ID_MAX);
          await setDoc(doc(db, 'breakingNews', brkId), {
            id: brkId,
            headline: clampString(art.title, 240),
            articleId: art.articleId,
            articleSlug: art.slug,
            order: i + 1,
            isActive: true,
            createdBy: adminUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      const logId = `log_migration_${Date.now().toString(36)}`;
      await setDoc(doc(db, 'activityLogs', logId), {
        id: logId,
        actorId: adminUid,
        actorName: clampString(adminName || 'Super Admin', 120),
        actorRole: 'super_admin',
        action: 'blogger_migration',
        targetCollection: 'articles',
        targetId: 'blogger_feed_import',
        summary: clampString(
          `Blogger migration run (${runMode}): ${state.importedCount} imported, ${state.skippedDuplicateCount} skipped, ${state.failedCount} failed.`,
          300
        ),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal post-hook
    }
  }

  state.status = 'completed';
  state.updatedAt = new Date().toISOString();
  saveMigrationProgress(state);
  onProgress({ ...state });
  return state;
}

/**
 * Post-import verification directly against Firestore + live image reachability test
 */
export async function verifyFirestoreMigration(): Promise<MigrationVerificationReport> {
  const [artSnap, redirSnap, catSnap, repSnap] = await Promise.all([
    getDocs(query(collection(db, 'articles'), limit(1500))),
    getDocs(query(collection(db, 'urlRedirects'), limit(1500))),
    getDocs(query(collection(db, 'categories'), limit(100))),
    getDocs(query(collection(db, 'reporters'), limit(100))),
  ]);

  const publishedArts = artSnap.docs
    .map((d) => d.data() as Article)
    .filter((a) => a.status === 'published');

  const sampleUrls = publishedArts
    .filter((a) => Boolean(a.featuredImage))
    .slice(0, 6)
    .map((a) => a.featuredImage as string);

  const sampleImageChecks: { url: string; ok: boolean }[] = [];
  for (const url of sampleUrls) {
    try {
      const ok = await new Promise<boolean>((resolve) => {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
        setTimeout(() => resolve(false), 6000);
      });
      sampleImageChecks.push({ url, ok });
    } catch {
      sampleImageChecks.push({ url, ok: false });
    }
  }

  return {
    verifiedAt: new Date().toISOString(),
    firestorePublishedArticles: publishedArts.length,
    firestoreRedirectsCount: redirSnap.size,
    firestoreCategoriesCount: catSnap.size,
    firestoreReportersCount: repSnap.size,
    sampleImageChecks,
  };
}
