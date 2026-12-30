import { doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const GENERATED_NEWS_IMAGES = {
  parliament: '/src/assets/images/news_parliament_delhi_1795068900429.jpg',
  bundelkhand: '/src/assets/images/news_bundelkhand_expressway_1795068899571.jpg',
  lucknow: '/src/assets/images/news_lucknow_vidhansabha_1795068899298.jpg',
  techEdu: '/src/assets/images/news_india_tech_education_1795068898428.jpg',
  cricket: '/src/assets/images/news_cricket_stadium_1795068899975.jpg',
} as const;

export const DEFAULT_CATEGORIES = [
  { id: 'cat_up', nameHi: 'उत्तर प्रदेश', nameEn: 'Uttar Pradesh', slug: 'uttar-pradesh', description: 'उत्तर प्रदेश के सभी प्रमुख जिलों, शासन और विकास से जुड़ी ताज़ा खबरें।', imageUrl: GENERATED_NEWS_IMAGES.lucknow, order: 1, showInNav: true, isActive: true },
  { id: 'cat_bundelkhand', nameHi: 'बुंदेलखंड', nameEn: 'Bundelkhand', slug: 'bundelkhand', description: 'झाँसी, बांदा, चित्रकूट, महोबा, हमीरपुर, जालौन और ललितपुर की विशेष जमीनी रिपोर्टिंग।', imageUrl: GENERATED_NEWS_IMAGES.bundelkhand, order: 2, showInNav: true, isActive: true },
  { id: 'cat_desh', nameHi: 'देश', nameEn: 'National', slug: 'desh', description: 'संसद, केंद्र सरकार, नीतियां और राष्ट्रीय स्तर की प्रमुख खबरें।', imageUrl: GENERATED_NEWS_IMAGES.parliament, order: 3, showInNav: true, isActive: true },
  { id: 'cat_rajneeti', nameHi: 'राजनीति', nameEn: 'Politics', slug: 'rajneeti', description: 'देश और प्रदेश की सियासत, चुनाव और राजनीतिक विश्लेषण।', imageUrl: GENERATED_NEWS_IMAGES.parliament, order: 4, showInNav: true, isActive: true },
  { id: 'cat_duniya', nameHi: 'दुनिया', nameEn: 'World', slug: 'duniya', description: 'अंतर्राष्ट्रीय घटनाक्रम, कूटनीति और वैश्विक समाचार।', imageUrl: GENERATED_NEWS_IMAGES.parliament, order: 5, showInNav: true, isActive: true },
  { id: 'cat_shiksha', nameHi: 'शिक्षा', nameEn: 'Education', slug: 'shiksha', description: 'बोर्ड परीक्षा, विश्वविद्यालय, प्रतियोगी परीक्षाएं और छात्र हित की खबरें।', imageUrl: GENERATED_NEWS_IMAGES.techEdu, order: 6, showInNav: true, isActive: true },
  { id: 'cat_rojgar', nameHi: 'रोजगार', nameEn: 'Jobs & Careers', slug: 'rojgar', description: 'सरकारी भर्ती, करियर अवसर और कौशल विकास अपडेट्स।', imageUrl: GENERATED_NEWS_IMAGES.techEdu, order: 7, showInNav: true, isActive: true },
  { id: 'cat_vyapar', nameHi: 'व्यापार', nameEn: 'Business', slug: 'vyapar', description: 'अर्थव्यवस्था, बाजार, कृषि व्यापार और स्टार्टअप्स की खबरें।', imageUrl: GENERATED_NEWS_IMAGES.bundelkhand, order: 8, showInNav: false, isActive: true },
  { id: 'cat_manoranjan', nameHi: 'मनोरंजन', nameEn: 'Entertainment', slug: 'manoranjan', description: 'सिनेमा, ओटीटी, कला और भारतीय मनोरंजन जगत।', imageUrl: GENERATED_NEWS_IMAGES.cricket, order: 9, showInNav: true, isActive: true },
  { id: 'cat_khel', nameHi: 'खेल', nameEn: 'Sports', slug: 'khel', description: 'क्रिकेट, ओलंपिक और भारतीय खेल जगत के लाइव व ताज़ा समाचार।', imageUrl: GENERATED_NEWS_IMAGES.cricket, order: 10, showInNav: true, isActive: true },
  { id: 'cat_tech', nameHi: 'टेक्नोलॉजी', nameEn: 'Technology', slug: 'technology', description: 'डिजिटल इंडिया, गैजेट्स, साइबर सुरक्षा और आधुनिक तकनीक।', imageUrl: GENERATED_NEWS_IMAGES.techEdu, order: 11, showInNav: false, isActive: true },
  { id: 'cat_dharm', nameHi: 'धर्म और संस्कृति', nameEn: 'Culture & Heritage', slug: 'dharm-sanskriti', description: 'भारतीय संस्कृति, परंपराएं, तीर्थ और लोक विरासत।', imageUrl: GENERATED_NEWS_IMAGES.lucknow, order: 12, showInNav: false, isActive: true },
  { id: 'cat_swasthya', nameHi: 'स्वास्थ्य', nameEn: 'Health', slug: 'swasthya', description: 'स्वास्थ्य सेवाएं, चिकित्सकीय सलाह और जनस्वास्थ्य समाचार।', imageUrl: GENERATED_NEWS_IMAGES.techEdu, order: 13, showInNav: false, isActive: true },
  { id: 'cat_apradh', nameHi: 'अपराध', nameEn: 'Crime & Law', slug: 'apradh', description: 'कानून-व्यवस्था, पुलिस कार्रवाई और न्यायिक समाचार।', imageUrl: GENERATED_NEWS_IMAGES.lucknow, order: 14, showInNav: false, isActive: true },
  { id: 'cat_vishesh', nameHi: 'विशेष रिपोर्ट', nameEn: 'Special Reports', slug: 'vishesh-report', description: 'भारत स्टेट की खोजी पत्रकारिता और ग्राउंड ज़ीरो विशेष रिपोर्ट्स।', imageUrl: GENERATED_NEWS_IMAGES.bundelkhand, order: 15, showInNav: false, isActive: true },
  { id: 'cat_video', nameHi: 'वीडियो', nameEn: 'Videos', slug: 'video', description: 'भारत स्टेट ब्रॉडकास्टिंग के वीडियो बुलेटिन और ग्राउंड रिपोर्ट्स।', imageUrl: GENERATED_NEWS_IMAGES.parliament, order: 16, showInNav: true, isActive: true },
  { id: 'cat_taza_khabrein', nameHi: 'ताज़ा खबरें', nameEn: 'Latest News', slug: 'taza-khabrein', description: 'उत्तर प्रदेश, देश और विभिन्न क्षेत्रों की ताज़ा एवं प्रमुख खबरें।', imageUrl: GENERATED_NEWS_IMAGES.lucknow, order: 17, showInNav: false, isActive: true },
];

export const DEFAULT_SUBCATEGORIES = [
  { id: 'sub_up_lucknow', categoryId: 'cat_up', nameHi: 'लखनऊ ब्यूरो', nameEn: 'Lucknow Bureau', slug: 'lucknow-bureau', order: 1, isActive: true },
  { id: 'sub_up_purvanchal', categoryId: 'cat_up', nameHi: 'पूर्वांचल', nameEn: 'Purvanchal', slug: 'purvanchal', order: 2, isActive: true },
  { id: 'sub_up_paschim', categoryId: 'cat_up', nameHi: 'पश्चिमी यूपी', nameEn: 'West UP', slug: 'west-up', order: 3, isActive: true },
  { id: 'sub_bkd_jhansi', categoryId: 'cat_bundelkhand', nameHi: 'झाँसी मंडल', nameEn: 'Jhansi Division', slug: 'jhansi-division', order: 1, isActive: true },
  { id: 'sub_bkd_chitrakoot', categoryId: 'cat_bundelkhand', nameHi: 'चित्रकूट धाम मंडल', nameEn: 'Chitrakoot Dham', slug: 'chitrakoot-dham', order: 2, isActive: true },
  { id: 'sub_desh_parliament', categoryId: 'cat_desh', nameHi: 'संसद एवं सरकार', nameEn: 'Parliament & Govt', slug: 'parliament-govt', order: 1, isActive: true },
  { id: 'sub_khel_cricket', categoryId: 'cat_khel', nameHi: 'क्रिकेट', nameEn: 'Cricket', slug: 'cricket', order: 1, isActive: true },
];

export const DEFAULT_REPORTERS = [
  {
    id: 'rep_rajesh_sharma',
    name: 'राजेश शर्मा',
    nameEn: 'Rajesh Sharma',
    slug: 'rajesh-sharma',
    photoURL: '',
    designation: 'मुख्य संपादक एवं ब्यूरो प्रमुख',
    district: 'लखनऊ',
    bio: 'उत्तर प्रदेश और बुंदेलखंड की राजनीति, नीति निर्माण और प्रशासनिक मामलों पर 15 वर्षों से अधिक का पत्रकारिता अनुभव।',
    facebookUrl: 'https://www.facebook.com/bharat.state.2025',
    twitterUrl: '',
    isActive: true,
  },
  {
    id: 'rep_anita_verma',
    name: 'अनीता वर्मा',
    nameEn: 'Anita Verma',
    slug: 'anita-verma',
    photoURL: '',
    designation: 'वरिष्ठ विशेष संवाददाता — बुंदेलखंड',
    district: 'झाँसी',
    bio: 'बुंदेलखंड के बुनियादी ढांचे, जल संरक्षण, कृषि विकास और ग्रामीण सरोकारों पर जमीनी रिपोर्टिंग।',
    facebookUrl: 'https://www.facebook.com/bharat.state.2025',
    twitterUrl: '',
    isActive: true,
  },
  {
    id: 'rep_vikram_singh',
    name: 'विक्रम सिंह परिहार',
    nameEn: 'Vikram Singh Parihar',
    slug: 'vikram-singh-parihar',
    photoURL: '',
    designation: 'राष्ट्रीय एवं संसदीय संवाददाता',
    district: 'नई दिल्ली',
    bio: 'संसदीय कार्यवाही, राष्ट्रीय आर्थिक नीतियों, शिक्षा और डिजिटल बुनियादी ढांचे का गहन कवरेज।',
    facebookUrl: 'https://www.facebook.com/bharat.state.2025',
    twitterUrl: '',
    isActive: true,
  },
  {
    id: 'rep_priya_tiwari',
    name: 'प्रिया तिवारी',
    nameEn: 'Priya Tiwari',
    slug: 'priya-tiwari',
    photoURL: '',
    designation: 'खेल, शिक्षा एवं तकनीक संवाददाता',
    district: 'प्रयागराज',
    bio: 'प्रतियोगी परीक्षाओं, युवा नवाचार, डिजिटल टेक्नोलॉजी और भारतीय खेल जगत पर सटीक रिपोर्टिंग।',
    facebookUrl: 'https://www.facebook.com/bharat.state.2025',
    twitterUrl: '',
    isActive: true,
  },
];

export const DEFAULT_HOMEPAGE_SECTIONS = [
  { id: 'sec_hero', key: 'hero', titleHi: 'प्रमुख समाचार', titleEn: 'Top Stories', layoutType: 'hero' as const, order: 1, itemLimit: 4, isVisible: true },
  { id: 'sec_latest', key: 'latest', titleHi: 'ताज़ा खबरें', titleEn: 'Latest News', layoutType: 'latest' as const, order: 2, itemLimit: 6, isVisible: true },
  { id: 'sec_regional', key: 'regional', titleHi: 'उत्तर प्रदेश व बुंदेलखंड', titleEn: 'UP & Bundelkhand', categoryId: 'cat_bundelkhand', layoutType: 'regional' as const, order: 3, itemLimit: 6, isVisible: true },
  { id: 'sec_national', key: 'national', titleHi: 'देश और राजनीति', titleEn: 'National & Politics', categoryId: 'cat_desh', layoutType: 'national' as const, order: 4, itemLimit: 4, isVisible: true },
  { id: 'sec_special', key: 'special', titleHi: 'विशेष रिपोर्ट एवं एक्सक्लूसिव', titleEn: 'Special Reports', categoryId: 'cat_vishesh', layoutType: 'special' as const, order: 5, itemLimit: 4, isVisible: true },
  { id: 'sec_video', key: 'video', titleHi: 'वीडियो न्यूज़ एवं फोटो गैलरी', titleEn: 'Video & Photo Desk', categoryId: 'cat_video', layoutType: 'video' as const, order: 6, itemLimit: 4, isVisible: true },
];

export const DEFAULT_STATIC_PAGES = [
  {
    slug: 'about-us',
    titleHi: 'हमारे बारे में (About Bharat State)',
    titleEn: 'About Us',
    content: `<p><strong>भारत स्टेट (BHARAT STATE)</strong> एक स्वतंत्र, निष्पक्ष और विश्वसनीय हिंदी डिजिटल समाचार मंच है, जिसका उद्देश्य उत्तर प्रदेश, बुंदेलखंड, देश और दुनिया की प्रामाणिक पत्रकारिता को हर पाठक तक पहुँचाना है।</p>
<h2>हमारा संकल्प</h2>
<p>हम तथ्यात्मक सत्यापन, जमीनी रिपोर्टिंग और स्पष्ट भाषा के साथ जनसरोकार के मुद्दों — शासन, विकास, शिक्षा, कृषि, रोजगार, अर्थव्यवस्था और संस्कृति — को प्राथमिकता देते हैं।</p>
<h2>आधिकारिक माध्यम</h2>
<p>आधिकारिक वेबसाइट: <strong>https://www.bharatstate.com</strong><br/>आधिकारिक फेसबुक पेज: <strong>https://www.facebook.com/bharat.state.2025</strong></p>
<p><em>नोट: संपादकीय कार्यालय, स्वामित्व एवं पंजीकरण से संबंधित विवरण एडमिन डैशबोर्ड के Website Settings व Pages सेक्शन से अपडेट किए जा सकते हैं।</em></p>`,
  },
  {
    slug: 'contact-us',
    titleHi: 'संपर्क करें (Contact Us)',
    titleEn: 'Contact Us',
    content: `<p>भारत स्टेट संपादकीय डेस्क, समाचार सुझाव, प्रेस विज्ञप्ति या विज्ञापन पूछताछ के लिए हमसे संपर्क करें।</p>
<h2>संपादकीय एवं सामान्य संपर्क</h2>
<p>आधिकारिक वेबसाइट: www.bharatstate.com<br/>आधिकारिक फेसबुक पेज: facebook.com/bharat.state.2025</p>
<p>कार्यालय का पता, आधिकारिक ईमेल और दूरभाष विवरण एडमिन डैशबोर्ड (Website Settings) से कॉन्फ़िगर किए जा सकते हैं।</p>`,
  },
  {
    slug: 'editorial-policy',
    titleHi: 'संपादकीय नीति (Editorial Policy)',
    titleEn: 'Editorial Policy',
    content: `<p>भारत स्टेट निष्पक्षता, सटीकता, जवाबदेही और जनहित के पत्रकारिता मूल्यों का पालन करता है।</p>
<ul>
<li>हर समाचार के प्रकाशन से पूर्व प्राथमिक स्रोतों और तथ्यों की पुष्टि अनिवार्य है।</li>
<li>संपादकीय सामग्री और प्रायोजित/विज्ञापन सामग्री के बीच स्पष्ट अंतर रखा जाता है।</li>
<li>किसी भी व्यक्ति, समुदाय या संस्था के विरुद्ध अपुष्ट आरोपों का प्रकाशन नहीं किया जाता।</li>
</ul>`,
  },
  {
    slug: 'privacy-policy',
    titleHi: 'गोपनीयता नीति (Privacy Policy)',
    titleEn: 'Privacy Policy',
    content: `<p>भारत स्टेट अपने पाठकों और उपयोगकर्ताओं की निजता का सम्मान करता है। हम केवल आवश्यक तकनीकी डेटा (जैसे सुरक्षा और सेवा सुधार हेतु) का उपयोग करते हैं और किसी भी व्यक्तिगत डेटा को अनधिकृत रूप से साझा नहीं करते।</p>
<p>आप एडमिन डैशबोर्ड के माध्यम से अपनी कानूनी गोपनीयता नीति को अद्यतन कर सकते हैं।</p>`,
  },
  {
    slug: 'terms-and-conditions',
    titleHi: 'नियम एवं शर्तें (Terms & Conditions)',
    titleEn: 'Terms and Conditions',
    content: `<p>www.bharatstate.com का उपयोग करके आप हमारी सामग्री के कॉपीराइट, उचित उपयोग और सामुदायिक मानकों का पालन करने के लिए सहमत होते हैं। भारत स्टेट पर प्रकाशित मूल रिपोर्ट्स और फ़ोटोग्राफ़्स का बिना लिखित अनुमति पुनरुत्पादन निषिद्ध है।</p>`,
  },
  {
    slug: 'disclaimer',
    titleHi: 'अस्वीकरण (Disclaimer)',
    titleEn: 'Disclaimer',
    content: `<p>भारत स्टेट पर प्रकाशित लेख, विश्लेषण और विचार संबंधित लेखकों एवं स्रोतों पर आधारित हैं। यद्यपि हम पूर्ण सटीकता के लिए प्रतिबद्ध हैं, किसी भी तकनीकी या मानवीय त्रुटि की सूचना मिलने पर हमारी सुधार नीति के अनुसार त्वरित संशोधन किया जाता है।</p>`,
  },
  {
    slug: 'corrections-policy',
    titleHi: 'सुधार नीति (Corrections Policy)',
    titleEn: 'Corrections Policy',
    content: `<p>यदि किसी समाचार में तथ्यात्मक त्रुटि पाई जाती है, तो भारत स्टेट संपादकीय डेस्क पारदर्शी रूप से उस समाचार को संशोधित करता है और 'अपडेटेड समय' स्पष्ट रूप से दर्शाता है।</p>`,
  },
  {
    slug: 'ownership-and-management',
    titleHi: 'स्वामित्व एवं प्रबंधन (Ownership & Management)',
    titleEn: 'Ownership and Management',
    content: `<p>भारत स्टेट डिजिटल मीडिया नेटवर्क के प्रकाशक, स्वामित्व और संपादकीय नेतृत्व का विवरण प्रशासनिक डैशबोर्ड (Website Settings → Ownership Details) से सीधे प्रबंधित व अद्यतन किया जा सकता है।</p>`,
  },
  {
    slug: 'advertise-with-us',
    titleHi: 'विज्ञापन दें (Advertise With Us)',
    titleEn: 'Advertise With Us',
    content: `<p>उत्तर प्रदेश, बुंदेलखंड और राष्ट्रीय स्तर पर विश्वसनीय हिंदी पाठक वर्ग तक अपने ब्रांड को पहुँचाने के लिए भारत स्टेट के साथ विज्ञापन करें।</p>
<p>हमारे पास होमपेज टॉप बैनर, मिड-सेक्शन, साइडबार और आर्टिकल प्लेसमेंट के लिए स्वच्छ, पाठक-अनुकूल डिजिटल स्लॉट उपलब्ध हैं।</p>`,
  },
  {
    slug: 'grievance-redressal',
    titleHi: 'शिकायत निवारण (Grievance Officer)',
    titleEn: 'Grievance & Contact Info',
    content: `<p>डिजिटल मीडिया आचार संहिता के अनुरूप किसी भी सामग्री से संबंधित शिकायत या सुझाव के लिए शिकायत निवारण अधिकारी का विवरण एडमिन पैनल (Website Settings) में कॉन्फ़िगर किया जा सकता है।</p>`,
  },
];

export const DEFAULT_SITE_SETTINGS = {
  siteName: 'BHARAT STATE',
  taglineHi: 'सत्य, तथ्य और जनसरोकार की विश्वसनीय आवाज़',
  taglineEn: 'Trusted Voice of India, Uttar Pradesh & Bundelkhand',
  websiteUrl: 'https://www.bharatstate.com',
  facebookUrl: 'https://www.facebook.com/bharat.state.2025',
  twitterUrl: '',
  youtubeUrl: '',
  instagramUrl: '',
  whatsappChannelUrl: '',
  epaperUrl: '',
  epaperNotice: 'भारत स्टेट डिजिटल ई-पेपर संस्करण शीघ्र ही दैनिक पीडीएफ रीडर के साथ उपलब्ध होगा।',
  contactEmail: '',
  editorialDeskInfo: 'संपादकीय डेस्क — भारत स्टेट डिजिटल न्यूज़रूम (एडमिन पैनल से विवरण अपडेट करें)',
  grievanceOfficerInfo: 'शिकायत निवारण अधिकारी का नाम व संपर्क एडमिन सेटिंग्स से अपडेट करें।',
  ownershipDetails: 'स्वामित्व, प्रकाशक और पंजीकरण विवरण एडमिन सेटिंग्स से कॉन्फ़िगर किए जा सकते हैं।',
  defaultSeoTitle: 'BHARAT STATE | भारत स्टेट — उत्तर प्रदेश, बुंदेलखंड और देश की ताज़ा खबरें',
  defaultSeoDescription:
    'भारत स्टेट (www.bharatstate.com) पर पढ़ें उत्तर प्रदेश, बुंदेलखंड, देश, राजनीति, शिक्षा, व्यापार, खेल और दुनिया की सबसे विश्वसनीय हिंदी खबरें।',
  adSensePublisherId: '',
  maintenanceMode: false,
};

/**
 * Seeds the freshly provisioned Bharat State Firestore database with real editorial structure
 * strictly respecting security rules (creates categories & reporters before articles).
 */
export async function initializeBharatStateNewsroom(adminUid: string, adminName: string): Promise<void> {
  try {
    // Step 1: Write categories, subcategories, reporters, homepageSections, pages, settings
    const setupBatch = writeBatch(db);

    for (const cat of DEFAULT_CATEGORIES) {
      setupBatch.set(doc(db, 'categories', cat.id), {
        ...cat,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const rep of DEFAULT_REPORTERS) {
      setupBatch.set(doc(db, 'reporters', rep.id), {
        ...rep,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const sec of DEFAULT_HOMEPAGE_SECTIONS) {
      setupBatch.set(doc(db, 'homepageSections', sec.id), {
        ...sec,
        updatedAt: serverTimestamp(),
      });
    }

    for (const pg of DEFAULT_STATIC_PAGES) {
      setupBatch.set(doc(db, 'pages', pg.slug), {
        slug: pg.slug,
        titleHi: pg.titleHi,
        titleEn: pg.titleEn,
        content: pg.content,
        seoTitle: `${pg.titleHi} — BHARAT STATE`,
        seoDescription: `भारत स्टेट का आधिकारिक ${pg.titleEn} पृष्ठ।`,
        isPublished: true,
        updatedBy: adminUid,
        updatedAt: serverTimestamp(),
      });
    }

    setupBatch.set(doc(db, 'settings', 'public'), {
      ...DEFAULT_SITE_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    await setupBatch.commit();

    // Step 2: Write subcategories (parent categories now exist in Firestore!)
    const subBatch = writeBatch(db);
    for (const sub of DEFAULT_SUBCATEGORIES) {
      subBatch.set(doc(db, 'subcategories', sub.id), {
        ...sub,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Seed Media Library with our generated documentary press photographs
    const mediaItems = [
      {
        id: 'med_parliament',
        title: 'संसद भवन नई दिल्ली — प्रातःकालीन दृश्य',
        url: GENERATED_NEWS_IMAGES.parliament,
        type: 'image' as const,
        caption: 'नई दिल्ली स्थित संसद भवन और कर्तव्य पथ का दृश्य।',
        altText: 'Indian Parliament New Delhi editorial photo',
        category: 'देश',
      },
      {
        id: 'med_bundelkhand',
        title: 'बुंदेलखंड एक्सप्रेसवे एवं सौर ऊर्जा कॉरिडोर',
        url: GENERATED_NEWS_IMAGES.bundelkhand,
        type: 'image' as const,
        caption: 'बुंदेलखंड एक्सप्रेसवे से जुड़ते औद्योगिक और सौर ऊर्जा क्षेत्र।',
        altText: 'Bundelkhand Expressway sunrise photo',
        category: 'बुंदेलखंड',
      },
      {
        id: 'med_lucknow',
        title: 'उत्तर प्रदेश विधान भवन, लखनऊ',
        url: GENERATED_NEWS_IMAGES.lucknow,
        type: 'image' as const,
        caption: 'लखनऊ स्थित उत्तर प्रदेश विधान भवन का बाहरी दृश्य।',
        altText: 'Uttar Pradesh Vidhan Bhavan Lucknow',
        category: 'उत्तर प्रदेश',
      },
      {
        id: 'med_techedu',
        title: 'डिजिटल नवाचार एवं विश्वविद्यालय प्रयोगशाला',
        url: GENERATED_NEWS_IMAGES.techEdu,
        type: 'image' as const,
        caption: 'आधुनिक इंजीनियरिंग और डिजिटल नवाचार लैब में शोध करते भारतीय विद्यार्थी।',
        altText: 'Indian university students technology innovation lab',
        category: 'शिक्षा',
      },
      {
        id: 'med_cricket',
        title: 'अंतर्राष्ट्रीय क्रिकेट स्टेडियम, भारत',
        url: GENERATED_NEWS_IMAGES.cricket,
        type: 'image' as const,
        caption: 'संध्याकालीन अंतर्राष्ट्रीय मुकाबले के दौरान दर्शकों से भरा क्रिकेट स्टेडियम।',
        altText: 'Floodlit Indian cricket stadium during international match',
        category: 'खेल',
      },
    ];

    for (const med of mediaItems) {
      subBatch.set(doc(db, 'media', med.id), {
        ...med,
        uploadedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await subBatch.commit();

    // Step 3: Write initial editorial articles & breaking news (categories + reporters now exist!)
    const articlesBatch = writeBatch(db);
    const seedArticles = [
      {
        id: 'art_bundelkhand_corridor',
        title: 'बुंदेलखंड औद्योगिक विकास कॉरिडोर और सौर ऊर्जा परियोजनाओं से बदलेगी सात जिलों की आर्थिक तस्वीर',
        slug: 'bundelkhand-industrial-corridor-solar-energy-development',
        excerpt: 'झाँसी, बांदा, चित्रकूट और महोबा में नए औद्योगिक क्लस्टर व डिफेंस कॉरिडोर इकाइयों के विस्तार से स्थानीय युवाओं को रोजगार के बड़े अवसर मिलने की उम्मीद।',
        content: `<p><strong>झाँसी / बांदा:</strong> बुंदेलखंड क्षेत्र में बुनियादी ढांचे के विस्तार के साथ अब औद्योगिक निवेश और हरित ऊर्जा परियोजनाओं ने नई गति पकड़ ली है। बुंदेलखंड एक्सप्रेसवे के दोनों ओर विकसित किए जा रहे औद्योगिक नोड्स से स्थानीय व्यापार और कृषि आधारित उद्योगों को सीधा बाजार मिल रहा है।</p>
<h2>झाँसी और चित्रकूट नोड पर विशेष फोकस</h2>
<p>क्षेत्रीय प्रशासनिक अधिकारियों के अनुसार, झाँसी के पास प्रस्तावित नए औद्योगिक टाउनशिप और डिफेंस कॉरिडोर की इकाइयों के लिए भूमि आवंटन एवं सड़क संपर्क का कार्य तेज़ी से आगे बढ़ रहा है। इसके साथ ही जालौन, हमीरपुर और महोबा में सौर ऊर्जा पार्कों से स्वच्छ बिजली उत्पादन में बड़ा योगदान जुड़ रहा है।</p>
<blockquote>"सड़क कनेक्टिविटी और बिजली आपूर्ति में सुधार के बाद अब बुंदेलखंड के युवाओं को तकनीकी और औद्योगिक रोजगार अपने ही मंडल में उपलब्ध कराने पर जोर है।"</blockquote>
<h2>स्थानीय किसानों और उद्यमियों को लाभ</h2>
<p>कृषि मंडियों को सीधे एक्सप्रेसवे से जोड़े जाने के कारण दलहन, तिलहन और स्थानीय उत्पादों की ढुलाई लागत में कमी आई है। व्यापारिक संगठनों ने लॉजिस्टिक्स हब और कोल्ड स्टोरेज चेन के विस्तार का स्वागत किया है।</p>`,
        categoryIds: ['cat_bundelkhand', 'cat_up', 'cat_vishesh'],
        primaryCategoryId: 'cat_bundelkhand',
        subcategoryId: 'sub_bkd_jhansi',
        district: 'झाँसी',
        featuredImage: GENERATED_NEWS_IMAGES.bundelkhand,
        featuredImageCaption: 'बुंदेलखंड एक्सप्रेसवे और समीपवर्ती सौर ऊर्जा संयंत्र का प्रातःकालीन दृश्य।',
        featuredImageAlt: 'बुंदेलखंड एक्सप्रेसवे और सौर ऊर्जा विकास परियोजना',
        gallery: [GENERATED_NEWS_IMAGES.bundelkhand, GENERATED_NEWS_IMAGES.lucknow],
        videoUrl: '',
        reporterId: 'rep_anita_verma',
        reporterName: 'अनीता वर्मा',
        reporterPhoto: '',
        tags: ['बुंदेलखंड', 'झाँसी', 'बांदा', 'विकास', 'सौर ऊर्जा'],
        seoTitle: 'बुंदेलखंड औद्योगिक कॉरिडोर व सौर ऊर्जा से बदलेगी आर्थिक तस्वीर — BHARAT STATE',
        seoDescription: 'झाँसी, बांदा, चित्रकूट और महोबा में औद्योगिक व सौर ऊर्जा परियोजनाओं पर भारत स्टेट की विशेष ग्राउंड रिपोर्ट।',
        focusKeywords: 'बुंदेलखंड समाचार, झाँसी विकास, बुंदेलखंड एक्सप्रेसवे',
        status: 'published' as const,
        isFeatured: true,
        featuredOrder: 1,
        isBreaking: true,
        isTrending: true,
        isExclusive: true,
        readingTimeMinutes: 4,
      },
      {
        id: 'art_parliament_session',
        title: 'संसद में राष्ट्रीय बुनियादी ढांचे, डिजिटल शिक्षा और ग्रामीण स्वास्थ्य बजट पर व्यापक चर्चा',
        slug: 'parliament-national-infrastructure-digital-education-debate',
        excerpt: 'नई दिल्ली में संसदीय सत्र के दौरान देश के प्रमुख राज्यों में रेल-सड़क कनेक्टिविटी, कृषि समर्थन और डिजिटल विश्वविद्यालय नेटवर्क के विस्तार पर महत्वपूर्ण प्रस्ताव रखे गए।',
        content: `<p><strong>नई दिल्ली:</strong> संसद में जारी सत्र के दौरान राष्ट्रीय विकास परियोजनाओं, डिजिटल शिक्षा और ग्रामीण स्वास्थ्य सेवाओं के सुदृढ़ीकरण को लेकर सत्ता पक्ष और विपक्ष के बीच गंभीर विमर्श हुआ।</p>
<h2>ग्रामीण भारत के लिए डिजिटल और स्वास्थ्य रोडमैप</h2>
<p>संबंधित मंत्रालयों ने सदन को अवगत कराया कि देश के दूरदराज़ जिलों में हाई-स्पीड ऑप्टिकल फाइबर नेटवर्क और टेली-मेडिसिन केंद्रों की संख्या में उल्लेखनीय वृद्धि हुई है। राज्यों के साथ समन्वय बनाकर सामुदायिक स्वास्थ्य केंद्रों को आधुनिक जांच उपकरणों से लैस किया जा रहा है।</p>
<h2>अर्थव्यवस्था और एमएसएमई क्षेत्र को प्रोत्साहन</h2>
<p>लघु एवं मध्यम उद्यमों (MSME) के लिए आसान ऋण सुविधा और निर्यात प्रोत्साहन नीतियों पर भी संसदीय समितियों की सिफारिशों को रेखांकित किया गया।</p>`,
        categoryIds: ['cat_desh', 'cat_rajneeti'],
        primaryCategoryId: 'cat_desh',
        subcategoryId: 'sub_desh_parliament',
        district: '',
        featuredImage: GENERATED_NEWS_IMAGES.parliament,
        featuredImageCaption: 'नई दिल्ली स्थित संसद भवन मार्ग का प्रातःकालीन दृश्य।',
        featuredImageAlt: 'भारतीय संसद भवन नई दिल्ली',
        gallery: [GENERATED_NEWS_IMAGES.parliament],
        videoUrl: '',
        reporterId: 'rep_vikram_singh',
        reporterName: 'विक्रम सिंह परिहार',
        reporterPhoto: '',
        tags: ['संसद', 'देश', 'राजनीति', 'नई दिल्ली', 'बजट'],
        seoTitle: 'संसद में राष्ट्रीय बुनियादी ढांचे और डिजिटल शिक्षा पर चर्चा — BHARAT STATE',
        seoDescription: 'संसद सत्र में राष्ट्रीय विकास, स्वास्थ्य और शिक्षा प्रस्तावों की पूरी रिपोर्ट पढ़ें।',
        focusKeywords: 'संसद समाचार, राष्ट्रीय खबरें, भारत सरकार',
        status: 'published' as const,
        isFeatured: true,
        featuredOrder: 2,
        isBreaking: true,
        isTrending: true,
        isExclusive: false,
        readingTimeMinutes: 3,
      },
      {
        id: 'art_up_cabinet_decisions',
        title: 'लखनऊ में उत्तर प्रदेश कैबिनेट के बड़े फैसले: मंडलीय विश्वविद्यालयों, सिंचाई और जिला सड़कों को मिली मंजूरी',
        slug: 'lucknow-uttar-pradesh-cabinet-universities-irrigation-approval',
        excerpt: 'उत्तर प्रदेश सरकार ने उच्च शिक्षा के विस्तार, बुंदेलखंड व पूर्वांचल की नहर परियोजनाओं और प्रमुख जिला मार्गों के चौड़ीकरण के प्रस्तावों पर मुहर लगाई।',
        content: `<p><strong>लखनऊ:</strong> उत्तर प्रदेश विधान भवन में आयोजित मंत्रिपरिषद की बैठक में राज्य के बुनियादी ढांचे, उच्च शिक्षा और कृषि सिंचाई व्यवस्था को मजबूती देने वाले कई महत्वपूर्ण प्रस्तावों को स्वीकृति प्रदान की गई।</p>
<h2>जिला स्तर पर बेहतर सड़क और सिंचाई नेटवर्क</h2>
<p>बैठक में प्रदेश के विभिन्न मंडलों में जिला मुख्यालयों को तहसीलों से जोड़ने वाली सड़कों के सुदृढ़ीकरण और ग्रामीण पेयजल एवं सिंचाई परियोजनाओं के लिए अतिरिक्त धनराशि मंजूर की गई।</p>
<ul>
<li>बुंदेलखंड व विंध्य क्षेत्र की जल परियोजनाओं की नियमित निगरानी।</li>
<li>प्रमुख राजकीय महाविद्यालयों में डिजिटल लाइब्रेरी और स्मार्ट क्लासरूम।</li>
<li>किसानों के लिए ऑनलाइन फसल खरीद पंजीकरण प्रणाली का सरलीकरण।</li>
</ul>`,
        categoryIds: ['cat_up', 'cat_rajneeti'],
        primaryCategoryId: 'cat_up',
        subcategoryId: 'sub_up_lucknow',
        district: 'लखनऊ',
        featuredImage: GENERATED_NEWS_IMAGES.lucknow,
        featuredImageCaption: 'लखनऊ स्थित उत्तर प्रदेश विधान भवन।',
        featuredImageAlt: 'उत्तर प्रदेश विधान भवन लखनऊ',
        gallery: [GENERATED_NEWS_IMAGES.lucknow],
        videoUrl: '',
        reporterId: 'rep_rajesh_sharma',
        reporterName: 'राजेश शर्मा',
        reporterPhoto: '',
        tags: ['उत्तर प्रदेश', 'लखनऊ', 'कैबिनेट', 'शिक्षा', 'किसान'],
        seoTitle: 'उत्तर प्रदेश कैबिनेट के बड़े फैसले: शिक्षा व सिंचाई प्रस्ताव मंजूर — BHARAT STATE',
        seoDescription: 'लखनऊ में यूपी कैबिनेट बैठक के प्रमुख निर्णयों की विस्तृत जानकारी।',
        focusKeywords: 'उत्तर प्रदेश समाचार, लखनऊ न्यूज, यूपी कैबिनेट',
        status: 'published' as const,
        isFeatured: true,
        featuredOrder: 3,
        isBreaking: false,
        isTrending: true,
        isExclusive: false,
        readingTimeMinutes: 3,
      },
      {
        id: 'art_india_tech_education',
        title: 'उत्तर प्रदेश के विश्वविद्यालयों में एआई, रोबोटिक्स और कौशल विकास लैब से बदल रहा उच्च शिक्षा का स्वरूप',
        slug: 'uttar-pradesh-universities-tech-innovation-skill-labs',
        excerpt: 'प्रयागराज, कानपुर और लखनऊ के तकनीकी संस्थानों में छात्रों को उद्योग-आधारित प्रशिक्षण और स्टार्टअप इनक्यूबेशन सुविधाएं मिल रही हैं।',
        content: `<p><strong>प्रयागराज / कानपुर:</strong> देश और प्रदेश के प्रमुख विश्वविद्यालयों एवं इंजीनियरिंग संस्थानों में अब पारंपरिक पाठ्यक्रम के साथ व्यावहारिक प्रौद्योगिकी और नवाचार प्रयोगशालाओं को जोड़ा जा रहा है।</p>
<h2>युवाओं के लिए रोजगार और स्टार्टअप के नए अवसर</h2>
<p>नए इनक्यूबेशन केंद्रों में छात्र हार्डवेयर प्रोटोटाइपिंग, सॉफ्टवेयर सिस्टम और कृषि-तकनीक (AgriTech) से जुड़े समाधान विकसित कर रहे हैं। शिक्षा विशेषज्ञों का मानना है कि इससे छोटे शहरों के विद्यार्थियों को भी राष्ट्रीय स्तर की प्रतिस्पर्धा के लिए तैयार होने में मदद मिल रही है।</p>`,
        categoryIds: ['cat_shiksha', 'cat_tech', 'cat_rojgar'],
        primaryCategoryId: 'cat_shiksha',
        subcategoryId: '',
        district: 'प्रयागराज',
        featuredImage: GENERATED_NEWS_IMAGES.techEdu,
        featuredImageCaption: 'डिजिटल नवाचार लैब में प्रोजेक्ट तैयार करते विश्वविद्यालय के छात्र।',
        featuredImageAlt: 'भारतीय विश्वविद्यालय डिजिटल इनोवेशन लैब',
        gallery: [GENERATED_NEWS_IMAGES.techEdu],
        videoUrl: '',
        reporterId: 'rep_priya_tiwari',
        reporterName: 'प्रिया तिवारी',
        reporterPhoto: '',
        tags: ['शिक्षा', 'टेक्नोलॉजी', 'रोजगार', 'प्रयागराज', 'स्टार्टअप'],
        seoTitle: 'विश्वविद्यालयों में आधुनिक तकनीक और कौशल लैब से बदलती उच्च शिक्षा — BHARAT STATE',
        seoDescription: 'प्रयागराज, कानपुर और लखनऊ में तकनीकी शिक्षा व कौशल विकास पर विशेष रिपोर्ट।',
        focusKeywords: 'शिक्षा समाचार, टेक्नोलॉजी न्यूज, रोजगार यूपी',
        status: 'published' as const,
        isFeatured: true,
        featuredOrder: 4,
        isBreaking: false,
        isTrending: false,
        isExclusive: false,
        readingTimeMinutes: 3,
      },
      {
        id: 'art_cricket_series',
        title: 'घरेलू सीरीज़ में भारतीय टीम का दमदार प्रदर्शन: युवा बल्लेबाजों और तेज़ गेंदबाजों ने जीता दर्शकों का दिल',
        slug: 'indian-cricket-team-strong-home-series-performance',
        excerpt: 'संध्याकालीन मुकाबले में खचाखच भरे स्टेडियम के बीच भारतीय खिलाड़ियों ने सधी हुई रणनीति और आक्रामक गेंदबाजी से विपक्षी टीम पर दबाव बनाया।',
        content: `<p><strong>खेल डेस्क:</strong> अंतर्राष्ट्रीय घरेलू श्रृंखला में भारतीय क्रिकेट टीम ने संतुलित बल्लेबाजी और अनुशासित गेंदबाजी का बेहतरीन उदाहरण पेश किया। दर्शकों से खचाखच भरे स्टेडियम में दूधिया रोशनी के बीच खेले गए मुकाबले में युवा खिलाड़ियों का आत्मविश्वास देखते ही बन रहा था।</p>
<h2>डेथ ओवर्स में गेंदबाजी बनी जीत की कुंजी</h2>
<p>कप्तान और टीम प्रबंधन की रणनीति के अनुरूप अंतिम ओवरों में सटीक यॉर्कर और चुस्त क्षेत्ररक्षण ने मुकाबले का रुख पूरी तरह भारत के पक्ष में मोड़ दिया। घरेलू क्रिकेट से उभरे नए सितारों ने चयनकर्ताओं का भरोसा और मजबूत किया है।</p>`,
        categoryIds: ['cat_khel', 'cat_desh'],
        primaryCategoryId: 'cat_khel',
        subcategoryId: 'sub_khel_cricket',
        district: '',
        featuredImage: GENERATED_NEWS_IMAGES.cricket,
        featuredImageCaption: 'दूधिया रोशनी में खेले गए अंतर्राष्ट्रीय क्रिकेट मुकाबले का दृश्य।',
        featuredImageAlt: 'भारतीय क्रिकेट स्टेडियम शाम का मुकाबला',
        gallery: [GENERATED_NEWS_IMAGES.cricket],
        videoUrl: '',
        reporterId: 'rep_priya_tiwari',
        reporterName: 'प्रिया तिवारी',
        reporterPhoto: '',
        tags: ['क्रिकेट', 'खेल', 'टीम इंडिया', 'स्टेडियम'],
        seoTitle: 'घरेलू सीरीज़ में भारतीय क्रिकेट टीम का दमदार प्रदर्शन — BHARAT STATE',
        seoDescription: 'अंतर्राष्ट्रीय क्रिकेट श्रृंखला में भारतीय टीम के शानदार प्रदर्शन की पूरी खेल रिपोर्ट।',
        focusKeywords: 'क्रिकेट समाचार, खेल न्यूज, टीम इंडिया',
        status: 'published' as const,
        isFeatured: false,
        featuredOrder: 0,
        isBreaking: false,
        isTrending: true,
        isExclusive: false,
        readingTimeMinutes: 2,
      },
      {
        id: 'art_chitrakoot_banda_report',
        title: 'चित्रकूट और बांदा में जल संरक्षण व पर्यटन विकास की ग्राउंड रिपोर्ट: बदल रही स्थानीय अर्थव्यवस्था',
        slug: 'chitrakoot-banda-water-conservation-tourism-ground-report',
        excerpt: 'बुंदेलखंड के ऐतिहासिक और आध्यात्मिक केंद्रों के पुनर्विकास तथा चेकडैम अभियानों से ग्रामीण जल स्तर और पर्यटन रोजगार में सुधार।',
        content: `<p><strong>चित्रकूट / बांदा:</strong> बुंदेलखंड के चित्रकूट और बांदा जिलों में जल संचयन संरचनाओं के जीर्णोद्धार तथा पर्यटन सुविधाओं के विकास का सकारात्मक असर अब जमीनी स्तर पर दिखाई दे रहा है।</p>
<h2>पर्यटन से स्थानीय कारीगरों और व्यापार को बल</h2>
<p>बेहतर सड़क और रेल संपर्क के बाद चित्रकूट धाम आने वाले श्रद्धालुओं और पर्यटकों की संख्या बढ़ी है, जिससे स्थानीय हस्तशिल्प, होटल व्यवसाय और परिवहन से जुड़े परिवारों की आय में सुधार हुआ है।</p>`,
        categoryIds: ['cat_bundelkhand', 'cat_vishesh', 'cat_dharm'],
        primaryCategoryId: 'cat_bundelkhand',
        subcategoryId: 'sub_bkd_chitrakoot',
        district: 'चित्रकूट',
        featuredImage: GENERATED_NEWS_IMAGES.bundelkhand,
        featuredImageCaption: 'बुंदेलखंड क्षेत्र के विकास और संपर्क मार्गों का दृश्य।',
        featuredImageAlt: 'चित्रकूट और बांदा बुंदेलखंड विकास रिपोर्ट',
        gallery: [GENERATED_NEWS_IMAGES.bundelkhand],
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        reporterId: 'rep_anita_verma',
        reporterName: 'अनीता वर्मा',
        reporterPhoto: '',
        tags: ['चित्रकूट', 'बांदा', 'बुंदेलखंड', 'विशेष रिपोर्ट', 'पर्यटन'],
        seoTitle: 'चित्रकूट और बांदा में जल संरक्षण व पर्यटन विकास की ग्राउंड रिपोर्ट — BHARAT STATE',
        seoDescription: 'बुंदेलखंड के चित्रकूट व बांदा जिलों से भारत स्टेट की विशेष ग्राउंड रिपोर्ट।',
        focusKeywords: 'चित्रकूट समाचार, बांदा न्यूज, बुंदेलखंड ग्राउंड रिपोर्ट',
        status: 'published' as const,
        isFeatured: false,
        featuredOrder: 0,
        isBreaking: false,
        isTrending: false,
        isExclusive: true,
        readingTimeMinutes: 3,
      },
      {
        id: 'art_business_markets_india',
        title: 'डिजिटल भुगतान, ग्रामीण व्यापार और स्थानीय उत्पादों के निर्यात से भारतीय अर्थव्यवस्था को नई मजबूती',
        slug: 'digital-payments-rural-trade-indian-economy-growth',
        excerpt: 'उत्तर प्रदेश के वन डिस्ट्रिक्ट वन प्रोडक्ट (ODOP) और देशभर के छोटे व्यापारियों को डिजिटल कॉमर्स नेटवर्क से बड़ा बाजार मिल रहा है।',
        content: `<p><strong>व्यापार डेस्क:</strong> भारत में यूपीआई और डिजिटल लॉजिस्टिक्स के विस्तार ने छोटे शहरों और कस्बों के व्यापारियों को सीधे राष्ट्रीय व अंतर्राष्ट्रीय ग्राहकों से जोड़ दिया है।</p>
<h2>ओडीओपी और स्थानीय उद्योगों का विस्तार</h2>
<p>उत्तर प्रदेश के प्रमुख जिलों — कानपुर, आगरा, वाराणसी, झाँसी और बांदा — के पारंपरिक उत्पादों को ऑनलाइन प्लेटफॉर्म और व्यापार मेलों के माध्यम से नई पहचान मिल रही है।</p>`,
        categoryIds: ['cat_vyapar', 'cat_desh', 'cat_up'],
        primaryCategoryId: 'cat_vyapar',
        subcategoryId: '',
        district: 'कानपुर',
        featuredImage: GENERATED_NEWS_IMAGES.lucknow,
        featuredImageCaption: 'उत्तर प्रदेश के व्यापारिक और प्रशासनिक केंद्रों में बढ़ती आर्थिक गतिविधियां।',
        featuredImageAlt: 'भारतीय व्यापार और अर्थव्यवस्था समाचार',
        gallery: [GENERATED_NEWS_IMAGES.lucknow],
        videoUrl: '',
        reporterId: 'rep_vikram_singh',
        reporterName: 'विक्रम सिंह परिहार',
        reporterPhoto: '',
        tags: ['व्यापार', 'अर्थव्यवस्था', 'ODOP', 'डिजिटल इंडिया', 'कानपुर'],
        seoTitle: 'डिजिटल भुगतान और स्थानीय उत्पादों से भारतीय अर्थव्यवस्था को मजबूती — BHARAT STATE',
        seoDescription: 'व्यापार, ODOP और डिजिटल कॉमर्स पर भारत स्टेट की आर्थिक रिपोर्ट।',
        focusKeywords: 'व्यापार समाचार, भारतीय अर्थव्यवस्था, यूपी ODOP',
        status: 'published' as const,
        isFeatured: false,
        featuredOrder: 0,
        isBreaking: false,
        isTrending: false,
        isExclusive: false,
        readingTimeMinutes: 3,
      },
      {
        id: 'art_video_bulletin_up',
        title: 'भारत स्टेट प्राइम बुलेटिन: उत्तर प्रदेश, बुंदेलखंड और देश की आज की सबसे बड़ी सुर्खियां',
        slug: 'bharat-state-prime-bulletin-up-bundelkhand-headlines',
        excerpt: 'देखिए भारत स्टेट ब्रॉडकास्टिंग डेस्क की विशेष रिपोर्ट में प्रदेश और देश के प्रमुख घटनाक्रमों का संक्षिप्त और सटीक विश्लेषण।',
        content: `<p><strong>भारत स्टेट ब्रॉडकास्टिंग डेस्क:</strong> आज के विशेष वीडियो बुलेटिन में जानिए उत्तर प्रदेश विधान भवन के प्रमुख निर्णय, बुंदेलखंड के सातों जिलों की ताज़ा हलचल, संसद सत्र के अहम मुद्दे और खेल जगत की बड़ी खबरें।</p>
<p>हमारी रिपोर्टिंग टीम जमीनी स्तर से हर तथ्य की पड़ताल करके आप तक निष्पक्ष समाचार पहुँचाती है।</p>`,
        categoryIds: ['cat_video', 'cat_up', 'cat_bundelkhand'],
        primaryCategoryId: 'cat_video',
        subcategoryId: '',
        district: 'लखनऊ',
        featuredImage: GENERATED_NEWS_IMAGES.parliament,
        featuredImageCaption: 'भारत स्टेट ब्रॉडकास्टिंग वीडियो डेस्क — प्रमुख समाचार बुलेटिन।',
        featuredImageAlt: 'भारत स्टेट वीडियो समाचार बुलेटिन',
        gallery: [GENERATED_NEWS_IMAGES.parliament, GENERATED_NEWS_IMAGES.bundelkhand],
        videoUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
        reporterId: 'rep_rajesh_sharma',
        reporterName: 'राजेश शर्मा',
        reporterPhoto: '',
        tags: ['वीडियो', 'बुलेटिन', 'भारत स्टेट', 'उत्तर प्रदेश', 'बुंदेलखंड'],
        seoTitle: 'भारत स्टेट प्राइम वीडियो बुलेटिन — BHARAT STATE',
        seoDescription: 'उत्तर प्रदेश, बुंदेलखंड और देश की प्रमुख खबरों का वीडियो बुलेटिन।',
        focusKeywords: 'भारत स्टेट वीडियो, हिंदी न्यूज़ बुलेटिन',
        status: 'published' as const,
        isFeatured: false,
        featuredOrder: 0,
        isBreaking: false,
        isTrending: false,
        isExclusive: false,
        readingTimeMinutes: 2,
      },
    ];

    for (const art of seedArticles) {
      articlesBatch.set(doc(db, 'articles', art.id), {
        ...art,
        authorId: adminUid,
        canonicalUrl: `https://www.bharatstate.com/news/${art.slug}`,
        views: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        publishedAt: serverTimestamp(),
      });
    }

    const breakingItems = [
      {
        id: 'brk_1',
        headline: 'बुंदेलखंड औद्योगिक कॉरिडोर और सौर ऊर्जा परियोजनाओं से सात जिलों में रोजगार के नए अवसर',
        articleId: 'art_bundelkhand_corridor',
        articleSlug: 'bundelkhand-industrial-corridor-solar-energy-development',
        order: 1,
        isActive: true,
      },
      {
        id: 'brk_2',
        headline: 'संसद में राष्ट्रीय बुनियादी ढांचे, डिजिटल शिक्षा और ग्रामीण स्वास्थ्य पर व्यापक चर्चा',
        articleId: 'art_parliament_session',
        articleSlug: 'parliament-national-infrastructure-digital-education-debate',
        order: 2,
        isActive: true,
      },
      {
        id: 'brk_3',
        headline: 'लखनऊ में यूपी कैबिनेट के बड़े फैसले: उच्च शिक्षा, सिंचाई और जिला सड़कों को मंजूरी',
        articleId: 'art_up_cabinet_decisions',
        articleSlug: 'lucknow-uttar-pradesh-cabinet-universities-irrigation-approval',
        order: 3,
        isActive: true,
      },
    ];

    for (const b of breakingItems) {
      articlesBatch.set(doc(db, 'breakingNews', b.id), {
        ...b,
        expiresAt: null,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await articlesBatch.commit();

    // Log the initialization audit entry
    const logId = `log_init_${Date.now().toString(36)}`;
    await setDoc(doc(db, 'activityLogs', logId), {
      id: logId,
      actorId: adminUid,
      actorName: adminName || 'Super Admin',
      actorRole: 'super_admin',
      action: 'INITIALIZE_NEWSROOM',
      targetCollection: 'system',
      targetId: 'bharat_state_seed',
      summary: 'Initialized 16 Hindi news categories, subcategories, reporters, initial editorial edition, breaking news, and institutional policy pages.',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'newsroom_seed');
  }
}
