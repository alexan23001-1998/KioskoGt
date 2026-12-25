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
