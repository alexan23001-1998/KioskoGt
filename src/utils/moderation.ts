export interface ModerationCheckResult {
  blocked: boolean;
  category?: string;
  reason?: string;
}

interface ProhibitedRule {
  category: string;
  patterns: RegExp[];
}

const PROHIBITED_RULES: ProhibitedRule[] = [
  {
    category: 'drogas o sustancias ilícitas',
    patterns: [
      /\b(cocaina|cocaine|crack|piedra|heroina|heroin|metanfetamina|meth|cristal meth|fentanilo|fentanyl|extasis|mdma|lsd|tusi|tucibi|marihuana|mariguana|weed|cannabis|hashish|hachis|narcoticos?|estupefacientes?|drogas? ilegales?|venta de drogas?|hongos alucinogenos?|vape con thc|wax thc)\b/,
    ],
  },
  {
    category: 'armas, municiones o explosivos',
    patterns: [
      /\b(armas? de fuego|pistolas?|revolver(es)?|rifles?|escopetas?|fusil(es)?|subfusil|municion(es)?|cartuchos?|balas?|granadas?|dinamita|explosivos?|polvora ilegal|silenciador(es)?|venta de armas?)\b/,
    ],
  },
  {
    category: 'explotación o contenido adulto ilícito',
    patterns: [
      /\b(prostitucion|escorts?|prepago(s)?|casa de citas|pornografia|porno|xxx|contenido sexual explicito|trata de personas|explotacion sexual|webcam adulto|onlyfans)\b/,
    ],
  },
  {
    category: 'fraude, documentos falsos o artículos robados',
    patterns: [
      /\b(billetes? falsos?|dinero falso|clonacion de tarjetas?|tarjetas? clonadas?|carding|phishing|documentos? falsos?|dpi falso|licencia falsa|pasaporte falso|placas? falsas?|articulos? robados?|celulares? robados?|carros? robados?|motos? robadas?|lavado de dinero|esquema piramidal|estafas?|cuentas? robadas?|hackeo|hacking|malware|ransomware|spyware)\b/,
    ],
  },
  {
    category: 'apuestas clandestinas, contrabando o fauna protegida',
    patterns: [
      /\b(casino clandestino|apuestas? ilegales?|rifas? ilegales?|contrabando|mercaderia ilegal|animales? exoticos? ilegales?|especies? protegidas?|trafico de fauna|veneno ilegal)\b/,
    ],
  },
];

function normalizeForModeration(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkProhibitedContent(
  fields: Array<string | undefined | null>
): ModerationCheckResult {
  const combined = normalizeForModeration(
    fields.filter((f): f is string => Boolean(f && f.trim())).join(' ')
  );
  if (!combined) return { blocked: false };

  for (const rule of PROHIBITED_RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(combined)) {
        return {
          blocked: true,
          category: rule.category,
          reason: `Por seguridad de todos, KioskoGT no permite negocios ni productos relacionados con ${rule.category}.`,
        };
      }
    }
  }

  return { blocked: false };
}

export function assertAllowedCommercialContent(
  fields: Array<string | undefined | null>
): void {
  const check = checkProhibitedContent(fields);
  if (check.blocked) {
    throw new Error(
      check.reason ||
        'Por seguridad de todos, este tipo de negocio o producto no está permitido en KioskoGT.'
    );
  }
}

export const PROHIBITED_POLICY_SHORT =
  'KioskoGT no permite drogas, armas, explosivos, artículos robados, documentos falsos, estafas, contrabando, apuestas ilegales ni contenido adulto ilícito.';

export interface AgeRestrictionDetection {
  isRestricted: boolean;
  matchedTerm?: string;
  reason?: string;
}

const NON_ALCOHOLIC_EXCEPTIONS =
  /\b(sin alcohol|cero alcohol|0\s*%?\s*alcohol|0\.0|no alcohol|para cocinar|sabor\s+a\s+(cerveza|vino|ron|whisky)|dulce\s+de\s+vino)\b/;

const AGE_RESTRICTED_PATTERN =
  /\b(alcohol|alcoholica|alcoholicas|cerveza|cervezas|chela|chelas|gallo|modelo|corona|heineken|stella artois|michelob|brahva|cabro|dorada ice|vino|vinos|tinto|blanco dulce|rosado|espumante|champan|champagne|prosecco|licor|licores|whisky|whiskey|vodka|tequila|ron|zacapa|botran|aguardiente|quetzalteca|ginebra|gin|mezcal|brandy|conac|cognac|sangria|michelada|cigarro|cigarros|cigarrillo|cigarrillos|tabaco|puro|puros|habano|marlboro|pall mall|vape|vapes|vapeador|vapeadores|e-?cig|nicotina|hookah|narguile|shisha)\b/;

export function detectAgeRestrictedProduct(
  fields: Array<string | undefined | null>
): AgeRestrictionDetection {
  const combined = normalizeForModeration(
    fields.filter((f): f is string => Boolean(f && f.trim())).join(' ')
  );
  if (!combined) return { isRestricted: false };

  if (NON_ALCOHOLIC_EXCEPTIONS.test(combined)) {
    return { isRestricted: false };
  }

  const match = combined.match(AGE_RESTRICTED_PATTERN);
  if (match) {
    return {
      isRestricted: true,
      matchedTerm: match[0],
      reason: `Detectamos "${match[0]}". Por protección a menores, se recomienda marcar este producto como Solo mayores de 18 años (+18).`,
    };
  }

  return { isRestricted: false };
}

export function isProductAgeRestricted(product: {
  ageRestriction?: 'all' | '18+';
  name?: string;
  category?: string;
  presentation?: string;
  variantsText?: string;
}): boolean {
  if (product.ageRestriction === '18+') return true;
  if (product.ageRestriction === 'all') {
    return false;
  }
  return detectAgeRestrictedProduct([
    product.name,
    product.category,
    product.presentation,
    product.variantsText,
  ]).isRestricted;
}

export function calculateAgeFromBirthDate(birthDateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDateStr)) return null;
  const [y, m, d] = birthDateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  const birth = new Date(y, m - 1, d);
  if (
    birth.getFullYear() !== y ||
    birth.getMonth() !== m - 1 ||
    birth.getDate() !== d
  ) {
    return null;
  }
  const today = new Date();
  if (birth.getTime() > today.getTime()) return null;
  let age = today.getFullYear() - y;
  const monthDiff = today.getMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) {
    age--;
  }
  if (age < 0 || age > 120) return null;
  return age;
}

