export interface PrivacyPolicySection {
  id: string;
  title: string;
  paragraphs?: string[];
  bullets?: string[];
}

export const PRIVACY_POLICY_META = {
  appName: 'KioskoGT',
  developerName: 'KioskoGT (Administrador responsable)',
  contactEmail: 'alexan23001@gmail.com',
  country: 'Guatemala',
  effectiveDate: '24 de diciembre de 2026',
  lastUpdated: '24 de diciembre de 2026',
  privacyUrlPath: '/politica-de-privacidad',
  deletionUrlPath: '/eliminacion-de-cuenta',
};

export const PRIVACY_POLICY_SECTIONS: PrivacyPolicySection[] = [
  {
    id: 'responsable',
    title: '1. Información general y responsable',
    paragraphs: [
      'Esta Política de Privacidad describe cómo KioskoGT (“la Aplicación” o “el Servicio”) recopila, utiliza, almacena, protege y comparte la información personal de las personas que utilizan nuestra plataforma de comercio local, ya sea como clientes compradores, dueños de casillas o personal autorizado de un comercio.',
      'Responsable del tratamiento de datos: KioskoGT, operado desde Guatemala. Correo de contacto para privacidad, soporte y solicitudes sobre datos personales: alexan23001@gmail.com.',
    ],
  },
  {
    id: 'datos-recopilados',
    title: '2. Datos que recopilamos',
    paragraphs: [
      'Recopilamos únicamente la información necesaria para operar la plataforma de manera segura y funcional:',
    ],
    bullets: [
      'Datos de cuenta e identificación (Google Sign-In): nombre visible, dirección de correo electrónico, foto de perfil y un identificador único de usuario (UID).',
      'Datos de contacto y entrega: número de teléfono o WhatsApp (opcional/editable en perfil y requerido al realizar pedidos) y dirección física de entrega proporcionada por el cliente.',
      'Ubicación aproximada y precisa (GPS en primer plano): solo cuando el cliente comparte voluntariamente su pin de ubicación en el pedido o cuando el repartidor activa el seguimiento en vivo durante una entrega. No recopilamos ubicación en segundo plano.',
      'Información de pedidos y transacciones: productos seleccionados, variantes, cantidades, precios, descuentos/cupones, modalidad (envío o retiro en local), notas del pedido, método de pago elegido, número de referencia bancaria o Zigi/Fri e imagen del comprobante de pago si el usuario la adjunta.',
      'Comunicaciones y contenido generado por el usuario: mensajes del chat entre cliente y negocio/repartidor, calificaciones y reseñas sobre pedidos entregados, y solicitudes enviadas a soporte.',
      'Datos de comercios (para dueños de casilla e inquilinos): nombre del negocio, rubro, zona pública, horarios, tarifas de envío, zonas de cobertura, métodos de pago, códigos QR de cobro, datos bancarios publicados para recibir transferencias, catálogo de productos, inventario, gastos y cierres de caja, promociones, registros de auditoría interna y datos privados de contacto del encargado.',
      'Seguridad interna de casillas: hashes criptográficos de PIN de dueño y empleados (nunca almacenamos el PIN en texto plano).',
      'Imágenes cargadas desde la galería o cámara: fotos de productos, logos, códigos QR y comprobantes de pago. Se optimizan automáticamente en formato compacto (WebP o JPEG) en el dispositivo antes de enviarse.',
      'Preferencias locales y notificaciones: configuraciones de alertas sonoras y notificaciones del navegador/dispositivo guardadas localmente (localStorage / sessionStorage).',
    ],
  },
  {
    id: 'uso-datos',
    title: '3. Cómo utilizamos la información',
    bullets: [
      'Autenticar usuarios y gestionar cuentas, roles y permisos dentro de KioskoGT.',
      'Procesar pedidos, mostrar existencias, calcular descuentos/cupones y emitir tickets o recibos.',
      'Permitir la coordinación de entregas a domicilio, el cálculo estimado de tiempo de llegada (ETA) en mapa y el chat en tiempo real del pedido.',
      'Verificar comprobantes de pago de alquileres de casillas y permitir a los comercios revisar comprobantes de sus pedidos.',
      'Enviar alertas y recordatorios operativos dentro de la aplicación (estados de pedido, vencimientos de renta y revisiones de inventario).',
      'Atender consultas de soporte, prevenir fraudes o abusos y mejorar la estabilidad y seguridad del servicio.',
    ],
  },
  {
    id: 'permisos',
    title: '4. Permisos del dispositivo',
    paragraphs: [
      'KioskoGT solicita permisos únicamente cuando activas una función que los necesita:',
    ],
    bullets: [
      'Ubicación (precisa/aproximada): se usa solo mientras la app está abierta (en primer plano) para fijar tu punto de entrega o mostrar la ubicación del repartidor al cliente. Puedes denegar o revocar este permiso en cualquier momento desde los ajustes de tu dispositivo.',
      'Fotos / Galería / Cámara: se utiliza exclusivamente para que subas comprobantes de pago, logos de tu negocio, códigos QR o fotos de productos.',
      'Notificaciones: se usa de forma opcional para avisarte sobre nuevos pedidos o cambios de estado. Puedes desactivarlas en cualquier momento.',
    ],
  },
  {
    id: 'compartir-datos',
    title: '5. Con quién compartimos los datos',
    paragraphs: [
      'No vendemos ni alquilamos tu información personal a terceros. Compartimos datos únicamente en los siguientes casos necesarios para prestar el servicio:',
    ],
    bullets: [
      'Entre cliente y comercio/repartidor: cuando realizas un pedido, tu nombre, teléfono, dirección, ubicación compartida (si la activaste), notas, comprobante de pago y mensajes del chat se comparten únicamente con el negocio correspondiente para completar la entrega.',
      'Google Firebase (Authentication y Cloud Firestore): proveedor de infraestructura en la nube para autenticación segura, base de datos y almacenamiento protegido mediante reglas de acceso.',
      'OpenStreetMap / Leaflet: se cargan mosaicos de mapas para visualizar ubicaciones de entrega sin compartir tu nombre ni teléfono con dichos servidores.',
      'Análisis automatizado de solicitudes de alquiler y comprobantes Zigi de renta: cuando un usuario solicita alquilar o renovar una casilla, los datos del rubro o la imagen del comprobante Zigi enviados se procesan de forma temporal mediante un servicio de inteligencia artificial en el servidor para evaluar la tarifa sugerida o verificar autenticidad del pago. No se almacenan con fines de publicidad ni entrenamiento externo.',
      'Obligaciones legales: cuando sea requerido por autoridad competente o para proteger la seguridad de los usuarios y la plataforma.',
    ],
  },
  {
    id: 'publicidad-terceros',
    title: '6. Publicidad y seguimiento',
    paragraphs: [
      'KioskoGT no incluye publicidad de terceros, no utiliza identificadores publicitarios para perfilar usuarios y no vende datos personales a anunciantes.',
    ],
  },
  {
    id: 'seguridad',
    title: '7. Seguridad de los datos',
    paragraphs: [
      'Implementamos medidas técnicas y organizativas razonables para proteger tu información:',
    ],
    bullets: [
      'Cifrado en tránsito mediante HTTPS/TLS en todas las comunicaciones con la plataforma y Firebase.',
      'Control de acceso basado en autenticación de Google y reglas de seguridad en Cloud Firestore.',
      'Aislamiento de datos privados de contacto y PIN cifrados mediante hash criptográfico.',
      'Compresión y optimización automática de imágenes antes de su almacenamiento.',
    ],
  },
  {
    id: 'retencion-eliminacion',
    title: '8. Conservación y eliminación de datos y cuenta',
    paragraphs: [
      'Conservamos tu información mientras mantengas tu cuenta activa o sea necesario para cumplir obligaciones operativas, contables o de resolución de disputas (como historial de pedidos o auditoría interna de un comercio).',
      'Derecho a eliminar tu cuenta y datos: puedes solicitar la eliminación permanente de tu cuenta y de tus datos personales en cualquier momento enviando un correo a alexan23001@gmail.com con el asunto “Solicitud de eliminación de cuenta - KioskoGT” desde el correo asociado a tu cuenta de Google, o mediante un ticket en la sección Soporte dentro de la app.',
      'Al confirmar la solicitud, eliminaremos tu perfil de usuario, teléfono, tickets de soporte y datos personales asociados en un plazo máximo de 30 días calendario. Ciertos registros mínimos de transacciones ya ejecutadas o de auditoría comercial podrán conservarse anonimizados o solo por el tiempo legalmente exigido.',
    ],
  },
  {
    id: 'menores',
    title: '9. Privacidad de menores de edad',
    paragraphs: [
      'KioskoGT no está dirigida a menores de 13 años y no recopilamos intencionalmente información personal de menores de dicha edad. Si eres padre, madre o tutor y crees que un menor nos ha proporcionado datos personales, contáctanos en alexan23001@gmail.com para proceder con su eliminación inmediata.',
    ],
  },
  {
    id: 'derechos-cambios',
    title: '10. Derechos del usuario y cambios a esta política',
    paragraphs: [
      'Puedes acceder y actualizar tu nombre visible y número de teléfono desde la sección Perfil, así como revocar permisos de ubicación, fotos o notificaciones desde tu dispositivo.',
      'Podemos actualizar esta Política de Privacidad para reflejar mejoras en KioskoGT o cambios regulatorios. Cuando realicemos cambios relevantes, actualizaremos la fecha de “Última actualización” publicada en esta página y dentro de la aplicación.',
      'Si tienes dudas sobre esta política o el manejo de tus datos, escríbenos a alexan23001@gmail.com.',
    ],
  },
];
