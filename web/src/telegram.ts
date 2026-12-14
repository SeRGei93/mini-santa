interface TelegramWebApp {
  initData?: string;
  initDataUnsafe?: {
    start_param?: string;
  };
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

export function getTg(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramApp(): void {
  const tg = getTg();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    tg.setHeaderColor?.('#071520');
    tg.setBackgroundColor?.('#071520');
  } catch {
    // Ignore outside Telegram
  }
}

export function getTelegramInitData(): string {
  return getTg()?.initData ?? '';
}

export function getInitialRoomCode(): string | null {
  const startParam = getTg()?.initDataUnsafe?.start_param;
  if (startParam && startParam.startsWith('room_')) {
    return startParam.slice(5).trim().toUpperCase();
  }
  const urlParams = new URLSearchParams(window.location.search);
  const queryRoom = urlParams.get('room') ?? urlParams.get('tgWebAppStartParam');
  if (!queryRoom) return null;
  return queryRoom.replace(/^room_/i, '').trim().toUpperCase();
}

export function haptic(type: 'light' | 'medium' | 'heavy' | 'success' | 'error' | 'select'): void {
  const hf = getTg()?.HapticFeedback;
  if (!hf) return;
  try {
    if (type === 'success' || type === 'error') {
      hf.notificationOccurred(type);
    } else if (type === 'select') {
      hf.selectionChanged();
    } else {
      hf.impactOccurred(type);
    }
  } catch {
    // Ignore
  }
}

export function shareInTelegram(url: string, text: string): boolean {
  const tg = getTg();
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(shareUrl);
    return true;
  }
  return false;
}

export function openTelegramBotStart(botUsername: string, startParam: string): void {
  const url = `https://t.me/${botUsername}?start=${encodeURIComponent(startParam)}`;
  const tg = getTg();
  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
