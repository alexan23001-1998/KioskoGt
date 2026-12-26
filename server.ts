import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface RentalEvalRequest {
  businessName?: string;
  customCategory?: string;
  address?: string;
  businessDetails?: string;
}

interface RentalEvalResult {
  recommendedMonthlyFee: number;
  priceAdjustment: 'baja' | 'base' | 'sube';
  baseReference: string;
  analysis: string;
  factors: string[];
}

const evalCache = new Map<string, RentalEvalResult>();

const SERVER_PROHIBITED_RULES: Array<{ category: string; pattern: RegExp }> = [
  {
    category: 'drogas o sustancias ilícitas',
    pattern:
      /\b(cocaina|cocaine|crack|piedra|heroina|heroin|metanfetamina|meth|fentanilo|fentanyl|extasis|mdma|lsd|tusi|tucibi|marihuana|mariguana|weed|cannabis|hashish|hachis|narcoticos?|estupefacientes?|drogas? ilegales?|venta de drogas?|hongos alucinogenos?|wax thc)\b/,
  },
  {
    category: 'armas, municiones o explosivos',
    pattern:
      /\b(armas? de fuego|pistolas?|revolver(es)?|rifles?|escopetas?|fusil(es)?|subfusil|municion(es)?|cartuchos?|balas?|granadas?|dinamita|explosivos?|polvora ilegal|silenciador(es)?|venta de armas?)\b/,
  },
  {
    category: 'explotación o contenido adulto ilícito',
    pattern:
      /\b(prostitucion|escorts?|prepago(s)?|casa de citas|pornografia|porno|xxx|contenido sexual explicito|trata de personas|explotacion sexual|webcam adulto|onlyfans)\b/,
  },
  {
    category: 'fraude, documentos falsos o artículos robados',
    pattern:
      /\b(billetes? falsos?|dinero falso|clonacion de tarjetas?|tarjetas? clonadas?|carding|phishing|documentos? falsos?|dpi falso|licencia falsa|pasaporte falso|placas? falsas?|articulos? robados?|celulares? robados?|carros? robados?|motos? robadas?|lavado de dinero|esquema piramidal|estafas?|cuentas? robadas?|hackeo|hacking|malware|ransomware|spyware)\b/,
  },
  {
    category: 'apuestas clandestinas, contrabando o fauna protegida',
    pattern:
      /\b(casino clandestino|apuestas? ilegales?|rifas? ilegales?|contrabando|mercaderia ilegal|animales? exoticos? ilegales?|especies? protegidas?|trafico de fauna|veneno ilegal)\b/,
  },
];

function checkServerProhibitedBusiness(fields: string[]): string | null {
  const normalized = fields
    .join(' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return null;
  for (const rule of SERVER_PROHIBITED_RULES) {
    if (rule.pattern.test(normalized)) {
      return `Por seguridad de todos, KioskoGT no permite negocios relacionados con ${rule.category}.`;
    }
  }
  return null;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '512kb' }));

  app.post('/api/evaluate-rental', async (req, res) => {
    const body = (req.body || {}) as RentalEvalRequest;
    const customCategory = String(body.customCategory || '').trim();
    const businessName = String(body.businessName || '').trim();
    const address = String(body.address || '').trim();
    const businessDetails = String(body.businessDetails || '').trim();

    if (customCategory.length < 2) {
      res.status(400).json({
        error: 'Debes indicar el rubro del negocio para evaluar el costo de alquiler.',
      });
      return;
    }

    const prohibitedError = checkServerProhibitedBusiness([
      customCategory,
      businessName,
      businessDetails,
    ]);
    if (prohibitedError) {
      res.status(400).json({
        error: prohibitedError,
        blocked: true,
      });
      return;
    }

    const cacheKey = `${customCategory.toLowerCase()}|${businessName.toLowerCase()}|${businessDetails.toLowerCase()}|${address.toLowerCase()}`;
    const cached = evalCache.get(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error:
          'No se encontró GEMINI_API_KEY en el servidor. Configura la clave en Settings > Secrets.',
      });
      return;
    }

    const prompt = [
      `Negocio: "${customCategory}"${businessName ? ` (${businessName})` : ''}`,
      address ? `Zona: ${address}` : '',
      businessDetails ? `Detalles: ${businessDetails}` : '',
      `Bases KioskoGT: Micro negocios Q75/mes (Impulso Q50/mes primeros 3 meses o Q20/semana), Tienda Q300, Abarrotería Q500, Distribuidora Q700.`,
      `Regla de seguridad: Si el negocio es ilícito, ilegal en Guatemala, engañoso o vende drogas, armas, explosivos, artículos robados, documentos falsos, estafas, contrabando, apuestas clandestinas, fauna protegida o contenido sexual/adulto ilícito, responde allowed=false con un rejectionReason claro en español.`,
      `Si es legal, responde allowed=true, rejectionReason="", y fija alquiler mensual justo en Q (150-1400, múltiplo de 10): baja (<300) si es micro/bajo margen, base (300-450) si es comercio estándar, sube (>450) si es alto volumen/ticket/especializado.`,
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: prompt,
        system_instruction:
          'Analista de cumplimiento legal y precios de KioskoGT Guatemala. Primero evalúa si el negocio es legal y seguro; rechaza (allowed: false) cualquier actividad ilícita, ilegal o peligrosa. Si es legal (allowed: true), fija recommendedMonthlyFee (entero múltiplo de 10 entre 150 y 1400), analysis (máximo 2 oraciones cortas) y factors (3 puntos breves). Responde siempre en español breve.',
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              allowed: {
                type: 'boolean',
              },
              rejectionReason: {
                type: 'string',
              },
              recommendedMonthlyFee: {
                type: 'integer',
              },
              priceAdjustment: {
                type: 'string',
                enum: ['baja', 'base', 'sube'],
              },
              baseReference: {
                type: 'string',
              },
              analysis: {
                type: 'string',
              },
              factors: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: [
              'allowed',
              'rejectionReason',
              'recommendedMonthlyFee',
              'priceAdjustment',
              'baseReference',
              'analysis',
              'factors',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'La IA no devolvió una evaluación válida. Intenta de nuevo.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as RentalEvalResult & {
        allowed?: boolean;
        rejectionReason?: string;
      };
      if (parsed.allowed === false) {
        res.status(400).json({
          error:
            String(parsed.rejectionReason || '').trim() ||
            'Por seguridad de todos, KioskoGT no permite negocios ilícitos o no legales.',
          blocked: true,
        });
        return;
      }

      const clampedFee = Math.max(
        150,
        Math.min(1400, Math.round((Number(parsed.recommendedMonthlyFee) || 300) / 10) * 10)
      );
      const adjustment: 'baja' | 'base' | 'sube' =
        clampedFee < 300 ? 'baja' : clampedFee > 450 ? 'sube' : 'base';

      const result: RentalEvalResult = {
        recommendedMonthlyFee: clampedFee,
        priceAdjustment: adjustment,
        baseReference: String(
          parsed.baseReference || 'Comparado con tarifas base de KioskoGT'
        ).slice(0, 120),
        analysis: String(parsed.analysis || '').slice(0, 450),
        factors: Array.isArray(parsed.factors)
          ? parsed.factors.slice(0, 3).map((f) => String(f).slice(0, 100))
          : [],
      };

      if (evalCache.size >= 200) {
        const firstKey = evalCache.keys().next().value;
        if (firstKey) evalCache.delete(firstKey);
      }
      evalCache.set(cacheKey, result);

      res.json(result);
    } catch (error) {
      console.error('Gemini evaluate-rental error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Error al consultar el evaluador de alquileres con IA.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/verify-zigi-payment', async (req, res) => {
    const body = (req.body || {}) as {
      receiptDataUrl?: string;
      expectedAmount?: number;
      enteredReference?: string;
      stallNumber?: number;
      paymentKind?: 'initial_rental' | 'monthly_renewal';
    };

    const receiptDataUrl = String(body.receiptDataUrl || '').trim();
    const expectedAmount = Number(body.expectedAmount);
    const enteredReference = String(body.enteredReference || '').trim();
    const stallNumber = Number(body.stallNumber) || 0;
    const paymentKind =
      body.paymentKind === 'monthly_renewal' ? 'monthly_renewal' : 'initial_rental';

    const dataUrlMatch = receiptDataUrl.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/
    );

    if (!dataUrlMatch) {
      res.status(400).json({
        error:
          'Debes subir una captura de pantalla válida (JPG, PNG o WebP) del comprobante Zigi.',
      });
      return;
    }

    if (!Number.isFinite(expectedAmount) || expectedAmount < 20 || expectedAmount > 10000) {
      res.status(400).json({
        error: 'El monto esperado del pago no es válido.',
      });
      return;
    }

    if (enteredReference.length < 2 || enteredReference.length > 80) {
      res.status(400).json({
        error: 'Ingresa un número de referencia o boleta Zigi válido.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error:
          'No se encontró GEMINI_API_KEY en el servidor para verificar comprobantes Zigi.',
      });
      return;
    }

    const mimeType =
      dataUrlMatch[1] === 'image/jpg' ? 'image/jpeg' : dataUrlMatch[1];
    const base64Data = dataUrlMatch[2];

    const prompt = [
      `Audita esta imagen para KioskoGT Guatemala (${paymentKind === 'monthly_renewal' ? 'renovación mensual' : 'alquiler inicial'}, Casilla #${stallNumber || '?'}).`,
      `Datos esperados: Monto exacto Q${expectedAmount.toFixed(2)} (Quetzales), Destinatario oficial esperado: "KioskoGt" (o alias Zigi KioskoGT / +502 5555-0199), Referencia ingresada por usuario: "${enteredReference}".`,
      `Evalúa estrictamente:`,
      `1. isPaymentReceipt: true SOLO si es un comprobante real de transferencia o pago realizado (ej. Zigi, Banco Industrial o transferencia bancaria guatemalteca). Si es el código QR estático para pagar, una foto normal, captura de un formulario sin enviar o imagen borrosa/ilegible -> false.`,
      `2. isSuccessfulTransfer: true si indica transacción completada/exitosa ("¡Listo!", "Transferencia exitosa", "Pago exitoso", "Comprobante", "Realizado"). Si dice fallido, rechazado, cancelado o pendiente de confirmar -> false.`,
      `3. detectedAmount: número exacto en Quetzales que figura en el comprobante (ej. 300 o 300.00), o 0 si no se lee o está en otra moneda.`,
      `4. detectedRecipient: texto del destinatario visible en la captura (o "" si no aparece).`,
      `5. recipientMatches: true si coincide con KioskoGt / Kiosko GT (o si el recorte del comprobante no muestra destinatario), false si claramente muestra otro nombre/comercio distinto a KioskoGt.`,
      `6. detectedReference: código de referencia, boleta o autorización visible en la imagen (o "" si no hay ninguno visible).`,
      `7. referenceMatches: true si detectedReference coincide con "${enteredReference}" (ignorando guiones, espacios, mayúsculas o prefijo ZG), o si no hay código visible en la captura; false si en la imagen aparece otro número de referencia diferente al ingresado.`,
      `8. summaryReason: explicación breve y clara en español (1 oración).`,
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        system_instruction:
          'Auditor antifraude de pagos Zigi Guatemala para KioskoGT. Nunca apruebes imágenes que no sean comprobantes reales ni montos distintos al esperado.',
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isPaymentReceipt: { type: 'boolean' },
              isSuccessfulTransfer: { type: 'boolean' },
              detectedAmount: { type: 'number' },
              detectedRecipient: { type: 'string' },
              recipientMatches: { type: 'boolean' },
              detectedReference: { type: 'string' },
              referenceMatches: { type: 'boolean' },
              summaryReason: { type: 'string' },
            },
            required: [
              'isPaymentReceipt',
              'isSuccessfulTransfer',
              'detectedAmount',
              'detectedRecipient',
              'recipientMatches',
              'detectedReference',
              'referenceMatches',
              'summaryReason',
            ],
          },
        },
      });

      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({
          error: 'No se pudo analizar la captura del comprobante Zigi.',
        });
        return;
      }

      const parsed = JSON.parse(rawJson) as {
        isPaymentReceipt: boolean;
        isSuccessfulTransfer: boolean;
        detectedAmount: number;
        detectedRecipient: string;
        recipientMatches: boolean;
        detectedReference: string;
        referenceMatches: boolean;
        summaryReason: string;
      };

      const detectedAmount = Number(parsed.detectedAmount) || 0;
      const amountDiff = Math.abs(detectedAmount - expectedAmount);
      const amountMatches = detectedAmount > 0 && amountDiff <= 1;

      let isValid = true;
      let reason = 'Comprobante Zigi verificado correctamente.';

      if (!parsed.isPaymentReceipt) {
        isValid = false;
        reason =
          'La imagen adjuntada no corresponde a un comprobante de pago Zigi válido. Sube la captura de tu transferencia completada.';
      } else if (!parsed.isSuccessfulTransfer) {
        isValid = false;
        reason =
          'El comprobante no muestra una transferencia completada o exitosa. Verifica que el pago haya finalizado en Zigi.';
      } else if (!amountMatches) {
        isValid = false;
        reason =
          detectedAmount > 0
            ? `El monto del comprobante (Q${detectedAmount.toFixed(2)}) no coincide con el total exacto requerido de Q${expectedAmount.toFixed(2)}.`
            : `No se pudo leer con claridad el monto exacto de Q${expectedAmount.toFixed(2)} en la captura.`;
      } else if (!parsed.recipientMatches) {
        isValid = false;
        reason = `El destinatario mostrado (${parsed.detectedRecipient || 'otro'}) no coincide con la cuenta oficial KioskoGt.`;
      } else if (!parsed.referenceMatches) {
        isValid = false;
        reason = `El número de referencia ingresado (${enteredReference}) no coincide con la boleta visible en el comprobante (${parsed.detectedReference || 'distinta'}).`;
      } else if (parsed.summaryReason) {
        reason = String(parsed.summaryReason).slice(0, 220);
      }

      res.json({
        isValid,
        reason,
        detectedAmount,
        detectedRecipient: String(parsed.detectedRecipient || '').slice(0, 100),
        detectedReference: String(parsed.detectedReference || '').slice(0, 80),
      });
    } catch (error) {
      console.error('Gemini verify-zigi-payment error:', error);
      const msg =
        error instanceof Error
          ? error.message
          : 'Error al verificar el comprobante Zigi en el servidor.';
      res.status(500).json({ error: msg });
    }
  });

  const sendStaticPublicHtml = (res: express.Response, fileName: string) => {
    const prodPath = path.resolve(process.cwd(), 'dist', fileName);
    const devPath = path.resolve(process.cwd(), 'public', fileName);
    const target = fs.existsSync(prodPath) ? prodPath : devPath;
    if (fs.existsSync(target)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.sendFile(target);
      return;
    }
    res.status(404).send('Documento no encontrado');
  };

  app.get(['/politica-de-privacidad', '/privacidad'], (_req, res) => {
    sendStaticPublicHtml(res, 'politica-de-privacidad.html');
  });

  app.get(['/eliminacion-de-cuenta', '/eliminar-cuenta'], (_req, res) => {
    sendStaticPublicHtml(res, 'eliminacion-de-cuenta.html');
  });

  app.get('/.well-known/assetlinks.json', (_req, res) => {
    const prodPath = path.resolve(
      process.cwd(),
      'dist',
      '.well-known',
      'assetlinks.json'
    );
    const devPath = path.resolve(
      process.cwd(),
      'public',
      '.well-known',
      'assetlinks.json'
    );
    const target = fs.existsSync(prodPath) ? prodPath : devPath;
    if (fs.existsSync(target)) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.sendFile(target);
      return;
    }
    res.status(404).json({ error: 'assetlinks.json no encontrado' });
  });

  app.get(['/manifest.webmanifest', '/manifest.json'], (_req, res) => {
    const prodPath = path.resolve(process.cwd(), 'dist', 'manifest.webmanifest');
    const devPath = path.resolve(process.cwd(), 'public', 'manifest.webmanifest');
    const target = fs.existsSync(prodPath) ? prodPath : devPath;
    if (fs.existsSync(target)) {
      res.setHeader(
        'Content-Type',
        'application/manifest+json; charset=utf-8'
      );
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.sendFile(target);
      return;
    }
    res.status(404).json({ error: 'manifest.webmanifest no encontrado' });
  });

  app.get('/sw-push.js', (_req, res) => {
    const prodPath = path.resolve(process.cwd(), 'dist', 'sw-push.js');
    const devPath = path.resolve(process.cwd(), 'public', 'sw-push.js');
    const target = fs.existsSync(prodPath) ? prodPath : devPath;
    if (fs.existsSync(target)) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Service-Worker-Allowed', '/');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(target);
      return;
    }
    res.status(404).send('// sw-push.js no encontrado');
  });

  app.use(
    ['/screenshots', '/pwa-192x192.png', '/pwa-512x512.png', '/pwa-maskable-512x512.png', '/apple-touch-icon.png', '/icon.svg'],
    (_req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      next();
    }
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        port: PORT,
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KioskoGT server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
