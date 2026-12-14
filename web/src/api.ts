import { getTelegramInitData } from './telegram';
import type {
  ChatMessage,
  MeResponse,
  RoomChatMessage,
  RoomDetailResponse,
  RoomSummary,
  WishlistData,
} from './types';

const DEV_USER_STORAGE_KEY = 'mini_santa_dev_user_id';

export function getStoredDevUserId(): number {
  const raw = localStorage.getItem(DEV_USER_STORAGE_KEY);
  const num = raw ? Number(raw) : 1001;
  return Number.isFinite(num) && num > 0 ? num : 1001;
}

export function setStoredDevUserId(id: number): void {
  localStorage.setItem(DEV_USER_STORAGE_KEY, String(id));
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const initData = getTelegramInitData();
  if (initData) {
    headers.set('X-Telegram-Init-Data', initData);
  } else {
    headers.set('X-Dev-User-Id', String(getStoredDevUserId()));
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Ошибка запроса (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: () => request<MeResponse>('/api/me'),

  getRooms: () => request<{ rooms: RoomSummary[] }>('/api/rooms'),

  createRoom: (payload: {
    title: string;
    description?: string;
    budget?: string;
    exchangeDate?: string;
    pollDates?: string[];
  }) =>
    request<{ id: string; code: string }>('/api/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  joinRoom: (code: string) =>
    request<{ id: string; code: string }>('/api/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  getRoom: (id: string) => request<RoomDetailResponse>(`/api/rooms/${encodeURIComponent(id)}`),

  updateRoom: (
    roomId: string,
    payload: {
      title?: string;
      description?: string;
      budget?: string;
      exchangeDate?: string;
    }
  ) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteRoom: (roomId: string) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'DELETE',
    }),

  regenerateCode: (roomId: string) =>
    request<{ code: string; inviteUrl: string }>(
      `/api/rooms/${encodeURIComponent(roomId)}/regenerate-code`,
      {
        method: 'POST',
      }
    ),

  transferOwner: (roomId: string, newOwnerId: number) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/transfer-owner`, {
      method: 'POST',
      body: JSON.stringify({ newOwnerId }),
    }),

  updateParticipantWishlist: (roomId: string, userId: number, wishlist: WishlistData) =>
    request<{ ok: boolean }>(
      `/api/rooms/${encodeURIComponent(roomId)}/participants/${userId}/wishlist`,
      {
        method: 'PUT',
        body: JSON.stringify(wishlist),
      }
    ),

  resetDraw: (roomId: string) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/reset-draw`, {
      method: 'POST',
    }),

  removeParticipant: (roomId: string, userId: number) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/participants/${userId}`, {
      method: 'DELETE',
    }),

  saveWishlist: (roomId: string, wishlist: WishlistData) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/wishlist`, {
      method: 'PUT',
      body: JSON.stringify(wishlist),
    }),

  addExclusion: (roomId: string, giverId: number, receiverId: number, mutual: boolean) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/exclusions`, {
      method: 'POST',
      body: JSON.stringify({ giverId, receiverId, mutual }),
    }),

  deleteExclusion: (roomId: string, exclusionId: number) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/exclusions/${exclusionId}`, {
      method: 'DELETE',
    }),

  runDraw: (roomId: string) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/draw`, {
      method: 'POST',
    }),

  markRevealed: (roomId: string) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/reveal`, {
      method: 'POST',
    }),

  getMessages: (roomId: string, channel: 'as-santa' | 'with-santa') =>
    request<{ messages: ChatMessage[] }>(
      `/api/rooms/${encodeURIComponent(roomId)}/chat/${channel}`
    ),

  sendMessage: (roomId: string, channel: 'as-santa' | 'with-santa', body: string) =>
    request<ChatMessage>(`/api/rooms/${encodeURIComponent(roomId)}/chat/${channel}`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  getRoomChat: (roomId: string) =>
    request<{ messages: RoomChatMessage[] }>(
      `/api/rooms/${encodeURIComponent(roomId)}/room-chat`
    ),

  sendRoomChatMessage: (roomId: string, body: string) =>
    request<RoomChatMessage>(`/api/rooms/${encodeURIComponent(roomId)}/room-chat`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  deleteRoomChatMessage: (roomId: string, messageId: number) =>
    request<{ ok: boolean }>(
      `/api/rooms/${encodeURIComponent(roomId)}/room-chat/${messageId}`,
      {
        method: 'DELETE',
      }
    ),

  updateDatePoll: (roomId: string, options: string[]) =>
    request<{ ok: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/date-poll`, {
      method: 'PUT',
      body: JSON.stringify({ options }),
    }),

  toggleDateVote: (roomId: string, optionId: number) =>
    request<{ voted: boolean }>(`/api/rooms/${encodeURIComponent(roomId)}/date-poll/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    }),

  seedDemoParticipants: (roomId: string) =>
    request<{ ok: boolean }>(`/api/dev/rooms/${encodeURIComponent(roomId)}/seed-demo`, {
      method: 'POST',
    }),
};
