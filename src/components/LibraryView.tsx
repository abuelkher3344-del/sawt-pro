import React, { useRef, useState } from 'react';
import {
  FolderHeart,
  Search,
  Star,
  Play,
  Square,
  Trash2,
  Edit3,
  Download,
  Share2,
  ArrowUpRight,
  Check,
} from 'lucide-react';
import { Language, SavedRecording } from '../types';
import {
  formatTime,
  shareAudioBlob,
  triggerDownload,
} from '../audio/audioEngine';

interface LibraryViewProps {
  lang: Language;
  t: Record<string, string>;
  recordings: SavedRecording[];
  onToggleFavorite: (rec: SavedRecording) => Promise<void>;
  onRename: (rec: SavedRecording, newName: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onLoadInStudio: (rec: SavedRecording) => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  lang,
  t,
  recordings,
  onToggleFavorite,
  onRename,
  onDelete,
  onLoadInStudio,
  notify,
}) => {
  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const stopAudio = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
    setPlayingId(null);
  };

  const togglePlay = (rec: SavedRecording) => {
    if (playingId === rec.id) {
      stopAudio();
      return;
    }
    stopAudio();
    const url = URL.createObjectURL(rec.blob);
    activeUrlRef.current = url;
    const el = new Audio(url);
    audioElRef.current = el;
    el.onended = () => stopAudio();
    el.play().catch(() => stopAudio());
    setPlayingId(rec.id);
  };

  const filtered = recordings.filter((r) => {
    if (favOnly && !r.isFavorite) return false;
    if (query.trim() && !r.name.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-[#1E293B] border border-slate-700/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold text-slate-100 flex items-center gap-2">
            <FolderHeart className="w-5 h-5 text-[#F59E0B]" />
            <span>
              {t.libraryTitle} ({recordings.length})
            </span>
          </h2>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-xl bg-[#0F172A] border border-slate-700 ps-9 pe-3 py-2 text-xs sm:text-sm text-slate-100 outline-none focus:border-[#6366F1]"
              />
            </div>
            <button
              type="button"
              onClick={() => setFavOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                favOnly
                  ? 'bg-amber-500/20 border-[#F59E0B] text-amber-300'
                  : 'bg-[#0F172A] border-slate-700 text-slate-300'
              }`}
            >
              <Star className={`w-4 h-4 ${favOnly ? 'fill-current' : ''}`} />
              <span>{t.favoritesOnly}</span>
            </button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl bg-[#0F172A] border border-slate-700/80 p-10 text-center text-sm text-slate-400">
            {t.libraryEmpty}
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((rec) => (
              <div
                key={rec.id}
                className="rounded-xl bg-[#0F172A] border border-slate-700/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => togglePlay(rec)}
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer ${
                      playingId === rec.id
                        ? 'bg-[#F59E0B] text-slate-950'
                        : 'bg-[#6366F1] hover:bg-indigo-500 text-white'
                    }`}
                  >
                    {playingId === rec.id ? (
                      <Square className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    {editingId === rec.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          className="rounded-lg bg-[#1E293B] border border-[#6366F1] px-2.5 py-1 text-sm text-white outline-none w-full max-w-xs"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (editValue.trim()) {
                              await onRename(rec, editValue.trim());
                            }
                            setEditingId(null);
                          }}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="font-bold text-sm text-slate-100 truncate">
                        {rec.name}
                      </div>
                    )}
                    <div className="text-[11px] text-slate-400 flex flex-wrap gap-2 mt-0.5">
                      <span className="font-mono">{formatTime(rec.duration)}</span>
                      <span>•</span>
                      <span>{new Date(rec.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'en-US')}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    title="Favorite"
                    onClick={() => onToggleFavorite(rec)}
                    className={`p-2 rounded-lg border cursor-pointer ${
                      rec.isFavorite
                        ? 'border-[#F59E0B] bg-amber-500/15 text-[#F59E0B]'
                        : 'border-slate-700 bg-[#1E293B] text-slate-400 hover:text-amber-300'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${rec.isFavorite ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    title={t.loadInStudio}
                    onClick={() => onLoadInStudio(rec)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-indigo-500/40 bg-indigo-500/15 text-indigo-300 text-xs font-bold cursor-pointer"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{t.loadInStudio}</span>
                  </button>

                  <button
                    type="button"
                    title={t.rename}
                    onClick={() => {
                      setEditingId(rec.id);
                      setEditValue(rec.name);
                    }}
                    className="p-2 rounded-lg border border-slate-700 bg-[#1E293B] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    title="Download WAV"
                    onClick={() => {
                      triggerDownload(rec.blob, `${rec.name}.wav`);
                      notify(t.exportedSuccess, 'success');
                    }}
                    className="p-2 rounded-lg border border-slate-700 bg-[#1E293B] text-slate-300 hover:text-white cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    title="Share"
                    onClick={() => shareAudioBlob(rec.blob, `${rec.name}.wav`, rec.name)}
                    className="p-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    title={t.delete}
                    onClick={() => {
                      if (playingId === rec.id) stopAudio();
                      onDelete(rec.id);
                    }}
                    className="p-2 rounded-lg border border-red-500/40 bg-red-500/10 text-red-400 hover:bg-red-500/20 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
