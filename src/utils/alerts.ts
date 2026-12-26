const SOUND_PREF_KEY = 'kiosko_alerts_sound';
const PUSH_PREF_KEY = 'kiosko_alerts_push';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay block until user interacts
    });
  }
  return sharedAudioCtx;
}

export function isSoundAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setSoundAlertsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage error
  }
}

export function isPushAlertsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(PUSH_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPushAlertsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(PUSH_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage error
  }
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    setPushAlertsEnabled(result === 'granted');
    return result;
  } catch {
    return 'denied';
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(
    gainPeak,
    ctx.currentTime + startOffset + 0.02
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + startOffset + duration
  );
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

/**
 * Bright 3-note ascending chime for merchants receiving a new order.
 */
export function playNewOrderSound(): void {
  if (!isSoundAlertsEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 587.33, 0, 0.16, 0.14); // D5
    playTone(ctx, 783.99, 0.13, 0.16, 0.15); // G5
    playTone(ctx, 1046.5, 0.26, 0.28, 0.16); // C6
  } catch {
    // Audio playback safely ignored
  }
}

/**
 * Soft 2-note notification ping for customers when order status updates.
 */
export function playOrderUpdateSound(): void {
  if (!isSoundAlertsEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    playTone(ctx, 659.25, 0, 0.14, 0.1); // E5
    playTone(ctx, 880, 0.12, 0.22, 0.11); // A5
  } catch {
    // Audio playback safely ignored
  }
}

export interface NotificationOptionsLite {
  url?: string;
  tag?: string;
  urgent?: boolean;
}

function bumpAppBadge(): void {
  try {
    const nav = navigator as Navigator & { setAppBadge?: () => Promise<void> };
    if (typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported badge API
  }
}

export function clearAppBadge(): void {
  try {
    const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
    if (typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  } catch {
    // Ignore unsupported badge API
  }
}

async function getActiveSWRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 2000)),
    ]);
  } catch {
    return null;
  }
}

async function displayNotificationViaSW(
  title: string,
  body: string,
  options?: NotificationOptionsLite
): Promise<boolean> {
  const registration = await getActiveSWRegistration();
  if (!registration || typeof registration.showNotification !== 'function') {
    return false;
  }
  try {
    const isUrgent = Boolean(options?.urgent);
    const notifOptions: NotificationOptions & {
      renotify?: boolean;
      silent?: boolean;
      vibrate?: number[];
      timestamp?: number;
      actions?: Array<{ action: string; title: string }>;
    } = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: options?.tag || `kiosk-${Date.now()}`,
      renotify: true,
      silent: false,
      requireInteraction: isUrgent,
      timestamp: Date.now(),
      vibrate: isUrgent ? [240, 100, 240, 100, 240] : [160, 80, 160],
      actions: [{ action: 'open', title: 'Abrir KioskoGT' }],
      data: { url: options?.url || '/' },
    };
    await registration.showNotification(title, notifOptions);
    bumpAppBadge();
    return true;
  } catch {
    return false;
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  options?: NotificationOptionsLite
): void {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !isPushAlertsEnabled() ||
    Notification.permission !== 'granted'
  ) {
    return;
  }

  void displayNotificationViaSW(title, body, options).then((shownBySW) => {
    if (shownBySW) return;
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: options?.tag || `kiosk-${Date.now()}`,
        requireInteraction: Boolean(options?.urgent),
      });
      bumpAppBadge();
    } catch {
      // Sandboxed iframe or unsupported environment
    }
  });
}

export async function sendTestPushNotification(): Promise<
  'sent' | 'denied' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    const req = await requestBrowserNotificationPermission();
    if (req === 'unsupported') return 'unsupported';
    permission = req;
  }
  if (permission !== 'granted') {
    return 'denied';
  }
  setPushAlertsEnabled(true);
  const title = 'KioskoGT · Notificaciones activas';
  const body =
    'Recibirás avisos flotantes de pedidos y actualizaciones incluso fuera de la app.';
  const shownBySW = await displayNotificationViaSW(title, body, {
    tag: 'kioskogt-test',
    url: '/',
    urgent: true,
  });
  if (!shownBySW) {
    try {
      new Notification(title, {
        body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: 'kioskogt-test',
      });
    } catch {
      return 'unsupported';
    }
  }
  return 'sent';
}

type WakeLockSentinelLike = {
  release: () => Promise<void>;
  released: boolean;
};

let activeWakeLock: WakeLockSentinelLike | null = null;

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
}

export async function setScreenWakeLock(enabled: boolean): Promise<boolean> {
  if (!isWakeLockSupported()) return false;
  try {
    if (!enabled) {
      if (activeWakeLock && !activeWakeLock.released) {
        await activeWakeLock.release();
      }
      activeWakeLock = null;
      return false;
    }
    const nav = navigator as Navigator & {
      wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    activeWakeLock = await nav.wakeLock.request('screen');
    return true;
  } catch {
    return false;
  }
}
