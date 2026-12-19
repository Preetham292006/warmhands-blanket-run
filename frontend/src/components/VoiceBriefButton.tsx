"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Volume2, Square } from "lucide-react";
import { synthesizeVoiceBrief, translateText } from "@/lib/api";

interface VoiceBriefButtonProps {
  textEn: string;
  textHi?: string;
  compact?: boolean;
  label?: string;
}

export function VoiceBriefButton({
  textEn,
  textHi,
  compact = false,
  label,
}: VoiceBriefButtonProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [loadingLang, setLoadingLang] = useState<"hi" | "en" | null>(null);
  const [playingLang, setPlayingLang] = useState<"hi" | "en" | null>(null);
  const [lastCached, setLastCached] = useState<boolean | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingLang(null);
  }

  async function handlePlay(lang: "hi" | "en") {
    if (playingLang === lang) {
      stopPlayback();
      return;
    }
    stopPlayback();
    setErrMsg(null);
    setLoadingLang(lang);

    try {
      let spokenText = lang === "hi" && textHi ? textHi : textEn;
      if (lang === "hi" && !textHi && textEn.trim()) {
        const tr = await translateText(textEn.slice(0, 320), "hi");
        spokenText = tr.translatedText || textEn;
      }

      const res = await synthesizeVoiceBrief(spokenText.slice(0, 340), lang);
      if (!res.supported || !res.audioBase64) {
        setErrMsg(res.message || "Audio not available.");
        return;
      }

      setLastCached(Boolean(res.cached));
      const audio = new Audio(`data:audio/mpeg;base64,${res.audioBase64}`);
      audioRef.current = audio;
      setPlayingLang(lang);

      audio.onended = () => {
        setPlayingLang(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingLang(null);
        setErrMsg("Audio playback failed in browser.");
      };
      await audio.play();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Voice synthesis failed");
      setPlayingLang(null);
    } finally {
      setLoadingLang(null);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {label && (
          <span className="text-xs font-semibold text-slate-700 mr-1">
            {label}
          </span>
        )}

        {(["hi", "en"] as const).map((lang) => {
          const isPlaying = playingLang === lang;
          const isLoading = loadingLang === lang;
          return (
            <button
              key={lang}
              type="button"
              disabled={loadingLang !== null}
              onClick={() => handlePlay(lang)}
              className={`min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-semibold transition-colors disabled:opacity-60 ${
                isPlaying
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white hover:bg-slate-50 text-slate-800 border-[#EAE7E1]"
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2411F]" />
              ) : isPlaying ? (
                <Square className="w-3 h-3 fill-current text-emerald-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-[#C2411F]" />
              )}

              <span>
                {isPlaying
                  ? `Stop (${lang.toUpperCase()})`
                  : `Listen (${lang.toUpperCase()})`}
              </span>

              {isPlaying && (
                <span
                  aria-hidden="true"
                  className="inline-flex items-end gap-0.5 h-3"
                >
                  <span className="w-0.5 h-2 bg-emerald-400 animate-pulse rounded-full" />
                  <span className="w-0.5 h-3 bg-emerald-400 animate-bounce rounded-full" />
                  <span className="w-0.5 h-1.5 bg-emerald-400 animate-pulse rounded-full" />
                </span>
              )}
            </button>
          );
        })}

        {lastCached !== null && (
          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold">
            {lastCached ? "S3 Cached" : "Fresh Neural MP3"}
          </span>
        )}
      </div>

      {!compact && (
        <div className="text-[11px] text-slate-500">
          Polly Neural &middot; Kajal &middot;{" "}
          <span className="whitespace-nowrap">ap-south-1</span>
        </div>
      )}

      {errMsg && <div className="text-xs text-rose-600">{errMsg}</div>}
    </div>
  );
}
