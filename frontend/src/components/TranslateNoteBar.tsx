"use client";

import { useEffect, useState } from "react";
import { Globe, Loader2 } from "lucide-react";
import { translateText } from "@/lib/api";

interface TranslateNoteBarProps {
  sourceText: string;
  showVoiceHonestyNote?: boolean;
}

export function TranslateNoteBar({
  sourceText,
  showVoiceHonestyNote = true,
}: TranslateNoteBarProps) {
  const [lang, setLang] = useState<"en" | "te" | "hi">("en");
  const [translated, setTranslated] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [cachedFlag, setCachedFlag] = useState<boolean | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [cache, setCache] = useState<Record<string, string>>({});

  useEffect(() => {
    setLang("en");
    setTranslated("");
    setCachedFlag(null);
    setErrMsg(null);
  }, [sourceText]);

  async function selectLang(target: "en" | "te" | "hi") {
    setLang(target);
    setErrMsg(null);

    if (target === "en") {
      setTranslated("");
      setCachedFlag(null);
      return;
    }

    const cacheKey = `${target}|${sourceText}`;
    if (cache[cacheKey]) {
      setTranslated(cache[cacheKey]);
      setCachedFlag(true);
      return;
    }

    setLoading(true);
    try {
      const res = await translateText(sourceText, target);
      setTranslated(res.translatedText);
      setCachedFlag(Boolean(res.cached));
      setCache((prev) => ({ ...prev, [cacheKey]: res.translatedText }));
    } catch (err) {
      setErrMsg(
        err instanceof Error ? err.message : "Amazon Translate failed"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Globe className="w-3.5 h-3.5 text-[#C2411F]" />
          <span>Translate Note</span>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-full bg-white border border-[#EAE7E1]">
          {(
            [
              { id: "en", label: "English" },
              { id: "te", label: "తెలుగు" },
              { id: "hi", label: "हिन्दी" },
            ] as const
          ).map((opt) => {
            const active = lang === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={loading}
                onClick={() => selectLang(opt.id)}
                className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C2411F]" />
          Translating with Amazon Translate...
        </div>
      ) : errMsg ? (
        <div className="text-xs text-rose-600">{errMsg}</div>
      ) : (
        <p className="text-sm text-slate-800 leading-relaxed">
          {lang === "en" ? sourceText : translated || sourceText}
        </p>
      )}

      {lang === "te" && showVoiceHonestyNote && (
        <div className="text-[11px] text-slate-500 border-t border-[#EAE7E1] pt-2">
          Live Telugu text via Amazon Translate &middot; Audio brief plays in
          Hindi/English (Amazon Polly has no Telugu voice in{" "}
          <span className="whitespace-nowrap">ap-south-1</span> yet).
          {cachedFlag && " (Cached)"}
        </div>
      )}
    </div>
  );
}
