"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  Flame,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import ClickSpark, { type ClickSparkHandle } from "@/components/fx/ClickSpark";
import { VoiceBriefButton } from "@/components/VoiceBriefButton";
import { TranslateNoteBar } from "@/components/TranslateNoteBar";
import { confirmHandoff, fetchHandoff, HandoffInfo } from "@/lib/api";

type Lang = "en" | "te" | "hi";

const COPY: Record<
  Lang,
  {
    title: string;
    subtitlePrefix: string;
    introLine: string;
    shelterLabel: string;
    wardenLabel: string;
    routeLabel: string;
    volunteerLabel: string;
    itemsLabel: string;
    statusLabel: string;
    noteLabel: string;
    notePlaceholder: string;
    confirmBtn: string;
    confirmingBtn: string;
    confirmedHeadline: string;
    confirmedSub: string;
    invalidTitle: string;
    invalidMsg: string;
    backLink: string;
  }
> = {
  en: {
    title: "Shelter Warden Delivery Handoff",
    subtitlePrefix: "Verified batch confirmation",
    introLine:
      "No app install needed — tap Confirm Delivery below to notify the team live.",
    shelterLabel: "Destination Shelter",
    wardenLabel: "Shelter Warden",
    routeLabel: "Delivery Route",
    volunteerLabel: "Volunteer Carrier",
    itemsLabel: "Blankets & Jackets",
    statusLabel: "Current Stage",
    noteLabel: "Warden Inspection Note (Optional)",
    notePlaceholder: "All warm items received dry & clean",
    confirmBtn: "Confirm Delivery",
    confirmingBtn: "Confirming delivery...",
    confirmedHeadline: "Thank you — the team has been notified live!",
    confirmedSub: "Delivery confirmed & locked into the audit ledger.",
    invalidTitle: "Invalid or expired QR link",
    invalidMsg: "Missing or invalid HMAC-SHA256 handoff token.",
    backLink: "Back to WarmHands",
  },
  te: {
    title: "షెల్టర్ వార్డెన్ డెలివరీ నిర్ధారణ",
    subtitlePrefix: "ధృవీకరించబడిన బ్యాచ్ నిర్ధారణ",
    introLine:
      "యాప్ ఇన్‌స్టాల్ అవసరం లేదు — లైవ్ నోటిఫికేషన్ కోసం క్రింద ఉన్న బటన్ నొక్కండి.",
    shelterLabel: "గమ్యస్థాన షెల్టర్",
    wardenLabel: "షెల్టర్ వార్డెన్",
    routeLabel: "రవాణా మార్గం",
    volunteerLabel: "వాలంటీర్ పేరు",
    itemsLabel: "దుప్పట్లు & జాకెట్లు",
    statusLabel: "ప్రస్తుత దశ",
    noteLabel: "వార్డెన్ తనిఖీ గమనిక (ఐచ్ఛికం)",
    notePlaceholder: "అన్నీ శుభ్రంగా అందినవి",
    confirmBtn: "డెలివరీ నిర్ధారించండి",
    confirmingBtn: "నమోదు అవుతోంది...",
    confirmedHeadline: "ధన్యవాదాలు — బృందానికి లైవ్‌లో సమాచారం అందింది!",
    confirmedSub: "డెలివరీ నిర్ధారించబడింది మరియు ఆడిట్ లాగ్ చేయబడింది.",
    invalidTitle: "చెల్లని QR లింక్",
    invalidMsg: "చెల్లని లేదా లోపభూయిష్టమైన HMAC-SHA256 హ్యాండ్‌ఆఫ్ టోకెన్.",
    backLink: "WarmHands కు తిరిగి వెళ్ళండి",
  },
  hi: {
    title: "शेल्टर वार्डन डिलीवरी पुष्टि",
    subtitlePrefix: "सत्यापित बैच पुष्टि",
    introLine:
      "किसी ऐप की जरूरत नहीं — टीम को लाइव सूचित करने के लिए नीचे Confirm Delivery दबाएं।",
    shelterLabel: "गंतव्य आश्रय स्थल",
    wardenLabel: "शेल्टर वार्डन",
    routeLabel: "डिस्पैच मार्ग",
    volunteerLabel: "स्वयंसेवक का नाम",
    itemsLabel: "कंबल और जैकेट",
    statusLabel: "वर्तमान चरण",
    noteLabel: "वार्डन निरीक्षण टिप्पणी (वैकल्पिक)",
    notePlaceholder: "सभी कपड़े साफ एवं सुरक्षित प्राप्त",
    confirmBtn: "डिलीवरी की पुष्टि करें",
    confirmingBtn: "पुष्टि दर्ज हो रही है...",
    confirmedHeadline: "धन्यवाद — टीम को लाइव सूचित कर दिया गया है!",
    confirmedSub: "डिलीवरी की पुष्टि हो गई और रिकॉर्ड सुरक्षित दर्ज हो गया।",
    invalidTitle: "अमान्य QR लिंक",
    invalidMsg: "अमान्य या छेड़छाड़ किया गया HMAC-SHA256 हैंडऑफ़ टोकन।",
    backLink: "WarmHands पर वापस जाएं",
  },
};

function HandoffContent() {
  const searchParams = useSearchParams();
  const dispatchId = searchParams.get("id") || "";
  const token = searchParams.get("token") || "";
  const sparkRef = useRef<ClickSparkHandle | null>(null);

  const [lang, setLang] = useState<Lang>("en");
  const [loading, setLoading] = useState(true);
  const [handoff, setHandoff] = useState<HandoffInfo | null>(null);
  const [wardenNote, setWardenNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justConfirmed, setJustConfirmed] = useState(false);

  const t = COPY[lang];

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!dispatchId || !token) {
        setError(COPY.en.invalidMsg);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await fetchHandoff(dispatchId, token);
        if (cancelled) return;
        if (!res.ok || !res.data) {
          setError(res.message || COPY.en.invalidMsg);
        } else {
          setHandoff(res.data);
          if (res.data.status === "DELIVERED") {
            setJustConfirmed(true);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : COPY.en.invalidMsg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [dispatchId, token]);

  async function handleConfirm() {
    if (!dispatchId || !token) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await confirmHandoff({
        dispatchId,
        token,
        wardenNote: wardenNote.trim() || t.notePlaceholder,
        conditionOk: true,
        lang,
      });
      if (!res.ok) {
        setError(res.message || t.invalidMsg);
      } else {
        setJustConfirmed(true);
        setHandoff((prev) =>
          prev
            ? {
                ...prev,
                status: "DELIVERED",
                stage: 4,
              }
            : prev
        );
        setTimeout(() => sparkRef.current?.spark(), 120);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirmation failed");
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-slate-900 py-8 px-4 sm:py-12">
      <div className="max-w-lg mx-auto space-y-5">
        {/* Top Brand + Language Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-900"
          >
            <span className="w-8 h-8 rounded-xl bg-[#D94E28] text-white flex items-center justify-center shadow-sm">
              <Flame className="w-4 h-4" />
            </span>
            <span className="font-display tracking-tight">WarmHands</span>
          </Link>

          <div className="inline-flex items-center p-1 rounded-full bg-white border border-[#EAE7E1] shadow-sm">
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
                  onClick={() => setLang(opt.id)}
                  className={`relative min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    active ? "text-white" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="handoff-lang-pill"
                      transition={{
                        type: "spring",
                        stiffness: 380,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-full bg-slate-900"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Mobile Card wrapped in ClickSpark */}
        <ClickSpark
          ref={sparkRef}
          sparkColor={["#10B981", "#34D399", "#F59E0B"]}
          sparkCount={16}
          sparkRadius={36}
          duration={540}
        >
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 280, damping: 24 }}
            className="rounded-3xl bg-white border border-[#EAE7E1] p-6 sm:p-8 shadow-card space-y-6"
          >
            {loading ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-3">
                <Loader2 className="w-6 h-6 animate-spin text-[#D94E28]" />
                <span className="text-sm">Verifying batch token...</span>
              </div>
            ) : error && !handoff ? (
              <div className="py-6 text-center space-y-4">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <h1 className="font-display text-xl font-bold text-slate-900">
                  {t.invalidTitle}
                </h1>
                <p className="text-sm text-slate-600">
                  {error || t.invalidMsg}
                </p>
                <Link
                  href="/dispatch"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-slate-900 text-white text-xs font-semibold"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t.backLink}
                </Link>
              </div>
            ) : (
              <>
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 mb-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>
                      {t.subtitlePrefix} &middot;{" "}
                      <span className="whitespace-nowrap">ap-south-1</span>
                    </span>
                  </div>
                  <h1 className="font-display text-2xl font-extrabold text-slate-900 leading-tight">
                    {t.title}
                  </h1>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {t.introLine}
                  </p>
                </div>

                {error && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-700">
                    {error}
                  </div>
                )}

                {/* Success Animated Checkmark Celebration */}
                {justConfirmed ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center space-y-3"
                  >
                    <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
                      <motion.span
                        initial={{ scale: 0.7, opacity: 0.8 }}
                        animate={{ scale: 1.5, opacity: 0 }}
                        transition={{ duration: 0.9, ease: "easeOut" }}
                        className="absolute inset-0 rounded-full bg-emerald-400"
                      />
                      <div className="relative w-14 h-14 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                        <svg
                          viewBox="0 0 24 24"
                          className="w-7 h-7"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <motion.path
                            d="M5 13l4 4L19 7"
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 0.45, ease: "easeOut" }}
                          />
                        </svg>
                      </div>
                    </div>
                    <h2 className="font-display text-lg font-bold text-emerald-950">
                      {t.confirmedHeadline}
                    </h2>
                    <p className="text-xs text-emerald-800">{t.confirmedSub}</p>
                  </motion.div>
                ) : null}

                {/* Details Grid */}
                {handoff && (
                  <div className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] divide-y divide-[#EAE7E1]">
                    <div className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {t.shelterLabel}
                      </span>
                      <span className="text-sm font-bold text-slate-900 text-right">
                        {handoff.shelterName}
                      </span>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {t.itemsLabel}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 text-right">
                        {handoff.quantity} warm items &middot;{" "}
                        {handoff.itemSummary}
                      </span>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {t.volunteerLabel}
                      </span>
                      <span className="text-sm font-medium text-slate-800 text-right">
                        {handoff.volunteerName}
                      </span>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {t.wardenLabel}
                      </span>
                      <span className="text-sm font-medium text-slate-800 text-right">
                        {handoff.warden}
                      </span>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-500">
                        {t.statusLabel}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          justConfirmed || handoff.status === "DELIVERED"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-[#FFF2EE] text-[#D94E28] border-[#F7CFC1]"
                        }`}
                      >
                        {justConfirmed ? "DELIVERED" : handoff.status}
                      </span>
                    </div>
                  </div>
                )}

                {/* Warden Audio Brief + Live Amazon Translate Instructions */}
                {handoff && (
                  <div className="space-y-3">
                    <VoiceBriefButton
                      compact
                      textEn={`Delivery confirmation for ${handoff.shelterName}. ${handoff.quantity} blankets and jackets carried by ${handoff.volunteerName}. Check the items and tap Confirm Delivery.`}
                    />
                    <TranslateNoteBar
                      sourceText={
                        handoff.wardenNote ||
                        `Check that all ${handoff.quantity} blankets & jackets are clean and dry, then tap Confirm Delivery.`
                      }
                    />
                  </div>
                )}

                {/* Note & Confirm Button */}
                {handoff && !justConfirmed && (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1.5">
                        {t.noteLabel}
                      </label>
                      <input
                        type="text"
                        value={wardenNote}
                        onChange={(e) => setWardenNote(e.target.value)}
                        placeholder={t.notePlaceholder}
                        className="w-full rounded-xl border border-[#EAE7E1] bg-white px-4 py-3 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={confirming}
                      onClick={handleConfirm}
                      className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 px-6 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-base font-bold shadow-sm transition-colors"
                    >
                      {confirming ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          {t.confirmingBtn}
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-5 h-5" />
                          {t.confirmBtn}
                        </>
                      )}
                    </button>
                  </div>
                )}

                <div className="pt-2 text-center">
                  <Link
                    href="/dispatch"
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-500 hover:text-slate-900"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {t.backLink}
                  </Link>
                </div>
              </>
            )}
          </motion.div>
        </ClickSpark>
      </div>
    </div>
  );
}

export default function HandoffPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center text-sm text-slate-500">
          Loading mobile delivery confirmation...
        </div>
      }
    >
      <HandoffContent />
    </Suspense>
  );
}
