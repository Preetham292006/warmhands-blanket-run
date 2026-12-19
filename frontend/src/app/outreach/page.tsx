"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  HeartHandshake,
  Loader2,
  MapPin,
  Navigation,
  PhoneCall,
  Users,
} from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { SiteFooter } from "@/components/SiteFooter";
import BlurText from "@/components/fx/BlurText";
import ClickSpark, { type ClickSparkHandle } from "@/components/fx/ClickSpark";
import { VoiceBriefButton } from "@/components/VoiceBriefButton";
import { TranslateNoteBar } from "@/components/TranslateNoteBar";
import { WhyShelterChips } from "@/components/WhyShelterChips";
import { HonestyBadges } from "@/components/HonestyBadges";
import {
  OutreachSighting,
  Shelter,
  assignOutreachSighting,
  createOutreachSighting,
  fetchDashboard,
  fetchOutreach,
  resetDemoState,
} from "@/lib/api";

const OutreachMapPicker = dynamic(
  () => import("@/components/OutreachMapPicker"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[280px] sm:h-[340px] w-full rounded-2xl border border-[#EAE7E1] bg-white flex items-center justify-center text-sm text-slate-500 shadow-card">
        Loading Hyderabad outreach map...
      </div>
    ),
  }
);

const VULNERABILITY_OPTIONS = [
  { id: "elderly", label: "Elderly 60+" },
  { id: "children", label: "Children" },
  { id: "family", label: "Family" },
  { id: "solo", label: "Solo" },
] as const;

const ITEM_OPTIONS = [
  "Thick Blankets",
  "Jackets",
  "Caps / Socks",
  "Sleeping Mats",
];

export default function StreetOutreachPage() {
  const sparkRef = useRef<ClickSparkHandle | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const [lat, setLat] = useState<number>(17.4419);
  const [lng, setLng] = useState<number>(78.4685);
  const [landmark, setLandmark] = useState("Near Begumpet Flyover Pillar 12");
  const [peopleCount, setPeopleCount] = useState<number>(2);
  const [vulnerability, setVulnerability] = useState<
    "elderly" | "children" | "family" | "solo"
  >("elderly");
  const [itemsNeeded, setItemsNeeded] = useState<string[]>([
    "Thick Blankets",
    "Caps / Socks",
  ]);
  const [note, setNote] = useState(
    "Elderly person resting outside closed shopfront in cold wind."
  );

  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [sightings, setSightings] = useState<OutreachSighting[]>([]);
  const [createdResult, setCreatedResult] = useState<OutreachSighting | null>(
    null
  );

  const [locStatus, setLocStatus] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [outRes, dashRes] = await Promise.all([
        fetchOutreach(),
        fetchDashboard(),
      ]);
      setSightings(outRes.sightings || []);
      setShelters(dashRes.data.shelters || []);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load outreach feed"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function handleUseCurrentLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocStatus(
        "Browser location not supported — tap anywhere on the Hyderabad map to drop your pin."
      );
      return;
    }
    setIsLocating(true);
    setLocStatus(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(Math.round(pos.coords.latitude * 1000000) / 1000000);
        setLng(Math.round(pos.coords.longitude * 1000000) / 1000000);
        setLocStatus("GPS location captured! Adjust the pin by tapping the map.");
        setIsLocating(false);
      },
      () => {
        setLocStatus(
          "Location permission declined — tap anywhere on the Hyderabad map below to set the exact spot."
        );
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 6000 }
    );
  }

  function toggleItem(item: string) {
    setItemsNeeded((prev) =>
      prev.includes(item)
        ? prev.length > 1
          ? prev.filter((i) => i !== item)
          : prev
        : [...prev, item]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const { sighting } = await createOutreachSighting({
        lat,
        lng,
        landmark: landmark.trim(),
        peopleCount: Math.max(1, Math.min(20, Number(peopleCount) || 1)),
        vulnerability,
        itemsNeeded,
        note: note.trim(),
      });
      setCreatedResult(sighting);
      await loadAll();
      setTimeout(() => sparkRef.current?.spark(), 120);
      if (window.innerWidth < 1024) {
        setTimeout(
          () =>
            resultRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "nearest",
            }),
          150
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not save outreach pin"
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleAssign(
    outreachId: string,
    status: "DISPATCHED" | "HELPED"
  ) {
    setAssigningId(outreachId);
    setErrorMsg(null);
    try {
      await assignOutreachSighting(outreachId, {
        responderName: "Campus Rapid Responder",
        status,
      });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed");
    } finally {
      setAssigningId(null);
    }
  }

  async function handleReset() {
    setIsResetting(true);
    setCreatedResult(null);
    setErrorMsg(null);
    try {
      await resetDemoState();
      await loadAll();
    } finally {
      setIsResetting(false);
    }
  }

  const activeCount = useMemo(
    () => sightings.filter((s) => s.status !== "HELPED").length,
    [sightings]
  );

  const briefTextForResult = createdResult
    ? `Street rescue alert near ${createdResult.landmark}. ${createdResult.peopleCount} people needing ${createdResult.itemsNeeded.join(" and ")}. Nearest shelter is ${createdResult.nearestShelterName}, ${createdResult.etaMins} minutes by scooter.`
    : "";

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900">
      <TopBar onReset={handleReset} isResetting={isResetting} />

      {/* Compact Dark Studio Header */}
      <section className="relative overflow-hidden bg-[#0B0A09] text-white border-b border-white/10">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_60%_80%_at_50%_0%,rgba(245,158,11,0.20),transparent_70%)]"
        />
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-11 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/15 text-xs font-medium text-amber-200 mb-3">
            <Compass className="w-3.5 h-3.5 text-[#F59E0B]" />
            Street Rescue Beacon &middot; Hyderabad
          </div>
          <div className="flex justify-center">
            <BlurText
              text="Spot someone in the cold"
              threshold={0.05}
              delay={35}
              className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight justify-center"
            />
          </div>
          <p className="mt-2.5 text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto">
            Drop a pin where someone needs blankets &amp; jackets tonight. We
            match the closest open shelter, scooter ETA, and senior helpline.
          </p>
        </div>
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-slate-600">
            Drop a street pin — we match the closest shelter, calculate scooter
            ETA, and show senior helpline info.
          </p>
          <HonestyBadges sheltersCount={shelters.length || 5} />
        </div>
        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: Map Picker + Outreach Form */}
          <div className="lg:col-span-6 space-y-5">
            <div className="rounded-2xl bg-white border border-[#EAE7E1] p-5 sm:p-6 shadow-card space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    1. Pin Exact Location
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tap GPS or click anywhere on the Hyderabad map.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isLocating}
                  onClick={handleUseCurrentLocation}
                  className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                >
                  {isLocating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Navigation className="w-3.5 h-3.5 text-[#F59E0B]" />
                  )}
                  Use My Current Location
                </button>
              </div>

              {locStatus && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
                  {locStatus}
                </div>
              )}

              <OutreachMapPicker
                lat={lat}
                lng={lng}
                shelters={shelters}
                onPick={(newLat, newLng) => {
                  setLat(newLat);
                  setLng(newLng);
                }}
              />

              <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                <span>Lat: {lat}</span>
                <span>Lng: {lng}</span>
              </div>
            </div>

            <form
              onSubmit={handleSubmit}
              className="rounded-2xl bg-white border border-[#EAE7E1] p-5 sm:p-6 shadow-card space-y-5"
            >
              <h2 className="font-display text-base font-bold text-slate-900">
                2. Who Needs Help?
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Nearest Landmark
                  </label>
                  <input
                    type="text"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                    required
                    placeholder="Near Begumpet Flyover pillar 12"
                    className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C2411F]/25 focus:border-[#C2411F]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Number of People (1–20)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={peopleCount}
                    onChange={(e) => setPeopleCount(Number(e.target.value))}
                    required
                    className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C2411F]/25 focus:border-[#C2411F]"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-600 mb-2">
                  Who Needs Help
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {VULNERABILITY_OPTIONS.map((opt) => {
                    const active = vulnerability === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVulnerability(opt.id)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-[#EAE7E1] hover:border-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-600 mb-2">
                  Warm Items Needed
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {ITEM_OPTIONS.map((item) => {
                    const checked = itemsNeeded.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleItem(item)}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors ${
                          checked
                            ? "bg-[#FFF2EE] border-[#C2411F]/50 text-[#A33417]"
                            : "bg-white border-[#EAE7E1] text-slate-600 hover:border-slate-300"
                        }`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 ${
                            checked ? "text-[#C2411F]" : "text-slate-300"
                          }`}
                        />
                        <span className="truncate">{item}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Optional Note for Responder
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C2411F]/25 focus:border-[#C2411F]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#C2411F] hover:bg-[#A33417] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Matching nearest helper...
                  </>
                ) : (
                  <>
                    <MapPin className="w-4 h-4" />
                    Pin Location &amp; Match Nearest Helper
                  </>
                )}
              </button>
            </form>
          </div>

          {/* RIGHT: Matched Result + Elderline 14567 + Voice & Translate */}
          <div ref={resultRef} className="lg:col-span-6">
            <ClickSpark
              ref={sparkRef}
              sparkColor={["#F59E0B", "#059669", "#D94E28"]}
              sparkCount={16}
              sparkRadius={32}
              duration={520}
            >
              <AnimatePresence mode="wait">
                {!createdResult ? (
                  <motion.div
                    key="outreach-guide"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-6 sm:p-8 shadow-card space-y-5"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                      <HeartHandshake className="w-5 h-5" />
                    </div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Fast street-level rescue coordination
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Not everyone sleeping outdoors can walk miles to a shelter.
                      Drop a quick beacon pin so nearby student riders bring
                      blankets &amp; jackets straight to them.
                    </p>
                    <div className="space-y-3 pt-1">
                      {[
                        "Matches the closest open Hyderabad shelter & estimates scooter ETA",
                        "Generates 1-tap Google Maps Directions to the exact pin",
                        "Displays toll-free Elderline 14567 (8 AM – 8 PM) when seniors are spotted",
                      ].map((line) => (
                        <div
                          key={line}
                          className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 bg-[#FAF9F7] border border-[#EAE7E1] rounded-xl p-3"
                        >
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{line}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={createdResult.outreachId}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-6 sm:p-7 shadow-card space-y-5"
                  >
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                            Nearest Shelter Matched
                          </div>
                          <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                            {createdResult.nearestShelterName}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-700 mt-1">
                            {createdResult.distanceKm} km away &middot; ~
                            <strong>{createdResult.etaMins} min</strong> by scooter
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-emerald-700 text-xs font-semibold shrink-0">
                          {createdResult.outreachId}
                        </span>
                      </div>
                      <WhyShelterChips
                        shelterName={createdResult.nearestShelterName}
                        distanceKm={createdResult.distanceKm}
                        etaMins={createdResult.etaMins}
                        remainingNeed={
                          shelters.find(
                            (sh) => sh.shelterId === createdResult.nearestShelterId
                          )?.remainingNeed ?? 6
                        }
                        tempC={
                          shelters.find(
                            (sh) => sh.shelterId === createdResult.nearestShelterId
                          )?.effectiveTempC ?? 15
                        }
                      />
                    </div>

                    {/* Google Maps Directions CTA */}
                    <a
                      href={createdResult.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-colors"
                    >
                      <Navigation className="w-4 h-4" />
                      Open Google Maps Directions
                      <ExternalLink className="w-4 h-4" />
                    </a>

                    {/* Elderline 14567 Rescue Card when Elderly */}
                    {createdResult.elderline && (
                      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-950">
                            <PhoneCall className="w-4 h-4 text-amber-700" />
                            {createdResult.elderline.label}:{" "}
                            <span className="text-base font-extrabold">
                              {createdResult.elderline.number}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              createdResult.elderline.activeNow
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-amber-200/80 text-amber-950"
                            }`}
                          >
                            {createdResult.elderline.activeNow
                              ? "Open now"
                              : "After hours — alert nearest shelter warden directly"}
                          </span>
                        </div>
                        <div className="text-xs text-amber-900">
                          Toll-Free &middot; {createdResult.elderline.hours}
                        </div>
                      </div>
                    )}

                    {/* Polly Neural Voice Brief */}
                    <div className="pt-1">
                      <VoiceBriefButton
                        label="Voice Dispatch Brief:"
                        textEn={briefTextForResult}
                      />
                    </div>

                    {/* Live Amazon Translate Note Bar */}
                    {createdResult.note && (
                      <TranslateNoteBar sourceText={createdResult.note} />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </ClickSpark>
          </div>
        </div>

        {/* ACTIVE STREET SIGHTINGS FEED */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Live Street Outreach Feed
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Sorted by vulnerability, headcount, wait time, and cold risk (
                {activeCount} active).
              </p>
            </div>
          </div>

          {isLoading && sightings.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#EAE7E1] p-6 text-sm text-slate-500">
              Loading live street sightings...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {sightings.map((s) => (
                <div
                  key={s.outreachId}
                  className="rounded-2xl bg-white border border-[#EAE7E1] p-5 shadow-card space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold uppercase">
                          {s.vulnerability}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                            s.status === "HELPED"
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : s.urgencyScore >= 65
                              ? "bg-rose-50 border-rose-200 text-rose-700"
                              : "bg-amber-50 border-amber-200 text-amber-700"
                          }`}
                        >
                          {s.status === "HELPED"
                            ? "All Set"
                            : s.urgencyScore >= 65
                            ? "Urgent Tonight"
                            : "Needs Soon"}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {s.landmark}
                      </h3>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 border ${
                        s.status === "HELPED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : s.status === "DISPATCHED"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : "bg-[#FFF2EE] text-[#C2411F] border-[#F7CFC1]"
                      }`}
                    >
                      {s.status === "HELPED"
                        ? "Helped"
                        : s.status === "DISPATCHED"
                        ? "On the Way"
                        : "Needs Help"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {s.peopleCount} people
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />~
                      {s.etaMins} min from {s.nearestShelterName} ({s.distanceKm}{" "}
                      km)
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {s.itemsNeeded.map((it) => (
                      <span
                        key={it}
                        className="px-2.5 py-0.5 rounded-full bg-[#FAF9F7] border border-[#EAE7E1] text-[11px] font-medium text-slate-700"
                      >
                        {it}
                      </span>
                    ))}
                  </div>

                  {s.note && <TranslateNoteBar sourceText={s.note} showVoiceHonestyNote={false} />}

                  {s.elderline && (
                    <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>Elderline {s.elderline.number}</strong> &middot;{" "}
                        {s.elderline.hours}
                      </span>
                      <span className="font-semibold">
                        {s.elderline.activeNow ? "Open now" : "After hours"}
                      </span>
                    </div>
                  )}

                  <VoiceBriefButton
                    compact
                    textEn={`Street alert near ${s.landmark}. ${s.peopleCount} people need ${s.itemsNeeded.join(" and ")}. Nearest shelter ${s.nearestShelterName}, ${s.etaMins} minutes away.`}
                  />

                  <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <a
                      href={s.mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      Maps Directions
                    </a>

                    {s.status !== "DISPATCHED" && s.status !== "HELPED" && (
                      <button
                        type="button"
                        disabled={assigningId === s.outreachId}
                        onClick={() => handleAssign(s.outreachId, "DISPATCHED")}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                      >
                        {assigningId === s.outreachId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : null}
                        Mark On the Way
                      </button>
                    )}

                    {s.status !== "HELPED" && (
                      <button
                        type="button"
                        disabled={assigningId === s.outreachId}
                        onClick={() => handleAssign(s.outreachId, "HELPED")}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full border border-[#EAE7E1] bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-800 text-xs font-semibold transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Mark Helped
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <SiteFooter onReset={handleReset} isResetting={isResetting} />
    </div>
  );
}
