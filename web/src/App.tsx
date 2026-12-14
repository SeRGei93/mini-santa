import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api, setStoredDevUserId } from './api';
import { getInitialRoomCode, initTelegramApp } from './telegram';
import type { MeResponse, RoomSummary } from './types';
import { Snowfall } from './components/Snowfall';
import { DevUserBar } from './components/DevUserBar';
import { HomeView } from './components/HomeView';
import { RoomView } from './components/RoomView';

export function App() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const loadBootstrap = useCallback(async (handleDeepLink = false) => {
    setError(null);
    setLoadingRooms(true);
    try {
      const meRes = await api.getMe();
      setMe(meRes);

      if (handleDeepLink) {
        const code = getInitialRoomCode();
        if (code) {
          try {
            const joined = await api.joinRoom(code);
            setActiveRoomId(joined.id);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Не удалось войти по ссылке');
          }
        }
      }

      const roomsRes = await api.getRooms();
      setRooms(roomsRes.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось подключиться к серверу');
    } finally {
      setLoadingRooms(false);
    }
  }, [showToast]);

  useEffect(() => {
    initTelegramApp();
    void loadBootstrap(true);
  }, [loadBootstrap]);

  useEffect(() => {
    const refreshMe = () => {
      if (document.visibilityState === 'visible') {
        void api
          .getMe()
          .then((res) => setMe(res))
          .catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', refreshMe);
    window.addEventListener('focus', refreshMe);
    return () => {
      document.removeEventListener('visibilitychange', refreshMe);
      window.removeEventListener('focus', refreshMe);
    };
  }, []);

  const handleSwitchDevUser = async (userId: number) => {
    setStoredDevUserId(userId);
    await loadBootstrap(false);
  };

  const refreshRooms = async () => {
    const res = await api.getRooms();
    setRooms(res.rooms);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <Snowfall />

      {me?.devMode && (
        <DevUserBar
          devUsers={me.devUsers}
          currentUserId={me.user.id}
          onSwitch={handleSwitchDevUser}
        />
      )}

      <main className="safe-bottom relative z-10 mx-auto max-w-md px-4 pt-4">
        {error ? (
          <div className="glass-card rounded-3xl p-6 text-center">
            <p className="text-sm font-semibold text-[#FF5CA8]">{error}</p>
            <button
              type="button"
              onClick={() => void loadBootstrap(false)}
              className="btn-gold mt-4 rounded-2xl px-5 py-2.5 text-xs"
            >
              Повторить
            </button>
          </div>
        ) : !me ? (
          <div className="py-24 text-center text-sm text-[#E4D9F8]/70">
            ❄️ Загружаем Тайного Санту...
          </div>
        ) : activeRoomId ? (
          <RoomView
            roomId={activeRoomId}
            devMode={me.devMode}
            currentUserId={me.user.id}
            botUsername={me.botUsername}
            botStarted={me.botStarted}
            onBack={() => {
              setActiveRoomId(null);
              void refreshRooms();
            }}
            onToast={showToast}
          />
        ) : (
          <HomeView
            user={me.user}
            rooms={rooms}
            loading={loadingRooms}
            botUsername={me.botUsername}
            botStarted={me.botStarted}
            onSelectRoom={(id) => setActiveRoomId(id)}
            onRefresh={refreshRooms}
            onToast={showToast}
          />
        )}
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="fixed right-4 bottom-5 left-4 z-50 mx-auto max-w-md rounded-2xl border border-[#C95BFF]/40 bg-[#140F20]/95 px-4 py-3 text-center text-xs font-medium text-[#FAF8FF] shadow-[0_12px_32px_-8px_rgba(201,91,255,0.4)] backdrop-blur-md"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
