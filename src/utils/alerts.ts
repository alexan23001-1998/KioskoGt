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

export function showBrowserNotification(
  title: string,
  body: string
): void {
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !isPushAlertsEnabled() ||
    Notification.permission !== 'granted'
  ) {
    return;
  }
  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: `kiosk-${Date.now()}`,
    });
  } catch {
    // Sandboxed iframe or unsupported environment
  }
}
