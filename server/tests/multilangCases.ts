import type { DetectedLanguage, ProjectType } from "../../shared/schema.ts";

export interface MultilangCase {
  id: string;
  scriptGroup: "tanglish" | "hinglish" | "tamil" | "devanagari";
  expectedLanguage: DetectedLanguage;
  expectedProjectType?: ProjectType;
  expectedVagueQuotes: string[];
  hasIndicDigits?: boolean;
  text: string;
}

export const MULTILANG_CASES: MultilangCase[] = [
  // 7 Tanglish cases
  {
    id: "tanglish-website-seekiram-kammi",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "website",
    expectedVagueQuotes: ["seekiram", "romba", "kammi"],
    text: "Bro oru website venum, seekiram mudikanum, budget romba kammi.",
  },
  {
    id: "tanglish-shop-nalla-konjam",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "website",
    expectedVagueQuotes: ["nalla", "konjam"],
    text: "Enga shop-ku oru nalla ecommerce website pannanum. Konjam pages venum, Rs. 25,000 budget.",
  },
  {
    id: "tanglish-logo-seekirama",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "design",
    expectedVagueQuotes: ["seekirama", "nalla"],
    text: "Oru logo design pannunga please, seekirama venum. Nalla color la kudunga.",
  },
  {
    id: "tanglish-video-konjam-kammiya",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "video",
    expectedVagueQuotes: ["konjam", "kammiya"],
    text: "YouTube promo video edit pannanum. Konjam clips irukku, cost kammiya sollunga.",
  },
  {
    id: "tanglish-app-sikkiram",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "app",
    expectedVagueQuotes: ["sikkiram", "romba"],
    text: "Enga business-ku Android mobile app venum, sikkiram launch pannanum. Romba simple login podhum.",
  },
  {
    id: "tanglish-content-nalla",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "content",
    expectedVagueQuotes: ["nalla", "seekiram"],
    text: "Blog articles write pannanum website-ku, nalla SEO copy venum, seekiram mudikanum.",
  },
  {
    id: "tanglish-portfolio-5pages",
    scriptGroup: "tanglish",
    expectedLanguage: "ta",
    expectedProjectType: "website",
    expectedVagueQuotes: ["nalla", "kammi"],
    text: "5-page portfolio website venum, nalla modern style-la, budget kammi thaan.",
  },

  // 5 Hinglish cases
  {
    id: "hinglish-website-jaldi-kam",
    scriptGroup: "hinglish",
    expectedLanguage: "hi",
    expectedProjectType: "website",
    expectedVagueQuotes: ["jaldi", "thoda", "kam"],
    text: "Mujhe ek website chahiye jaldi, budget thoda kam hai.",
  },
  {
    id: "hinglish-logo-accha-sasta",
    scriptGroup: "hinglish",
    expectedLanguage: "hi",
    expectedProjectType: "design",
    expectedVagueQuotes: ["accha", "sasta"],
    text: "Hamara brand ke liye ek accha logo design karo, price sasta chahiye.",
  },
  {
    id: "hinglish-app-bahut-jaldi",
    scriptGroup: "hinglish",
    expectedLanguage: "hi",
    expectedProjectType: "app",
    expectedVagueQuotes: ["bahut", "jaldi"],
    text: "Ek Android mobile app banwana hai login ke saath, kaam bahut jaldi complete karna hai.",
  },
  {
    id: "hinglish-video-thodi-achha",
    scriptGroup: "hinglish",
    expectedLanguage: "hi",
    expectedProjectType: "video",
    expectedVagueQuotes: ["thodi", "jaldi"],
    text: "Instagram reels video editing karwana hai, thodi clips bhejunga aur jaldi chahiye.",
  },
  {
    id: "hinglish-blog-bohot-kam",
    scriptGroup: "hinglish",
    expectedLanguage: "hi",
    expectedProjectType: "content",
    expectedVagueQuotes: ["bohot", "kam"],
    text: "Website ke liye blog posts aur SEO copy likhwani hai, bohot accha content aur kam budget mein.",
  },

  // 4 Tamil script cases (including Tamil digits)
  {
    id: "tamil-website-range-digits",
    scriptGroup: "tamil",
    expectedLanguage: "ta",
    expectedProjectType: "website",
    expectedVagueQuotes: ["சீக்கிரம்", "நல்ல"],
    hasIndicDigits: true,
    text: "எங்களுக்கு ௫-௧௦ பக்கங்கள் கொண்ட நல்ல வெப்சைட் சீக்கிரம் வேண்டும்.",
  },
  {
    id: "tamil-website-exact-digits-budget",
    scriptGroup: "tamil",
    expectedLanguage: "ta",
    expectedProjectType: "website",
    expectedVagueQuotes: ["ரொம்ப"],
    hasIndicDigits: true,
    text: "௫ பக்கங்கள் கொண்ட வெப்சைட் வேண்டும். பட்ஜெட் ₹௧௫௦௦௦. ரொம்ப நன்றாக இருக்க வேண்டும்.",
  },
  {
    id: "tamil-logo-kuraivu",
    scriptGroup: "tamil",
    expectedLanguage: "ta",
    expectedProjectType: "design",
    expectedVagueQuotes: ["விரைவில்", "குறைவான"],
    text: "எங்கள் கடைக்கு புதிய லோகோ மற்றும் போஸ்டர் வடிவமைப்பு விரைவில் வேண்டும், செலவு குறைவானதாக இருக்க வேண்டும்.",
  },
  {
    id: "tamil-video-simple",
    scriptGroup: "tamil",
    expectedLanguage: "ta",
    expectedProjectType: "video",
    expectedVagueQuotes: ["கொஞ்சம்", "சிம்பிளா"],
    text: "யூடியூப் வீடியோ எடிட்டிங் செய்ய வேண்டும், கொஞ்சம் சிம்பிளா விரைவில் முடித்துத் தாருங்கள்.",
  },

  // 4 Devanagari script cases (including Devanagari digits)
  {
    id: "devanagari-website-digits-budget",
    scriptGroup: "devanagari",
    expectedLanguage: "hi",
    expectedProjectType: "website",
    expectedVagueQuotes: ["जल्दी", "अच्छा"],
    hasIndicDigits: true,
    text: "मुझे ५ पेज की अच्छी वेबसाइट जल्दी बनवानी है। बजट ₹२५००० है।",
  },
  {
    id: "devanagari-website-range-digits",
    scriptGroup: "devanagari",
    expectedLanguage: "hi",
    expectedProjectType: "website",
    expectedVagueQuotes: ["कम"],
    hasIndicDigits: true,
    text: "हमें ५-१० पेज की सिंपल वेबसाइट कम बजट में चाहिए।",
  },
  {
    id: "devanagari-design-logo",
    scriptGroup: "devanagari",
    expectedLanguage: "hi",
    expectedProjectType: "design",
    expectedVagueQuotes: ["अच्छा", "सस्ता"],
    text: "हमारी कंपनी के लिए एक अच्छा लोगो और बैनर डिज़ाइन चाहिए, कीमत सस्ता रखें।",
  },
  {
    id: "devanagari-content-jaldi",
    scriptGroup: "devanagari",
    expectedLanguage: "hi",
    expectedProjectType: "content",
    expectedVagueQuotes: ["कुछ", "जल्दी"],
    text: "वेबसाइट के लिए कुछ ब्लॉग लेख लिखवाने हैं, काम जल्दी पूरा चाहिए।",
  },
];
