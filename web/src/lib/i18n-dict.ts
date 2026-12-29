/* Languages (C-EDU-087). English is the source; the other languages are EDUCOM's drafts, and EDUCOM staff can correct
   any line on the Translations page (kept in platform_settings "i18n"). Keys are the English text. Pure; no database. */

export const LOCALES = [
  { code: "en", name: "English", dir: "ltr" },
  { code: "sw", name: "Kiswahili", dir: "ltr" },
  { code: "fr", name: "Français", dir: "ltr" },
  { code: "lg", name: "Luganda", dir: "ltr" },
  { code: "ar", name: "العربية", dir: "rtl" },
] as const;
export type Locale = (typeof LOCALES)[number]["code"];
export const LANG_COOKIE = "educom-lang";
export const isLocale = (v: unknown): v is Locale => LOCALES.some((l) => l.code === v);
export const dirOf = (l: Locale) => LOCALES.find((x) => x.code === l)!.dir;

import { SITE_ROWS } from "./i18n-site";
import { PAGE_ROWS } from "./i18n-pages";
import { APP2_ROWS } from "./i18n-app";
import { LEARN_ROWS } from "./i18n-learn";
import { SCHOOL_ROWS } from "./i18n-school";

type Row = [sw: string, fr: string, lg: string, ar: string];
/* Navigation and the app's frame. */
const APP_ROWS: Record<string, Row> = {
  // Navigation groups
  "Overview": ["Muhtasari", "Vue d'ensemble", "Okulaba okutwaliza awamu", "نظرة عامة"],
  "Students": ["Wanafunzi", "Élèves", "Abayizi", "الطلاب"],
  "Teaching": ["Ufundishaji", "Enseignement", "Okusomesa", "التدريس"],
  "Money": ["Fedha", "Finances", "Ensimbi", "المالية"],
  "Community": ["Jumuiya", "Communauté", "Abantu b'essomero", "المجتمع"],
  "Operations": ["Shughuli", "Opérations", "Emirimu", "العمليات"],
  "Admin": ["Utawala", "Administration", "Obukulembeze", "الإدارة"],
  // Navigation items
  "Platform console": ["Dashibodi ya jukwaa", "Console de la plateforme", "Ekifo ky'abakulira EDUCOM", "لوحة المنصة"],
  "School billing": ["Malipo ya shule", "Facturation des écoles", "Ebisale by'amasomero", "فواتير المدارس"],
  "AI workspace switch": ["Swichi ya eneo la AI", "Interrupteur de l'espace IA", "Ekisumuluzo kya AI", "مفتاح مساحة الذكاء الاصطناعي"],
  "School domains": ["Vikoa vya shule", "Domaines des écoles", "Endagiriro z'amasomero", "نطاقات المدارس"],
  "Dashboard": ["Dashibodi", "Tableau de bord", "Ekipande ekikulu", "لوحة التحكم"],
  "Analytics": ["Takwimu", "Analyses", "Ebibalo", "التحليلات"],
  "Portal": ["Lango", "Portail", "Omulyango", "البوابة"],
  "Campus 3D": ["Kampasi kwa 3D", "Campus en 3D", "Essomero mu 3D", "الحرم ثلاثي الأبعاد"],
  "To-dos": ["Kazi za kufanya", "À faire", "Eby'okukola", "المهام"],
  "Help centre": ["Kituo cha msaada", "Centre d'aide", "Obuyambi", "مركز المساعدة"],
  "Admissions": ["Udahili", "Admissions", "Okuyingiza abayizi", "القبول"],
  "Details changes": ["Mabadiliko ya taarifa", "Modifications des informations", "Enkyukakyuka mu bikwata ku muyizi", "تغييرات البيانات"],
  "Attendance": ["Mahudhurio", "Présences", "Okubeerawo", "الحضور"],
  "QR register": ["Daftari la QR", "Registre QR", "Olukalala lwa QR", "سجل QR"],
  "Promotion": ["Kupandishwa darasa", "Passage en classe supérieure", "Okulinnya ebibiina", "الترفيع"],
  "Alumni": ["Wahitimu", "Anciens élèves", "Abaasomako", "الخريجون"],
  "Timetable": ["Ratiba", "Emploi du temps", "Enteekateeka y'emisomo", "الجدول الدراسي"],
  "Online classes": ["Madarasa ya mtandaoni", "Cours en ligne", "Okusoma ku mutimbagano", "الحصص عبر الإنترنت"],
  "Assignments": ["Kazi za nyumbani", "Devoirs", "Emirimu gy'abayizi", "الواجبات"],
  "Exams": ["Mitihani", "Examens", "Ebigezo", "الامتحانات"],
  "Learning lab": ["Maabara ya kujifunza", "Laboratoire d'apprentissage", "Ekifo ky'okugezesa", "مختبر التعلم"],
  "Office": ["Ofisi", "Bureautique", "Woofiisi", "المكتب"],
  "Grading": ["Upangaji wa alama", "Notation", "Okugaba obubonero", "التقييم"],
  "Teaching insights": ["Maarifa ya ufundishaji", "Analyses pédagogiques", "Ebiraga engeri y'okusomesa", "رؤى التدريس"],
  "Results in 3D": ["Matokeo kwa 3D", "Résultats en 3D", "Ebivudde mu bigezo mu 3D", "النتائج ثلاثية الأبعاد"],
  "Competency scores": ["Alama za umahiri", "Notes de compétences", "Obubonero bw'obusobozi", "درجات الكفايات"],
  "UNEB pack": ["Kifurushi cha UNEB", "Dossier UNEB", "Ebiweebwa UNEB", "ملف UNEB"],
  "UNEB results": ["Matokeo ya UNEB", "Résultats UNEB", "Ebivudde mu UNEB", "نتائج UNEB"],
  "Report cards": ["Ripoti za wanafunzi", "Bulletins", "Lipoota z'abayizi", "بطاقات التقارير"],
  "Curriculum and subjects": ["Mtaala na masomo", "Programme et matières", "Enteekateeka y'amasomo n'amasomo", "المنهج والمواد"],
  "School website": ["Tovuti ya shule", "Site web de l'école", "Omukutu gw'essomero", "موقع المدرسة"],
  "Topics and competencies": ["Mada na umahiri", "Thèmes et compétences", "Emitwe n'obusobozi", "الموضوعات والكفايات"],
  "S3 and S4 electives": ["Masomo ya hiari S3 na S4", "Options de S3 et S4", "Amasomo ag'okulondako S3 ne S4", "المواد الاختيارية S3 وS4"],
  "Fees": ["Ada", "Frais de scolarité", "Ebisale", "الرسوم"],
  "Finance reports": ["Ripoti za fedha", "Rapports financiers", "Lipoota z'ensimbi", "التقارير المالية"],
  "Expenses": ["Matumizi", "Dépenses", "Ensaasaanya", "المصروفات"],
  "Refunds": ["Marejesho ya fedha", "Remboursements", "Okuzzaayo ensimbi", "المبالغ المستردة"],
  "Financial statements": ["Taarifa za fedha", "États financiers", "Embalirira y'ensimbi", "القوائم المالية"],
  "Withholding tax": ["Kodi ya zuio", "Retenue à la source", "Omusolo ogusalibwako", "ضريبة الاستقطاع"],
  "Match a statement": ["Linganisha taarifa ya benki", "Rapprocher un relevé", "Geraageranya sitatimenti", "مطابقة كشف حساب"],
  "Payout account": ["Akaunti ya malipo", "Compte de versement", "Akawunti esasulwako", "حساب الدفعات"],
  "Payroll": ["Mishahara", "Paie", "Emisaala", "الرواتب"],
  "Wallet": ["Pochi", "Portefeuille", "Ensawo y'ensimbi", "المحفظة"],
  "Marketplace": ["Soko", "Marché", "Akatale", "السوق"],
  "Courses": ["Kozi", "Cours", "Emisomo", "الدورات"],
  "Announcements": ["Matangazo", "Annonces", "Ebirango", "الإعلانات"],
  "Events calendar": ["Kalenda ya matukio", "Calendrier des événements", "Kalenda y'emikolo", "تقويم الفعاليات"],
  "Permission slips": ["Fomu za ruhusa", "Autorisations parentales", "Ebbaluwa z'olukusa", "استمارات الإذن"],
  "Attendance devices": ["Vifaa vya mahudhurio", "Appareils de présence", "Ebyuma by'okubeerawo", "أجهزة الحضور"],
  "AI workspace": ["Eneo la AI", "Espace IA", "Ekifo kya AI", "مساحة الذكاء الاصطناعي"],
  "Video lessons": ["Masomo ya video", "Leçons vidéo", "Emisomo gya vidiyo", "دروس الفيديو"],
  "Mail": ["Barua", "Courrier", "Ebbaluwa", "البريد"],
  "Chat": ["Gumzo", "Messagerie", "Okwogera", "الدردشة"],
  "Community feed": ["Habari za jumuiya", "Fil de la communauté", "Amawulire g'essomero", "منشورات المجتمع"],
  "Professional network": ["Mtandao wa kitaaluma", "Réseau professionnel", "Omukago gw'abakozi", "الشبكة المهنية"],
  "Moderation queue": ["Foleni ya ukaguzi", "File de modération", "Ebirindiridde okukeberwa", "قائمة الإشراف"],
  "Voting": ["Upigaji kura", "Votes", "Okulonda", "التصويت"],
  "HR and leave": ["Rasilimali watu na likizo", "RH et congés", "Abakozi n'oluwummula", "الموارد البشرية والإجازات"],
  "Transport": ["Usafiri", "Transport", "Entambula", "النقل"],
  "Hostel": ["Bweni", "Internat", "Ekisulo", "السكن الداخلي"],
  "Library": ["Maktaba", "Bibliothèque", "Etterekero ly'ebitabo", "المكتبة"],
  "Inventory": ["Mali", "Inventaire", "Ebintu by'essomero", "المخزون"],
  "Safeguarding": ["Ulinzi wa watoto", "Protection de l'enfance", "Okukuuma abaana", "حماية الأطفال"],
  "Users": ["Watumiaji", "Utilisateurs", "Abakozesa", "المستخدمون"],
  "Add user": ["Ongeza mtumiaji", "Ajouter un utilisateur", "Yongerako omukozesa", "إضافة مستخدم"],
  "Roles": ["Majukumu", "Rôles", "Obuvunaanyizibwa", "الأدوار"],
  "Safety controls": ["Vidhibiti vya usalama", "Contrôles de sécurité", "Eby'obukuumi", "ضوابط الأمان"],
  "Support sign-in": ["Kuingia kwa msaada", "Connexion d'assistance", "Okuyingira okuyamba", "تسجيل دخول الدعم"],
  "Bulk import": ["Kuingiza kwa wingi", "Import groupé", "Okuyingiza ebingi omulundi gumu", "استيراد جماعي"],
  "Settings": ["Mipangilio", "Paramètres", "Entegeka", "الإعدادات"],
  "Campuses and departments": ["Kampasi na idara", "Campus et départements", "Amatabi n'ebitongole", "الفروع والأقسام"],
  "Billing": ["Malipo", "Facturation", "Okusasula", "الفوترة"],
  "Data protection": ["Ulinzi wa data", "Protection des données", "Okukuuma ebikwata ku bantu", "حماية البيانات"],
  "Developer API": ["API ya wasanidi", "API pour développeurs", "API y'abakola pulogulaamu", "واجهة المطورين"],
  "Integrations": ["Miunganisho", "Intégrations", "Okugatta enkola", "التكاملات"],
  "Audit log": ["Kumbukumbu za ukaguzi", "Journal d'audit", "Ebiwandiiko by'ebikoleddwa", "سجل التدقيق"],
  "Demo requests & messages": ["Maombi ya maonyesho na ujumbe", "Demandes de démo et messages", "Okusaba okulaga n'obubaka", "طلبات العرض والرسائل"],
  // Sign-in page (C-EDU-087)
  "Welcome back": ["Karibu tena", "Bon retour", "Tukwaniriza nate", "مرحبًا بعودتك"],
  "Sign in to EDUCOM. One account for every school you belong to.": ["Ingia kwenye EDUCOM. Akaunti moja kwa kila shule unayohusika nayo.", "Connectez-vous à EDUCOM. Un seul compte pour toutes vos écoles.", "Yingira mu EDUCOM. Akawunti emu ku buli ssomero ly'olimu.", "سجّل الدخول إلى EDUCOM. حساب واحد لكل مدرسة تنتمي إليها."],
  "Email or username": ["Barua pepe au jina la mtumiaji", "E-mail ou nom d'utilisateur", "Email oba erinnya ly'okuyingira", "البريد الإلكتروني أو اسم المستخدم"],
  "Students without an email: use the username from your school, like": ["Wanafunzi wasio na barua pepe: tumia jina la mtumiaji kutoka shuleni, kama", "Élèves sans e-mail : utilisez le nom d'utilisateur donné par l'école, par exemple", "Abayizi abatalina email: kozesa erinnya essomero lye lyakuwa, nga", "الطلاب الذين ليس لديهم بريد إلكتروني: استخدموا اسم المستخدم من مدرستكم، مثل"],
  "Password": ["Nenosiri", "Mot de passe", "Ekigambo ky'ekyama", "كلمة المرور"],
  "Sign in": ["Ingia", "Se connecter", "Yingira", "تسجيل الدخول"],
  "If your account uses two-step sign-in, we'll ask for your code next.": ["Ikiwa akaunti yako inatumia hatua mbili za kuingia, tutakuomba msimbo wako baadaye.", "Si votre compte utilise la connexion en deux étapes, nous vous demanderons ensuite votre code.", "Akawunti yo bw'eba ekozesa emitendera ebiri, tujja kukusaba koodi yo oluvannyuma.", "إذا كان حسابك يستخدم تسجيل الدخول بخطوتين، فسنطلب رمزك بعد ذلك."],
  "Sign in with a code sent to your email": ["Ingia kwa msimbo uliotumwa kwenye barua pepe yako", "Se connecter avec un code envoyé par e-mail", "Yingira ne koodi eweerezeddwa ku email yo", "سجّل الدخول برمز يُرسل إلى بريدك الإلكتروني"],
  "Sign in with a QR code from your phone": ["Ingia kwa msimbo wa QR kutoka kwenye simu yako", "Se connecter avec un code QR depuis votre téléphone", "Yingira ne koodi ya QR okuva ku ssimu yo", "سجّل الدخول برمز QR من هاتفك"],
  "Your session ended.": ["Muda wako wa kuingia umeisha.", "Votre session a pris fin.", "Obudde bwo obw'okubeera mu EDUCOM buweddeko.", "انتهت جلستك."],
  // Parent and student portal (C-EDU-087)
  "My school": ["Shule yangu", "Mon école", "Essomero lyange", "مدرستي"],
  "My children": ["Watoto wangu", "Mes enfants", "Abaana bange", "أطفالي"],
  "Correct details": ["Sahihisha taarifa", "Corriger les informations", "Tereeza ebikwata ku muyizi", "تصحيح البيانات"],
  "Consents": ["Ridhaa", "Consentements", "Olukusa", "الموافقات"],
  "Report a concern": ["Ripoti wasiwasi", "Signaler une inquiétude", "Loopa ekikweraliikiriza", "الإبلاغ عن مخاوف"],
  "Latest from school": ["Habari mpya kutoka shuleni", "Dernières nouvelles de l'école", "Amawulire amapya okuva ku ssomero", "آخر أخبار المدرسة"],
  "All announcements": ["Matangazo yote", "Toutes les annonces", "Ebirango byonna", "كل الإعلانات"],
  "No children are linked to your account yet. Ask the school office to link you.": ["Bado hakuna watoto waliounganishwa na akaunti yako. Omba ofisi ya shule ikuunganishe.", "Aucun enfant n'est encore lié à votre compte. Demandez au secrétariat de l'école de vous lier.", "Tewali mwana akwatagana n'akawunti yo kati. Saba woofiisi y'essomero bakukwataganye.", "لا يوجد أطفال مرتبطون بحسابك بعد. اطلب من مكتب المدرسة ربطك."],
  "Not enrolled this year": ["Hajasajiliwa mwaka huu", "Non inscrit cette année", "Tawandiisiddwa mwaka guno", "غير مسجّل هذا العام"],
  "Attendance this term": ["Mahudhurio muhula huu", "Présences ce trimestre", "Okubeerawo olusoma luno", "الحضور هذا الفصل"],
  "No records": ["Hakuna kumbukumbu", "Aucun enregistrement", "Tewali biwandiiko", "لا توجد سجلات"],
  "Last marked": ["Mara ya mwisho kuandikwa", "Dernier pointage", "Omulundi ogusembayo okuwandiikibwa", "آخر تسجيل"],
  "Days absent": ["Siku za kutokuwepo", "Jours d'absence", "Ennaku z'obutabeerawo", "أيام الغياب"],
  "Today's lessons": ["Masomo ya leo", "Cours d'aujourd'hui", "Emisomo gya leero", "دروس اليوم"],
  "School fees": ["Ada ya shule", "Frais de scolarité", "Ebisale by'essomero", "الرسوم المدرسية"],
  "to pay": ["ya kulipa", "à payer", "eby'okusasula", "للدفع"],
  "Pay by MTN MoMo or Airtel Money with invoice": ["Lipa kwa MTN MoMo au Airtel Money ukitumia ankara", "Payez par MTN MoMo ou Airtel Money avec la facture", "Sasula ne MTN MoMo oba Airtel Money ng'okozesa invoyisi", "ادفع عبر MTN MoMo أو Airtel Money باستخدام الفاتورة"],
  "Receipts": ["Stakabadhi", "Reçus", "Lisiiti", "الإيصالات"],
  "Latest results": ["Matokeo ya hivi karibuni", "Derniers résultats", "Ebivudde mu bigezo ebisembayo", "أحدث النتائج"],
  "Coming up": ["Yanayokuja", "À venir", "Ebijja", "القادم"],
  "Assignment": ["Kazi", "Devoir", "Omulimu", "واجب"],
  "due": ["mwisho", "à rendre le", "kuweebwayo", "موعد التسليم"],
  "Exam": ["Mtihani", "Examen", "Ekigezo", "امتحان"],
  "opens": ["unafunguliwa", "ouvre le", "kigguka", "يبدأ"],
  "View report card": ["Angalia ripoti", "Voir le bulletin", "Laba lipoota", "عرض بطاقة التقرير"],
  "Transcript": ["Nakala ya matokeo", "Relevé de notes", "Ebiwandiiko by'obubonero", "كشف الدرجات"],
  "present": ["yupo", "présent", "abaddewo", "حاضر"],
  "late": ["amechelewa", "en retard", "yakeerewa", "متأخر"],
  "absent": ["hayupo", "absent", "teyabaddewo", "غائب"],
  "excused": ["ameruhusiwa", "excusé", "yakkirizibwa", "معذور"],
  "unpaid": ["haijalipwa", "impayée", "tezisasuddwa", "غير مدفوعة"],
  "partial": ["imelipwa sehemu", "partiellement payée", "ezisasuddwako kitundu", "مدفوعة جزئيًا"],
  "paid": ["imelipwa", "payée", "zisasuddwa", "مدفوعة"],
  "void": ["imefutwa", "annulée", "esaziddwamu", "ملغاة"],
  "Translations": ["Tafsiri", "Traductions", "Okuvvuunula", "الترجمات"],
  // The app's frame
  "My account": ["Akaunti yangu", "Mon compte", "Akawunti yange", "حسابي"],
  "Offline": ["Nje ya mtandao", "Hors ligne", "Awatali mutimbagano", "دون اتصال"],
  "Sign out": ["Toka", "Se déconnecter", "Fuluma", "تسجيل الخروج"],
  "Switch": ["Badilisha", "Changer", "Kyusa", "تبديل"],
  "School": ["Shule", "École", "Essomero", "المدرسة"],
  "Language": ["Lugha", "Langue", "Olulimi", "اللغة"],
  "Read-only.": ["Kusoma tu.", "Lecture seule.", "Kusoma kwokka.", "للقراءة فقط."],
  "Designed and built by Alffy (Alfinega)": ["Imebuniwa na kujengwa na Alffy (Alfinega)", "Conçu et réalisé par Alffy (Alfinega)", "Yakolebwa Alffy (Alfinega)", "صممه وطوّره Alffy (Alfinega)"],
  "Main": ["Kuu", "Principal", "Ekikulu", "الرئيسية"],
  "Theme": ["Mandhari", "Thème", "Endabika", "المظهر"],
  "Light": ["Mwanga", "Clair", "Ekitangaala", "فاتح"],
  "Dark": ["Giza", "Sombre", "Ekizikiza", "داكن"],
  "Device": ["Kifaa", "Appareil", "Ekyuma", "الجهاز"],
  "Some words are still in English while EDUCOM finishes the translation.": ["Baadhi ya maneno bado yako kwa Kiingereza wakati EDUCOM inakamilisha tafsiri.", "Certains mots sont encore en anglais pendant qu'EDUCOM termine la traduction.", "Ebigambo ebimu bikyali mu Lungereza nga EDUCOM emaliriza okuvvuunula.", "بعض الكلمات ما زالت بالإنجليزية ريثما تُكمل EDUCOM الترجمة."],
};

/* The public website and school websites (C-EDU-093) share the same table; the app's own lines win where both have one. */
const ROWS: Record<string, Row> = { ...SCHOOL_ROWS, ...LEARN_ROWS, ...APP2_ROWS, ...PAGE_ROWS, ...SITE_ROWS, ...APP_ROWS };

const INDEX: Record<Exclude<Locale, "en">, number> = { sw: 0, fr: 1, lg: 2, ar: 3 };

/** The built-in translation of an English line, or the English itself. */
export function builtIn(locale: Locale, en: string): string {
  if (locale === "en") return en;
  return ROWS[en]?.[INDEX[locale]] ?? en;
}
export const KEYS = Object.keys(ROWS);
export type Overrides = Partial<Record<Locale, Record<string, string>>>;
/** A translator: overrides (corrections by EDUCOM staff) first, then the built-in line, then English. */
export function translator(locale: Locale, overrides: Overrides = {}) {
  const o = overrides[locale] ?? {};
  return (en: string) => (locale === "en" ? en : o[en]?.trim() || builtIn(locale, en));
}
/** The language a browser asks for (Accept-Language), if EDUCOM has it. */
export function fromAcceptLanguage(h: string | null | undefined): Locale {
  for (const part of (h ?? "").split(",")) {
    const code = part.split(";")[0].trim().toLowerCase().split("-")[0];
    if (isLocale(code)) return code;
  }
  return "en";
}
/** Checks corrections someone saves: known languages and keys only, plain text, sensible length. */
export function cleanOverrides(input: unknown): { ok: true; value: Overrides } | { ok: false; error: string } {
  const out: Overrides = {};
  if (!input || typeof input !== "object") return { ok: false, error: "The translations didn't come through." };
  for (const [loc, rows] of Object.entries(input as Record<string, unknown>)) {
    if (!isLocale(loc) || loc === "en") return { ok: false, error: `${loc} isn't a language EDUCOM offers.` };
    if (!rows || typeof rows !== "object") return { ok: false, error: "The translations didn't come through." };
    const m: Record<string, string> = {};
    for (const [k, v] of Object.entries(rows as Record<string, unknown>)) {
      if (!(k in ROWS)) return { ok: false, error: `"${k.slice(0, 40)}" isn't a line EDUCOM translates.` };
      const t = String(v ?? "").trim();
      if (t.length > 200) return { ok: false, error: "Keep each translation under 200 characters." };
      if (/[<>]/.test(t)) return { ok: false, error: "Translations can't contain < or >." };
      if (t) m[k] = t;
    }
    out[loc] = m;
  }
  return { ok: true, value: out };
}

/** Puts values into a translated line in place of each %s, in order (C-EDU-096). */
export const fill = (line: string, ...v: (string | number | null | undefined)[]) => v.reduce<string>((acc, x) => acc.replace("%s", String(x ?? "")), line);

let PATTERNS: [RegExp, string][] | null = null;
let NOTICE_PATTERNS: [RegExp, string][] | null = null;
const toPattern = (k: string) => [new RegExp("^" + k.split("%s").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\s\\S]+?)") + "$"), k] as [RegExp, string];
const matchLine = (t: (en: string) => string, msg: string, patterns: [RegExp, string][], value: (v: string) => string = (v) => v) => {
  const exact = t(msg);
  if (exact !== msg) return exact;
  for (const [re, k] of patterns) {
    const m = msg.match(re);
    if (m) { const line = t(k); return line === k ? msg : fill(line, ...m.slice(1).map(value)); }
  }
  return msg;
};
/** An action's message in the reader's language: an exact line, or a line with values put in. */
export function tMessage(t: (en: string) => string, msg: string) {
  PATTERNS ??= KEYS.filter((k) => k.includes("%s") && k.replace(/%s/g, "").trim().length >= 12).map(toPattern);
  return matchLine(t, msg, PATTERNS);
}
/** A stored notification line (title or body) in the reader's language (C-EDU-105). Notifications are saved in English and
    translated when shown, so old ones translate too. Shorter patterns are allowed than for messages, the most specific line wins,
    and a value that is itself a known line (such as an approval's name) is translated as well. */
export function tNotice(t: (en: string) => string, msg: string) {
  if (!msg) return msg;
  NOTICE_PATTERNS ??= KEYS.filter((k) => k.includes("%s") && k.replace(/%s/g, "").trim().length >= 8)
    .sort((a, b) => b.replace(/%s/g, "").length - a.replace(/%s/g, "").length).map(toPattern);
  return matchLine(t, msg, NOTICE_PATTERNS, (v) => t(v));
}
