import type { Lang } from './card-schema.js';

const VIETNAMESE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

/** Vietnamese diacritics → "vi", anything else → "en" (data-model.md, Follow-up Suggestion). */
export function detectLang(text: string): Lang {
  return VIETNAMESE.test(text) ? 'vi' : 'en';
}
