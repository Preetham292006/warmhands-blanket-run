"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Coffee,
  ImagePlus,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { SiteFooter } from "@/components/SiteFooter";
import { GuidedStepBar } from "@/components/GuidedStepBar";
import { WhyShelterChips } from "@/components/WhyShelterChips";
import BlurText from "@/components/fx/BlurText";
import ClickSpark, { type ClickSparkHandle } from "@/components/fx/ClickSpark";
import BorderBeam from "@/components/fx/BorderBeam";
import Magnet from "@/components/fx/Magnet";
import {
  BoundingBox,
  CreatePledgeResult,
  Shelter,
  createPledge,
  fetchDashboard,
  getUploadUrl,
  resetDemoState,
  uploadFileToS3,
} from "@/lib/api";

const ITEM_PRESETS = [
  {
    label: "Winter Jacket",
    itemCategory: "Winter Jacket",
    notes: "Clean, intact zipper, insulated inner lining",
  },
  {
    label: "Wool Blanket",
    itemCategory: "Wool Blanket",
    notes: "Heavy thermal fleece/wool blanket, washed",
  },
  {
    label: "Fleece Hoodie",
    itemCategory: "Fleece Hoodie",
    notes: "Thick warm pullover, good condition",
  },
];

const HOSTEL_POINTS = [
  "Hostel-A (MVSR North Gate)",
  "Hostel-B (Nadergul Block)",
  "Hostel-C (Main Campus Hub)",
];

export default function DonateIntakePage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sparkRef = useRef<ClickSparkHandle | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const [donorName, setDonorName] = useState("Ananya Sharma");
  const [hostelZone, setHostelZone] = useState(HOSTEL_POINTS[0]);
  const [itemCategory, setItemCategory] = useState("Winter Jacket");
  const [quantity, setQuantity] = useState(2);
  const [conditionNotes, setConditionNotes] = useState(
    "Clean, intact zipper, insulated inner lining"
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<string>("");
  const [result, setResult] = useState<CreatePledgeResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isTechOpen, setIsTechOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [shelters, setShelters] = useState<Shelter[]>([]);

  useEffect(() => {
    fetchDashboard()
      .then(({ data }) => setShelters(data.shelters || []))
      .catch(() => {});
  }, []);

  function handleFilePicked(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrorMsg("Please select a JPEG or PNG photo.");
      return;
    }
    setErrorMsg(null);
    setResult(null);
    setSelectedFile(file);
    const readerUrl = URL.createObjectURL(file);
    setPreviewUrl(readerUrl);
  }

  function clearPhoto() {
    setSelectedFile(null);
    setPreviewUrl(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    setResult(null);

    try {
      let s3Key: string | undefined;
      if (selectedFile) {
        setSubmitPhase("Uploading photo safely...");
        const ct = selectedFile.type || "image/jpeg";
        const presign = await getUploadUrl(selectedFile.name, ct);
        await uploadFileToS3(presign.uploadUrl, selectedFile, ct);
        s3Key = presign.s3Key;
      }

      setSubmitPhase("Checking warmth & clothing type...");
      const res = await createPledge({
        donorName: donorName.trim() || "Campus Donor",
        hostelZone,
        itemCategory: itemCategory.trim() || "Warm Jacket",
        quantity: Math.max(1, Number(quantity) || 1),
        conditionNotes: conditionNotes.trim() || "Clean warm clothes",
        s3Key,
      });

      setSubmitPhase("Matching coldest shelter...");
      setResult(res);
      if (res.ok && res.pledge) {
        setTimeout(() => sparkRef.current?.spark(), 120);
      }
      if (window.innerWidth < 1024) {
        setTimeout(
          () =>
            resultRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "nearest",
            }),
          140
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to verify donation"
      );
    } finally {
      setIsSubmitting(false);
      setSubmitPhase("");
    }
  }

  async function handleTestInvalidItem() {
    setErrorMsg(null);
    setIsSubmitting(true);
    setResult(null);
    setSubmitPhase("Checking sample coffee cup with AI...");
    try {
      const res = await createPledge({
        donorName: donorName.trim() || "Demo Visitor",
        hostelZone,
        itemCategory: "Coffee Mug",
        quantity: 1,
        conditionNotes: "Sample non-winter item check",
        testInvalidItem: true,
      });
      setResult(res);
      if (window.innerWidth < 1024) {
        setTimeout(
          () =>
            resultRef.current?.scrollIntoView({
              behavior: "smooth",
              block: "nearest",
            }),
          140
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sample test failed");
    } finally {
      setIsSubmitting(false);
      setSubmitPhase("");
    }
  }

  async function handleReset() {
    setIsResetting(true);
    try {
      await resetDemoState();
      setResult(null);
      setErrorMsg(null);
    } finally {
      setIsResetting(false);
    }
  }

  const boundingBoxes: BoundingBox[] =
    result?.pledge?.boundingBoxes ?? result?.boundingBoxes ?? [];
  const detectedLabels =
    result?.pledge?.detectedLabels ?? result?.detectedLabels ?? [];
  const isApproved = Boolean(result?.ok && result?.pledge);
  const isUnsupported =
    result?.httpStatus === 422 || result?.error === "UNSUPPORTED_ITEM";
  const isDuplicate =
    result?.httpStatus === 409 || result?.error === "DUPLICATE_PHOTO";
  const isNoPhoto =
    isApproved && result?.pledge?.gradingSource === "text-heuristic";

  function getFriendlyHeadline() {
    if (!result) return "";
    if (isDuplicate) {
      return `This exact photo was already donated under ${
        result.originalPledgeId || "a prior entry"
      }. Duplicate blocked.`;
    }
    if (isUnsupported) {
      const topLabel = detectedLabels[0]?.name || "a non-clothing item";
      return `Not warm clothes — our AI spotted ${topLabel.toLowerCase()}, so nothing was saved.`;
    }
    if (isNoPhoto && result.pledge) {
      return `Saved for quick manual review (no photo attached) · Assigned to ${result.pledge.recommendedShelter}.`;
    }
    if (isApproved && result.pledge) {
      const top = detectedLabels[0]?.name?.toLowerCase() || "warm coat";
      return `Verified! We detected ${top} (${result.pledge.warmthGrade}) and assigned it to ${result.pledge.recommendedShelter}.`;
    }
    return result.message || "Verification completed.";
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900">
      <TopBar onReset={handleReset} isResetting={isResetting} />

      {/* Compact Dark Studio Header Band */}
      <section className="relative overflow-hidden bg-[#0B0A09] text-white border-b border-white/10">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_60%_80%_at_50%_0%,rgba(217,78,40,0.22),transparent_70%)]"
        />
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-12 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/15 text-xs font-medium text-zinc-300 mb-3">
            <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
            AI Coat &amp; Blanket Check Studio
          </div>
          <div className="flex justify-center">
            <BlurText
              text="Donate blankets & jackets"
              threshold={0.05}
              delay={35}
              className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight justify-center"
            />
          </div>
          <p className="mt-2.5 text-sm sm:text-base text-zinc-300 max-w-2xl mx-auto">
            Snap a photo so our AI confirms it&apos;s warm clothing and sends it
            to the coldest shelter tonight.
          </p>
        </div>
      </section>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10 space-y-6">
        <GuidedStepBar currentStep={1} />
        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT COLUMN: Upload + Form */}
          <div className="lg:col-span-6 space-y-5">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl bg-white border border-[#EAE7E1] p-6 shadow-card space-y-5"
            >
              {/* Photo Upload Zone */}
              <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-sm font-semibold text-slate-900">
                        Blanket or Jacket Photo
                      </label>
                      {previewUrl && (
                        <button
                          type="button"
                          onClick={clearPhoto}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                        >
                          <X className="w-3.5 h-3.5" />
                          Remove photo
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mb-2.5">
                      Checks it&apos;s warm clothing and blocks duplicate photos
                      before saving.
                    </p>

                {!previewUrl ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      handleFilePicked(e.dataTransfer.files?.[0] || null);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    className={`min-h-[210px] flex flex-col justify-center rounded-2xl border-2 border-dashed p-5 sm:p-8 text-center cursor-pointer transition-all ${
                      isDragging
                        ? "border-[#D94E28] bg-[#FFF2EE]"
                        : "border-slate-200 hover:border-[#D94E28]/60 hover:bg-[#FAF9F7]"
                    }`}
                  >
                    <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FFF2EE] text-[#C2411F] flex items-center justify-center mb-3">
                      <ImagePlus className="w-6 h-6" />
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      Tap to take a photo or choose from gallery
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      or click to browse JPEG / PNG &middot; Optional for
                      text-only donations
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#0B0A09] border border-slate-800 p-4 flex flex-col items-center">
                    {/* Exact natural-aspect image wrapper for SVG bounding boxes */}
                    <div className="relative inline-block overflow-hidden rounded-xl border border-white/15 bg-black">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Uploaded blanket or jacket preview"
                        className="block max-h-[260px] w-auto max-w-full"
                      />

                      {/* Animated Glassmorphic Radar / Laser Scan Beam */}
                      {isSubmitting && (
                        <>
                          <div className="absolute inset-0 bg-[#D94E28]/10 pointer-events-none" />
                          <motion.div
                            initial={{ top: "0%" }}
                            animate={{ top: ["0%", "96%", "0%"] }}
                            transition={{
                              duration: 1.5,
                              repeat: Infinity,
                              ease: "easeInOut",
                            }}
                            className="absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent shadow-[0_0_16px_rgba(245,158,11,0.9)] pointer-events-none"
                          />
                        </>
                      )}

                      {/* Exact SVG Bounding Box Overlay with animated corner brackets */}
                      {boundingBoxes.length > 0 && (
                        <motion.svg
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ duration: 0.35 }}
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          {boundingBoxes.map((box, idx) => (
                            <rect
                              key={`${box.label}-${idx}`}
                              x={box.left * 100}
                              y={box.top * 100}
                              width={box.width * 100}
                              height={box.height * 100}
                              fill="rgba(16, 185, 129, 0.1)"
                              stroke="#10B981"
                              strokeWidth="0.95"
                              rx="1.2"
                            />
                          ))}
                        </motion.svg>
                      )}

                      {/* Floating Pill Badges at top-left of each bounding box */}
                      {boundingBoxes.map((box, idx) => (
                        <motion.div
                          key={`pill-${box.label}-${idx}`}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          style={{
                            left: `${Math.min(72, Math.max(2, box.left * 100))}%`,
                            top: `${Math.min(86, Math.max(2, box.top * 100))}%`,
                          }}
                          className="absolute px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-semibold shadow-md pointer-events-none"
                        >
                          {box.label} &middot; {Math.round(box.confidence)}%
                        </motion.div>
                      ))}
                    </div>

                    {isSubmitting && submitPhase && (
                      <div className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-[#FBBF24]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {submitPhase}
                      </div>
                    )}
                  </div>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFilePicked(e.target.files?.[0] || null)}
                  className="hidden"
                />

                {/* Subtle sample rejection trigger */}
                <div className="mt-2.5 flex justify-center">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleTestInvalidItem}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-slate-600 hover:text-[#C2411F] hover:bg-[#FFF2EE] transition-colors disabled:opacity-50"
                  >
                    <Coffee className="w-3.5 h-3.5" />
                    Try sample coffee cup (see fake item get blocked)
                  </button>
                </div>
              </div>

              {/* Quick Presets */}
              <div>
                <div className="text-xs font-medium text-slate-500 mb-2">
                  Quick preset
                </div>
                <div className="flex flex-wrap gap-2">
                  {ITEM_PRESETS.map((preset) => {
                    const active = itemCategory === preset.itemCategory;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setItemCategory(preset.itemCategory);
                          setConditionNotes(preset.notes);
                        }}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                          active
                            ? "bg-slate-900 text-white border-slate-900"
                            : "bg-white text-slate-700 border-[#EAE7E1] hover:border-slate-300"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Form Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#D94E28]/25 focus:border-[#D94E28]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Campus Drop-Off Point
                  </label>
                  <select
                    value={hostelZone}
                    onChange={(e) => setHostelZone(e.target.value)}
                    className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#D94E28]/25 focus:border-[#D94E28]"
                  >
                    {HOSTEL_POINTS.map((point) => (
                      <option key={point} value={point}>
                        {point}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Clothing Type
                  </label>
                  <input
                    type="text"
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#D94E28]/25 focus:border-[#D94E28]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Quantity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    required
                    className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#D94E28]/25 focus:border-[#D94E28]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Condition Notes
                </label>
                <input
                  type="text"
                  value={conditionNotes}
                  onChange={(e) => setConditionNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#EAE7E1] bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#D94E28]/25 focus:border-[#D94E28]"
                />
              </div>

              <Magnet padding={30} magnetStrength={0.25} maxOffset={8} className="w-full">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="relative w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#C2411F] hover:bg-[#A33417] disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-colors overflow-hidden"
                >
                  <BorderBeam
                    duration={6}
                    colorFrom="#F59E0B"
                    colorTo="#FFFFFF"
                    borderWidth={1}
                  />
                  <span className="relative z-10 inline-flex items-center gap-2">
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {submitPhase || "Checking..."}
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        Verify &amp; Donate Blankets/Jackets
                      </>
                    )}
                  </span>
                </button>
              </Magnet>
            </form>
          </div>

          {/* RIGHT COLUMN: Friendly Result Card with ClickSpark celebration */}
          <div ref={resultRef} className="lg:col-span-6">
            <ClickSpark
              ref={sparkRef}
              sparkColor={["#10B981", "#F59E0B", "#D94E28"]}
              sparkCount={14}
              sparkRadius={28}
              duration={520}
            >
              <AnimatePresence mode="wait">
                {!result ? (
                  <motion.div
                    key="empty-state"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-6 sm:p-8 shadow-card"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-[#FFF2EE] text-[#D94E28] flex items-center justify-center mb-4">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      Instant AI warmth check
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Every donation is checked automatically before volunteers
                      drive out to pick it up.
                    </p>

                    <div className="mt-6 space-y-3.5">
                      {[
                        {
                          title: "Blocks non-clothing items",
                          desc: "Coffee cups, electronics, or unrelated photos are stopped immediately.",
                        },
                        {
                          title: "Stops duplicate photos",
                          desc: "Exact photo matches are detected automatically so nothing gets counted twice.",
                        },
                        {
                          title: "Matches the coldest shelter",
                          desc: "Routes your coat or blanket to tonight's highest-priority Hyderabad shelter.",
                        },
                      ].map((item) => (
                        <div
                          key={item.title}
                          className="flex items-start gap-3 rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-3.5"
                        >
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {item.desc}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="result-state"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-6 sm:p-8 shadow-card space-y-6"
                  >
                    {/* Human Result Banner */}
                    <div
                      className={`rounded-2xl border p-5 ${
                        isApproved
                          ? "bg-emerald-50/70 border-emerald-200"
                          : "bg-rose-50/80 border-rose-200"
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isApproved
                              ? "bg-emerald-600 text-white"
                              : "bg-rose-600 text-white"
                          }`}
                        >
                          {isApproved ? (
                            <ShieldCheck className="w-5 h-5" />
                          ) : (
                            <ShieldAlert className="w-5 h-5" />
                          )}
                        </div>
                        <div>
                          <div
                            className={`text-xs font-semibold uppercase tracking-wider ${
                              isApproved ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {isApproved
                              ? isNoPhoto
                                ? "Saved for review"
                                : "Donation verified"
                              : isDuplicate
                              ? "Duplicate photo blocked"
                              : "Not warm clothes"}
                          </div>
                          <p className="mt-1 font-display text-lg font-bold text-slate-900 leading-snug">
                            {getFriendlyHeadline()}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Clean 3-Step Visual Progress Strip */}
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: "Photo Checked", passed: true },
                        {
                          label: "AI Verified",
                          passed: isApproved && !isNoPhoto,
                          muted: isNoPhoto,
                        },
                        { label: "Shelter Matched", passed: isApproved },
                      ].map((step) => (
                        <div
                          key={step.label}
                          className={`rounded-xl border px-3 py-2.5 flex items-center gap-2 text-xs font-semibold ${
                            step.passed
                              ? "bg-emerald-50/60 border-emerald-200 text-emerald-800"
                              : step.muted
                              ? "bg-amber-50/60 border-amber-200 text-amber-800"
                              : "bg-rose-50/60 border-rose-200 text-rose-800"
                          }`}
                        >
                          {step.passed ? (
                            <Check className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <X className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{step.label}</span>
                        </div>
                      ))}
                    </div>

                    {/* Key Summary Details + Why This Shelter Chips */}
                    {isApproved && result.pledge && (() => {
                      const matched = shelters.find(
                        (s) => s.shelterId === result.pledge?.recommendedShelterId
                      );
                      return (
                        <div className="space-y-3">
                          <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-3.5">
                              <div className="text-xs text-slate-500">
                                Warmth Grade
                              </div>
                              <div className="mt-0.5 font-display text-lg font-bold text-slate-900">
                                {result.pledge.warmthGrade}
                              </div>
                              <div className="text-xs text-slate-500">
                                {result.pledge.thermalRating}
                              </div>
                            </div>
                            <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-3.5">
                              <div className="text-xs text-slate-500">
                                Matched Shelter
                              </div>
                              <div className="mt-0.5 font-display text-sm font-bold text-slate-900">
                                {result.pledge.recommendedShelter}
                              </div>
                              <div className="text-xs text-slate-500">
                                {result.pledge.status === "AUTO_VERIFIED"
                                  ? "Auto-verified by AI"
                                  : "Queued for review"}
                              </div>
                            </div>
                          </div>
                          <WhyShelterChips
                            shelterName={result.pledge.recommendedShelter}
                            tempC={
                              result.pledge.weatherAdvisory?.tempC ??
                              matched?.effectiveTempC ??
                              15
                            }
                            remainingNeed={matched?.remainingNeed ?? 8}
                            distanceKm={matched?.distanceKm ?? 3.4}
                          />
                        </div>
                      );
                    })()}

                    {/* Live Anti-Thin-Shawl Weather Advisory */}
                    {(result.weatherAdvisory ||
                      result.pledge?.weatherAdvisory) && (
                      <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-3.5 text-xs text-slate-700 flex items-start gap-2.5">
                        <Sparkles className="w-4 h-4 text-[#C2411F] shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-slate-900">
                            Weather Triage Advisory (
                            {(result.weatherAdvisory ||
                              result.pledge?.weatherAdvisory)?.tempC}
                            °C tonight)
                          </div>
                          <div className="mt-0.5 leading-relaxed">
                            {
                              (result.weatherAdvisory ||
                                result.pledge?.weatherAdvisory)?.message
                            }
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Re-test duplicate helper when photo was approved */}
                    {isApproved && selectedFile && (
                      <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5 text-xs text-amber-900">
                        Want to test duplicate-photo defense? Click{" "}
                        <strong>Verify &amp; Donate Blankets/Jackets</strong>{" "}
                        again with this exact photo to see the repeat blocked.
                      </div>
                    )}

                    {isApproved && (
                      <Link
                        href="/race-lab"
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors"
                      >
                        Continue to Volunteer Pickups
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    )}

                    {/* Collapsible Technical Details Accordion (closed by default) */}
                    <div className="border-t border-[#EAE7E1] pt-4">
                      <button
                        type="button"
                        onClick={() => setIsTechOpen((v) => !v)}
                        className="w-full flex items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900 py-1"
                      >
                        <span>
                          For Judges &amp; Developers (AI tags &amp; API output)
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${
                            isTechOpen ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {isTechOpen && (
                        <div className="mt-3 space-y-3">
                          {detectedLabels.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {detectedLabels.slice(0, 8).map((lbl) => (
                                <span
                                  key={lbl.name}
                                  className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700"
                                >
                                  {lbl.name}: {lbl.confidence.toFixed(1)}%
                                </span>
                              ))}
                            </div>
                          )}
                          <pre className="rounded-xl bg-[#0B1120] text-slate-200 p-4 text-[11px] font-mono overflow-x-auto max-h-64">
                            {JSON.stringify(result, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </ClickSpark>
          </div>
        </div>
        <GuidedStepBar
          currentStep={1}
          nextHref="/race-lab"
          nextLabel="Next Step: Volunteer"
          nextHint="See how one volunteer claims this batch even if 25 tap together."
        />
      </main>

      <SiteFooter onReset={handleReset} isResetting={isResetting} />
    </div>
  );
}
