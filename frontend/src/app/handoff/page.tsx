"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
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
    confirmedBadge: string;
    invalidMsg: string;
    backLink: string;
  }
> = {
  en: {
    title: "Shelter Warden Delivery Handoff",
    subtitlePrefix: "HMAC-SHA256 verified batch confirmation",
    introLine: "No app install needed — tap Confirm Delivery below to notify the team live.",
    shelterLabel: "Destination Shelter",
    wardenLabel: "Shelter Warden",
    routeLabel: "Dispatch Route",
    volunteerLabel: "Volunteer Carrier",
    itemsLabel: "Batch Quantity & Gear",
    statusLabel: "Current Stage",
    noteLabel: "Warden Inspection Note (Optional)",
    notePlaceholder: "All kits received dry & clean",
    confirmBtn: "Confirm Delivery",
    confirmingBtn: "Confirming in DynamoDB...",
    confirmedBadge: "DELIVERY CONFIRMED & LOGGED TO HASH CHAIN",
    invalidMsg: "Missing or invalid HMAC-SHA256 handoff token.",
    backLink: "Back to Command Center",
  },
  te: {
    title: "షెల్టర్ వార్డెన్ డెలివరీ నిర్ధారణ",
    subtitlePrefix: "HMAC-SHA256 ధృవీకరించబడిన బ్యాచ్ నిర్ధారణ",
    introLine: "యాప్ ఇన్‌స్టాల్ అవసరం లేదు — లైవ్ నోటిఫికేషన్ కోసం క్రింద ఉన్న బటన్ నొక్కండి.",
    shelterLabel: "గమ్యస్థాన షెల్టర్",
    wardenLabel: "షెల్టర్ వార్డెన్",
    routeLabel: "రవాణా మార్గం",
    volunteerLabel: "వాలంటీర్ పేరు",
    itemsLabel: "బ్యాచ్ పరిమాణం & దుస్తులు",
    statusLabel: "ప్రస్తుత దశ",
    noteLabel: "వార్డెన్ తనిఖీ గమనిక (ఐచ్ఛికం)",
    notePlaceholder: "అన్నీ శుభ్రంగా అందినవి",
    confirmBtn: "డెలివరీ నిర్ధారించండి",
    confirmingBtn: "DynamoDB లో నమోదు అవుతోంది...",
    confirmedBadge: "డెలివరీ నిర్ధారించబడింది మరియు ఆడిట్ లాగ్ చేయబడింది",
    invalidMsg: "చెల్లని లేదా లోపభూయిష్టమైన HMAC-SHA256 హ్యాండ్‌ఆఫ్ టోకెన్.",
    backLink: "కమాండ్ సెంటర్‌కు తిరిగి వెళ్ళండి",
  },
  hi: {
    title: "शेल्टर वार्डन डिलीवरी पुष्टि",
    subtitlePrefix: "HMAC-SHA256 सत्यापित बैच पुष्टि",
    introLine: "किसी ऐप की जरूरत नहीं — टीम को लाइव सूचित करने के लिए नीचे Confirm Delivery दबाएं।",
    shelterLabel: "गंतव्य आश्रय स्थल",
    wardenLabel: "शेल्टर वार्डन",
    routeLabel: "डिस्पैच मार्ग",
    volunteerLabel: "स्वयंसेवक का नाम",
    itemsLabel: "बैच मात्रा एवं शीतकालीन सामग्री",
    statusLabel: "वर्तमान चरण",
    noteLabel: "वार्डन निरीक्षण टिप्पणी (वैकल्पिक)",
    notePlaceholder: "सभी किट साफ एवं सुरक्षित प्राप्त",
    confirmBtn: "डिलीवरी की पुष्टि करें",
    confirmingBtn: "DynamoDB में दर्ज हो रहा है...",
    confirmedBadge: "डिलीवरी की पुष्टि हो गई और हैश-चेन में दर्ज हो गई",
    invalidMsg: "अमान्य या छेड़छाड़ किया गया HMAC-SHA256 हैंडऑफ़ टोकन।",
    backLink: "कमांड सेंटर पर वापस जाएं",
  },
};

function HandoffContent() {
  const searchParams = useSearchParams();
  const dispatchId = searchParams.get("id") || "";
  const token = searchParams.get("token") || "";

  const [lang, setLang] = useState<Lang>("en");
  const [loading, setLoading] = useState(true);
  const [handoff, setHandoff] = useState<HandoffInfo | null>(null);
  const [wardenNote, setWardenNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const t = COPY[lang];

  useEffect(() => {
    let active = true;
    async function load() {
      if (!dispatchId || !token) {
        setError(COPY.en.invalidMsg);
        setLoading(false);
        return;
      }
      setLoading(true);
      const res = await fetchHandoff(dispatchId, token);
      if (!active) return;
      if (!res.ok || !res.data) {
        setError(res.message || COPY.en.invalidMsg);
      } else {
        setHandoff(res.data);
        setConfirmed(res.data.status === "DELIVERED");
        setError(null);
      }
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [dispatchId, token]);

  const handleConfirm = async () => {
    if (!dispatchId || !token) return;
    setConfirming(true);
    setError(null);
    const res = await confirmHandoff({
      dispatchId,
      token,
      wardenNote: wardenNote.trim() || t.notePlaceholder,
      conditionOk: true,
    });
    if (!res.ok) {
      setError(res.message || "Confirmation failed");
    } else {
      setConfirmed(true);
      if (handoff) {
        setHandoff({
          ...handoff,
          status: "DELIVERED",
          stage: 3,
        });
      }
    }
    setConfirming(false);
  };

  return (
    <div className="min-h-screen bg-surface px-lg py-xl flex flex-col items-center justify-center">
      <div className="w-full max-w-md bg-surface-elevated border border-outline rounded-lg p-xl flex flex-col gap-lg shadow-sm">
        {/* Header + Language Toggle */}
        <div className="flex items-center justify-between gap-sm border-b border-outline pb-md">
          <div className="flex items-center gap-xs">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-success" />
            <span className="font-mono text-mono-sm text-on-surface">
              WarmHands QR
            </span>
          </div>
          <div
            role="group"
            aria-label="Language selector"
            className="inline-flex rounded-md bg-surface-muted border border-outline p-0.5 gap-0.5"
          >
            {(
              [
                ["en", "English"],
                ["te", "తెలుగు"],
                ["hi", "हिन्दी"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-sm py-xs rounded-sm font-label text-label-sm transition-colors ${
                  lang === code
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-secondary hover:text-on-surface"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-md text-on-surface">
            {t.title}
          </h1>
          <p className="font-mono text-mono-sm text-on-surface-muted">
            {t.subtitlePrefix} &bull;{" "}
            <span className="whitespace-nowrap">ap-south-1</span>
          </p>
          <p className="font-body text-body-sm text-on-surface-secondary">
            {t.introLine}
          </p>
        </div>

        {loading ? (
          <div className="p-lg bg-surface rounded-md border border-outline font-mono text-mono-sm text-on-surface-muted text-center">
            Validating HMAC token in ap-south-1...
          </div>
        ) : error ? (
          <div className="bg-error-container border border-error rounded-md p-lg flex flex-col gap-sm">
            <span className="font-mono text-mono-md text-on-error-container font-semibold">
              403 / Verification Error
            </span>
            <p className="font-body text-body-sm text-on-error-container">
              {error}
            </p>
          </div>
        ) : handoff ? (
          <div className="flex flex-col gap-md">
            <div className="bg-surface border border-outline rounded-md p-md flex flex-col gap-sm">
              <div className="flex justify-between gap-sm">
                <span className="font-label text-label-sm text-on-surface-muted">
                  {t.shelterLabel}
                </span>
                <span className="font-title text-title-md text-on-surface text-right">
                  {handoff.shelterName}
                </span>
              </div>
              <div className="flex justify-between gap-sm">
                <span className="font-label text-label-sm text-on-surface-muted">
                  {t.wardenLabel}
                </span>
                <span className="font-body text-body-sm text-on-surface">
                  {handoff.warden}
                </span>
              </div>
              <div className="flex justify-between gap-sm">
                <span className="font-label text-label-sm text-on-surface-muted">
                  {t.itemsLabel}
                </span>
                <span className="font-mono text-mono-sm text-on-surface">
                  {handoff.quantity} kits • {handoff.itemSummary}
                </span>
              </div>
              <div className="flex justify-between gap-sm">
                <span className="font-label text-label-sm text-on-surface-muted">
                  {t.volunteerLabel}
                </span>
                <span className="font-body text-body-sm text-on-surface">
                  {handoff.volunteerName}
                </span>
              </div>
              <div className="flex justify-between gap-sm">
                <span className="font-label text-label-sm text-on-surface-muted">
                  {t.routeLabel}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-secondary text-right">
                  {handoff.route}
                </span>
              </div>
              <div className="flex justify-between items-center gap-sm pt-xs border-t border-outline">
                <span className="font-label text-label-sm text-on-surface-muted">
                  {t.statusLabel}
                </span>
                <span
                  className={`px-sm py-xs rounded-sm font-mono text-mono-sm ${
                    confirmed
                      ? "bg-success-container text-on-success-container"
                      : "bg-warning-container text-on-warning-container"
                  }`}
                >
                  {handoff.status}
                </span>
              </div>
            </div>

            {confirmed ? (
              <div className="bg-success-container border border-success rounded-md p-md flex items-center gap-sm text-on-success-container">
                <span className="material-symbols-outlined text-title-md">
                  verified
                </span>
                <span className="font-label text-label-md">
                  {t.confirmedBadge}
                </span>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-xs">
                  <label
                    htmlFor="warden-note"
                    className="font-label text-label-md text-on-surface"
                  >
                    {t.noteLabel}
                  </label>
                  <input
                    id="warden-note"
                    type="text"
                    value={wardenNote}
                    onChange={(e) => setWardenNote(e.target.value)}
                    placeholder={t.notePlaceholder}
                    className="w-full rounded bg-surface border border-outline text-on-surface font-body text-body-md px-md py-sm focus:border-primary focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={confirming}
                  onClick={handleConfirm}
                  className="w-full py-md px-lg rounded-md bg-success text-on-error font-title text-title-md hover:opacity-90 disabled:opacity-60 transition-opacity flex items-center justify-center gap-sm"
                >
                  <span className="material-symbols-outlined text-title-md">
                    check_circle
                  </span>
                  <span>{confirming ? t.confirmingBtn : t.confirmBtn}</span>
                </button>
              </>
            )}
          </div>
        ) : null}

        <div className="pt-sm border-t border-outline text-center">
          <Link
            href="/dispatch"
            className="font-mono text-mono-sm text-primary hover:underline"
          >
            &larr; {t.backLink}
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function MobileHandoffPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center font-mono text-mono-sm text-on-surface-muted">
          Loading Warden Handoff...
        </div>
      }
    >
      <HandoffContent />
    </Suspense>
  );
}
