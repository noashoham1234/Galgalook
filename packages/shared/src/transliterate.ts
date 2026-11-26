/**
 * Hebrew → English name transliteration – a SUGGESTION only (user decision
 * 2026-11-25): the patient form fills the English fields with it and the user
 * corrects them before saving. Hebrew is written without vowels, so exact
 * results are impossible in general: common names come from a small
 * dictionary, other names from letter rules.
 */

/** Common Israeli first and last names (fictional use; spellings as usually written in Latin letters). */
const KNOWN: Record<string, string> = {
  // First names
  אברהם: 'Avraham', אהרון: 'Aharon', אהרן: 'Aharon', אורי: 'Uri', אורית: 'Orit', אורנה: 'Orna', איילת: 'Ayelet', אילנה: 'Ilana',
  אסתר: 'Ester', אריה: 'Arie', אשר: 'Asher', בנימין: 'Binyamin', ברוך: 'Baruch', ברכה: 'Bracha', בתיה: 'Batya', גאולה: 'Geula',
  גילה: 'Gila', דבורה: 'Dvora', דוד: 'David', דליה: 'Dalia', דן: 'Dan', דנה: 'Dana', דניאל: 'Daniel', הדס: 'Hadas', הלל: 'Hillel',
  זאב: 'Zeev', זהבה: 'Zehava', חוה: 'Hava', חיה: 'Haya', חיים: 'Haim', אוחנה: 'Ohana', חנה: 'Hana', טובה: 'Tova', יהודה: 'Yehuda', יהודית: 'Yehudit',
  יוסף: 'Yosef', יוסי: 'Yossi', יעקב: 'Yaakov', יצחק: 'Yitzhak', ירון: 'Yaron', ישראל: 'Israel', לאה: 'Lea', מאיר: 'Meir',
  מוריה: 'Moria', מזל: 'Mazal', מיכאל: 'Michael', מיכל: 'Michal', מירב: 'Merav', מרים: 'Miriam', משה: 'Moshe', נועה: 'Noa',
  נעה: 'Noa', נחום: 'Nachum', נתן: 'Natan', סימה: 'Sima', עדה: 'Ada', עזרא: 'Ezra', פנינה: 'Pnina', צבי: 'Zvi', ציפורה: 'Tzipora',
  רבקה: 'Rivka', רות: 'Ruth', רחל: 'Rachel', רינה: 'Rina', רפאל: 'Refael', שולמית: 'Shulamit', שושנה: 'Shoshana', שלום: 'Shalom',
  שלמה: 'Shlomo', שמואל: 'Shmuel', שמעון: 'Shimon', שרה: 'Sara', שרית: 'Sarit', תמר: 'Tamar', יעל: 'Yael', אלי: 'Eli',
  אליהו: 'Eliyahu', אלה: 'Ela', גדעון: 'Gideon', מנחם: 'Menachem', עמוס: 'Amos', ציון: 'Zion', רונית: 'Ronit', זיוה: 'Ziva',
  // Last names
  כהן: 'Cohen', לוי: 'Levi', מזרחי: 'Mizrahi', פרץ: 'Peretz', ביטון: 'Biton', דהן: 'Dahan', אברהמי: 'Avrahami', פרידמן: 'Friedman',
  אזולאי: 'Azulay', מלכה: 'Malka', כץ: 'Katz', חדד: 'Hadad', גבאי: 'Gabay', אוחיון: 'Ohayon', שפירא: 'Shapira',
  גולן: 'Golan', ברק: 'Barak', שהם: 'Shoham', אלון: 'Alon', גרוס: 'Gross', רוזן: 'Rosen', וייס: 'Weiss', שטרן: 'Stern',
  קליין: 'Klein', ששון: 'Sasson', עמר: 'Amar', אדרי: 'Edri', טל: 'Tal', שמש: 'Shemesh', ויצמן: 'Weizman',
  הדגמה: 'Hadgama', בן: 'Ben', בת: 'Bat',
};

const FINAL: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
const SOFT_FINALS = new Set(['ך', 'ף']);

type Sound = { text: string; kind: 'C' | 'V' | 'other' };

/** One Hebrew word (no spaces or hyphens) by letter rules. */
function byRules(word: string): string {
  const raw = [...word];
  const sounds: Sound[] = [];
  const afterVowel = () => sounds.length > 0 && sounds[sounds.length - 1]!.kind === 'V';
  for (let i = 0; i < raw.length; i++) {
    const original = raw[i]!;
    const c = FINAL[original] ?? original;
    const next = raw[i + 1];
    const first = i === 0;
    const last = i === raw.length - 1;
    const C = (text: string) => sounds.push({ text, kind: 'C' });
    const V = (text: string) => sounds.push({ text, kind: 'V' });
    if ((next === "'" || next === '׳') && (c === 'ג' || c === 'ז' || c === 'צ')) {
      C(c === 'ג' ? 'J' : c === 'ז' ? 'ZH' : 'CH');
      i++;
      continue;
    }
    switch (c) {
      case 'א':
      case 'ע':
        // Silent before a vowel letter ("אוחנה" → Ohana); otherwise an "A".
        if (next === 'ו' || next === 'י') break;
        if (first || last || c === 'ע') V('A');
        break;
      case 'ב':
        C(afterVowel() ? 'V' : 'B');
        break;
      case 'ג':
        C('G');
        break;
      case 'ד':
        C('D');
        break;
      case 'ה':
        if (last) V('A');
        else C('H');
        break;
      case 'ו':
        if (next === 'ו') {
          C('V');
          i++;
        } else if (first) C('V');
        else V('O');
        break;
      case 'ז':
        C('Z');
        break;
      case 'ח':
        C('H');
        break;
      case 'ט':
      case 'ת':
        C('T');
        break;
      case 'י':
        if (next === 'י') {
          C('Y');
          i++;
        } else if (first) C('Y');
        else V('I');
        break;
      case 'כ':
        C(SOFT_FINALS.has(original) || afterVowel() ? 'CH' : 'K');
        break;
      case 'ל':
        C('L');
        break;
      case 'מ':
        C('M');
        break;
      case 'נ':
        C('N');
        break;
      case 'ס':
        C('S');
        break;
      case 'פ':
        C(SOFT_FINALS.has(original) || afterVowel() ? 'F' : 'P');
        break;
      case 'צ':
        C('TZ');
        break;
      case 'ק':
        C('K');
        break;
      case 'ר':
        C('R');
        break;
      case 'ש':
        C('SH');
        break;
      default:
        if (/[A-Za-z0-9]/.test(c)) sounds.push({ text: c.toUpperCase(), kind: 'other' });
    }
  }

  // Hebrew is written without most vowels: add some so the suggestion is readable.
  const out: string[] = [];
  const hasVowel = sounds.some((x) => x.kind === 'V');
  if (!hasVowel) {
    // "דן" → DAN, "גבר" → GAVAR.
    sounds.forEach((x, i) => {
      if (i > 0 && x.kind === 'C' && sounds[i - 1]!.kind === 'C') out.push('A');
      out.push(x.text);
    });
    return out.join('');
  }
  // Consonant clusters: an "E" before the last two consonants at the end
  // ("גרינברג" → Grinberg, "גולדשטיין" → Goldshteyn) and inside a long cluster
  // at the start ("טננבאום" → Tennbom); "GR", "PR", "SHL"… stay together.
  let endStart = sounds.length;
  while (endStart > 0 && sounds[endStart - 1]!.kind === 'C') endStart--;
  const endRun = sounds.length - endStart;
  let startRun = 0;
  while (startRun < sounds.length && sounds[startRun]!.kind === 'C') startRun++;
  const insertAt = new Set<number>();
  if (endRun >= 3) insertAt.add(sounds.length - 2);
  if (startRun >= 3) insertAt.add(2);
  else if (startRun === 2 && !['R', 'L'].includes(sounds[1]!.text) && !['S', 'SH'].includes(sounds[0]!.text)) insertAt.add(1);
  sounds.forEach((x, i) => {
    if (insertAt.has(i)) out.push('E');
    out.push(x.text);
  });
  return out.join('');
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());

/** Suggested English spelling of a Hebrew name ("כהן" → "Cohen", "נועה שהם" → "Noa Shoham"). */
export function transliterateHebrewName(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      // "בן-חיים" → "Ben-Haim": each part on its own.
      return word
        .split(/[-־]/)
        .map((part) => KNOWN[part] ?? (/^[A-Za-z'.]+$/.test(part) ? part : titleCase(byRules(part))))
        .filter(Boolean)
        .join('-');
    })
    .join(' ');
}
