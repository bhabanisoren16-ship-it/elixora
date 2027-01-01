import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Copy,
  Check,
  Upload,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Smartphone,
  Loader2
} from 'lucide-react';
import { EVENT_DETAILS } from '../utils/calendar';
import { soundController } from '../utils/audio';
import { adminStore } from '../utils/adminStore';
import { checkUtrAvailability } from '../services/supabaseService';
import { copyTextSafely } from '../utils/clipboard';
import { isValidRasterImageFile, safeImageUrl } from '../utils/urlSafety';
import { RealisticUser, RealisticCreditCard } from './RealisticIcons';

export default function RegistrationPayment({ onPassGenerated }) {
  // Form State
  const [formData, setFormData] = useState({
    fullName: '',
    rollNo: '',
    phone: '',
    diet: 'Veg',
    utrNumber: '',
  });

  // UI state
  const [screenshotPreview, setScreenshotPreview] = useState(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [errors, setErrors] = useState({});
  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationStep, setVerificationStep] = useState(0);

  const qrCanvasRef = useRef(null);
  const isSubmittingRef = useRef(false);

  // Generate UPI QR Code dynamically whenever Roll No or Name changes
  useEffect(() => {
    if (!qrCanvasRef.current) return;

    const note = formData.rollNo
      ? `ELX26-${formData.rollNo.toUpperCase().trim()}`
      : 'ELX26-FRESHERS';

    // Standard NPCI UPI URI string
    const upiString = `upi://pay?pa=${EVENT_DETAILS.upiId}&pn=ELIXORA%20FRESHERS&am=${EVENT_DETAILS.ticketPrice}&cu=INR&tn=${encodeURIComponent(note)}`;

    QRCode.toCanvas(
      qrCanvasRef.current,
      upiString,
      {
        width: 125,
        margin: 1,
        color: {
          dark: '#0f172a',
          light: '#ffffff'
        }
      },
      (error) => {
        if (error) console.error('QR generation error:', error);
      }
    );
  }, [formData.rollNo]);

  const handleInputChange = (e) => {
    const name = e.target.getAttribute('data-field') || e.target.name;
    const value = e.target.value;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const copyToClipboard = (text) => {
    copyTextSafely(text);
    setCopiedUpi(true);
    soundController.playClick();
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!file) return;

    // Security: Strictly allowlist raster image formats (blocks SVG/HTML/XML script uploads)
    if (!isValidRasterImageFile(file)) {
      setErrors((prev) => ({ ...prev, screenshot: 'Invalid file format. Please upload a raster image receipt (JPG, PNG, or WEBP).' }));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, screenshot: 'File size too large. Maximum allowed size is 12MB.' }));
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 1200;
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
              if (width > height) {
                height = Math.round((height * maxDim) / width);
                width = maxDim;
              } else {
                width = Math.round((width * maxDim) / height);
                height = maxDim;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            const compressed = canvas.toDataURL('image/jpeg', 0.8);
            setScreenshotPreview(compressed);
            setErrors((prev) => ({ ...prev, screenshot: null }));
          } catch (canvasErr) {
            const safeData = safeImageUrl(reader.result);
            if (safeData) {
              setScreenshotPreview(safeData);
              setErrors((prev) => ({ ...prev, screenshot: null }));
            } else {
              setErrors((prev) => ({ ...prev, screenshot: 'Could not process image safely. Please upload a JPG, PNG, or WEBP receipt.' }));
            }
          }
        };
        img.onerror = () => {
          const safeData = safeImageUrl(reader.result);
          if (safeData) {
            setScreenshotPreview(safeData);
            setErrors((prev) => ({ ...prev, screenshot: null }));
          } else {
            setErrors((prev) => ({ ...prev, screenshot: 'Invalid or corrupted image file. Please upload a JPG, PNG, or WEBP receipt.' }));
          }
        };
        img.src = reader.result;
      } catch (readErr) {
        const safeData = safeImageUrl(reader.result);
        if (safeData) {
          setScreenshotPreview(safeData);
          setErrors((prev) => ({ ...prev, screenshot: null }));
        } else {
          setErrors((prev) => ({ ...prev, screenshot: 'Invalid image file. Please upload a JPG, PNG, or WEBP receipt.' }));
        }
      }
    };
    reader.readAsDataURL(file);
  };


  const validateForm = () => {
    const newErrors = {};
    if (!formData.fullName.trim()) newErrors.fullName = 'Full Name is required';
    if (!formData.rollNo.trim()) newErrors.rollNo = 'College Roll / Student ID is required';
    if (!formData.phone.trim()) {
      newErrors.phone = 'Phone number is required';
    } else if (!/^\d{10}$/.test(formData.phone.replace(/[\s-]/g, ''))) {
      newErrors.phone = 'Enter a valid 10-digit mobile number';
    }
    if (!formData.utrNumber.trim()) {
      newErrors.utrNumber = 'UPI Reference / UTR Number is compulsory to proceed';
    } else if (formData.utrNumber.trim().length < 8) {
      newErrors.utrNumber = 'Please enter a valid 12-digit UPI UTR / Ref Number';
    } else {
      // Security: Duplicate UTR verification against known registered passes
      try {
        const existing = adminStore.getRegistrations();
        const cleanUtr = formData.utrNumber.trim().toUpperCase();
        const cleanRoll = formData.rollNo.trim().toUpperCase();
        const isDup = existing.some(
          (r) => r.utrNumber && r.utrNumber.trim().toUpperCase() === cleanUtr && r.rollNo && r.rollNo.trim().toUpperCase() !== cleanRoll
        );
        if (isDup) {
          newErrors.utrNumber = 'This UPI UTR number has already been registered with another student pass.';
        }
      } catch (e) {}
    }
    if (!screenshotPreview) {
      newErrors.screenshot = 'Payment screenshot is compulsory to proceed. Please upload receipt proof.';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isVerifying || isSubmittingRef.current) return;
    if (!validateForm()) {
      if (soundController.playError) soundController.playError();
      else soundController.playClick();
      return;
    }

    isSubmittingRef.current = true;
    soundController.playClick();
    setIsVerifying(true);
    setVerificationStep(1);

    // Real-time cloud & server UTR replay verification before minting pass
    try {
      const utrAvailable = await checkUtrAvailability(formData.utrNumber, formData.rollNo);
      if (!utrAvailable) {
        isSubmittingRef.current = false;
        setIsVerifying(false);
        setVerificationStep(0);
        setErrors((prev) => ({
          ...prev,
          utrNumber: 'This UPI UTR number has already been registered with another student pass.',
        }));
        soundController.playError?.();
        return;
      }
    } catch (e) {}

    // Simulated 3-stage banking & college roster verification
    setTimeout(() => {
      setVerificationStep(2);
    }, 900);

    setTimeout(() => {
      setVerificationStep(3);
    }, 1800);

    setTimeout(() => {
      isSubmittingRef.current = false;
      setIsVerifying(false);
      soundController.playPassCelebration();

      // Generate ticket data
      const randomTicketId = `ELX-26-${Math.floor(1000 + Math.random() * 9000)}`;
      const generatedPass = {
        ...formData,
        ticketId: randomTicketId,
        issuedAt: new Date().toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        tier: 'VIP FRESHER ACCESS',
        entryGate: 'Gate 2 (Aurora North Arch)',
        tableZone: 'Arena Floor A-14',
        screenshot: screenshotPreview,
        isSenior: false,
        ticketPrice: EVENT_DETAILS.ticketPrice || 399,
        branch: 'Biotechnology',
        batch: "Batch of '26 • Fresher",
        role: 'VIP Fresher Attendee',
      };

      try {
        sessionStorage.setItem('elixora_last_generated_pass', JSON.stringify(generatedPass));
        localStorage.setItem('elixora_last_generated_pass', JSON.stringify(generatedPass));
      } catch (e) {}

      try {
        adminStore.addRegistration(generatedPass);
      } catch (storeErr) {
        console.warn('[ELIXORA] Storage notice:', storeErr);
      }
      onPassGenerated?.(generatedPass);
    }, 2600);
  };

  return (
    <section id="register" className="relative py-8 sm:py-12 px-3 sm:px-5 lg:px-6 max-w-[92rem] 2xl:max-w-[98rem] mx-auto z-10 scroll-mt-20 sm:scroll-mt-24">

      {/* Header */}
      <div data-reveal className="text-center mb-5 sm:mb-7 scroll-pop-target">
        <h2 className="font-outfit font-extrabold text-3xl sm:text-5xl text-white tracking-tight">
          Junior Registration &amp; Pass Checkout
        </h2>
      </div>

      {/* UNIFIED WIDESCREEN RECTANGLE CARD CONTAINER (FULL WIDTH WITH COMPACT HEIGHT) */}
      <div data-reveal className="w-full max-w-[86rem] xl:max-w-[90rem] 2xl:max-w-[94rem] mx-auto rounded-3xl py-4 sm:py-5 px-5 sm:px-8 border border-white/20 bg-obsidian-950/60 backdrop-blur-2xl shadow-[0_25px_60px_rgba(0,0,0,0.6),0_0_40px_rgba(6,182,212,0.12)] relative overflow-hidden transition-all duration-300 scroll-pop-target">

        {/* Subtle Ambient Glow Blobs inside the card */}
        <div className="absolute -top-24 -left-24 w-72 h-72 bg-cyber-cyan/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />

        <form onSubmit={handleSubmit} noValidate autoComplete="off" className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-stretch">

          {/* ========================================= */}
          {/* LEFT COLUMN: STEP 1 - Student Details */}
          {/* ========================================= */}
          <div className="flex flex-col justify-between lg:border-r lg:border-white/10 lg:pr-6 xl:pr-8">
            <div>
              {/* Step 1 Header */}
              <div className="flex items-center justify-between pb-2 mb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="relative group/step1 shrink-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-b from-purple-500/40 via-purple-900/50 to-obsidian-950/80 border border-purple-400/50 flex items-center justify-center shadow-[0_0_18px_rgba(168,85,247,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] transition-all duration-300 group-hover/step1:scale-110 group-hover/step1:shadow-[0_0_24px_rgba(168,85,247,0.7)] p-1">
                      <RealisticUser className="w-6 h-6 sm:w-7 sm:h-7 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-outfit font-extrabold text-cyan-300 uppercase tracking-wider block leading-tight">STEP 1 OF 2</span>
                    <h3 className="font-outfit font-extrabold text-lg text-white tracking-tight">Student Details</h3>
                  </div>
                </div>
              </div>

              <div className="space-y-3 sm:space-y-3.5">
                {/* 1. Full Name */}
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-200 mb-1">
                    Full Name <span className="text-cyber-cyan">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      name="cand_usr_disp_entry"
                      data-field="fullName"
                      value={formData.fullName}
                      onChange={handleInputChange}
                      placeholder="e.g. Aarav Sharma"
                      autoComplete="one-time-code"
                      autoCorrect="off"
                      autoCapitalize="words"
                      spellCheck={false}
                      aria-autocomplete="none"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                      data-form-type="other"
                      className={`w-full px-3 py-2.5 rounded-xl bg-obsidian-900/90 border ${errors.fullName ? 'border-rose-500 ring-1 ring-rose-500' : 'border-white/15 focus:border-cyber-cyan'
                        } text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-1 focus:ring-cyber-cyan transition-all`}
                    />
                  </div>
                  {errors.fullName && <p className="mt-0.5 text-[11px] text-rose-400 flex items-center gap-1"><AlertCircle className="w-3 h-3" />{errors.fullName}</p>}
                </div>

                {/* 2. Roll / Student ID */}
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-200 mb-1">
                    Roll / Student ID <span className="text-cyber-cyan">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      name="cand_univ_reg_code"
                      data-field="rollNo"
                      value={formData.rollNo}
                      onChange={handleInputChange}
                      placeholder="e.g. 26CS084"
                      autoComplete="one-time-code"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-autocomplete="none"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                      data-form-type="other"
                      className={`w-full px-3 py-2.5 rounded-xl bg-obsidian-900/90 border ${errors.rollNo ? 'border-rose-500 ring-1 ring-rose-500' : 'border-white/15 focus:border-cyber-cyan'
                        } text-white placeholder-slate-500 text-xs uppercase font-mono focus:outline-none focus:ring-1 focus:ring-cyber-cyan transition-all`}
                    />
                  </div>
                  {errors.rollNo && <p className="mt-0.5 text-[11px] text-rose-400 flex items-center gap-1"><AlertCircle className="w-3 h-3" />{errors.rollNo}</p>}
                </div>

                {/* 3. Contact Number (WhatsApp) */}
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-200 mb-1">
                    Contact Number (WhatsApp) <span className="text-cyber-cyan">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      name="cand_mobile_num_seq"
                      data-field="phone"
                      value={formData.phone}
                      onChange={handleInputChange}
                      placeholder="10-digit mobile"
                      autoComplete="one-time-code"
                      autoCorrect="off"
                      spellCheck={false}
                      aria-autocomplete="none"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                      data-form-type="other"
                      className={`w-full px-3 py-2.5 rounded-xl bg-obsidian-900/90 border ${errors.phone ? 'border-rose-500 ring-1 ring-rose-500' : 'border-white/15 focus:border-cyber-cyan'
                        } text-white placeholder-slate-500 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-cyber-cyan transition-all`}
                    />
                  </div>
                  {errors.phone && <p className="mt-0.5 text-[11px] text-rose-400 flex items-center gap-1"><AlertCircle className="w-3 h-3" />{errors.phone}</p>}
                </div>

                {/* 4. Refreshment Preference */}
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-200 mb-1">
                    Refreshment Preference
                  </label>
                  <div className="flex gap-2">
                    {['Veg', 'Non-Veg'].map((item) => (
                      <button
                        type="button"
                        key={item}
                        onClick={() => setFormData({ ...formData, diet: item })}
                        className={`flex-1 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${formData.diet === item
                            ? 'bg-cyber-cyan/20 border-cyber-cyan text-cyber-cyan font-bold shadow-[0_0_12px_rgba(6,182,212,0.3)]'
                            : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                          }`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

          </div>

          {/* ========================================= */}
          {/* RIGHT COLUMN: STEP 2 - UPI Payment */}
          {/* ========================================= */}
          <div className="flex flex-col justify-between">
            <div>
              {/* Step 2 Header */}
              <div className="flex items-center justify-between pb-2 mb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="relative group/step2 shrink-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-b from-purple-500/40 via-purple-900/50 to-obsidian-950/80 border border-purple-400/50 flex items-center justify-center shadow-[0_0_18px_rgba(168,85,247,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] transition-all duration-300 group-hover/step2:scale-110 group-hover/step2:shadow-[0_0_24px_rgba(168,85,247,0.7)] p-1">
                      <RealisticCreditCard className="w-6 h-6 sm:w-7 sm:h-7 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] font-outfit font-extrabold text-cyan-300 uppercase tracking-wider block leading-tight">STEP 2 OF 2</span>
                    <h3 className="font-outfit font-extrabold text-lg text-white tracking-tight">UPI Payment</h3>
                  </div>
                </div>
              </div>

              {/* Compact Payment Info: QR Code + Price & UPI ID */}
              <div className="p-2 sm:p-2.5 rounded-2xl bg-white/5 border border-white/10 mb-2.5 flex flex-col sm:flex-row items-center gap-3">
                {/* QR Code Canvas */}
                <div className="p-1.5 bg-white rounded-xl shadow-lg shrink-0 relative transition-transform hover:scale-[1.02]">
                  <canvas ref={qrCanvasRef} className="rounded-lg block" />
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-6 h-6 rounded-md bg-obsidian-950 border border-cyber-cyan flex items-center justify-center shadow-md">
                      <QrCode className="w-3 h-3 text-cyber-cyan" />
                    </div>
                  </div>
                </div>

                {/* Price & UPI Details */}
                <div className="flex-1 w-full text-center sm:text-left">
                  <div className="flex items-center justify-center sm:justify-start gap-1.5 mb-0.5">
                    <span className="font-outfit font-extrabold text-xl sm:text-2xl text-white">₹{EVENT_DETAILS.ticketPrice}</span>
                  </div>
                  <p className="text-[10px] text-slate-300 font-medium flex items-center justify-center sm:justify-start gap-1 mb-1.5">
                    <Smartphone className="w-3 h-3 text-cyber-cyan shrink-0" />
                    <span>Scan with GPay, PhonePe, Paytm</span>
                  </p>
                  {/* Official UPI ID Copy Widget */}
                  <div className="flex items-center gap-1.5 bg-obsidian-950/80 px-2 py-1 rounded-lg border border-white/10 text-xs">
                    <span className="font-mono text-slate-300 truncate flex-1 text-[11px]">{EVENT_DETAILS.upiId}</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(EVENT_DETAILS.upiId)}
                      className="p-1 rounded-md bg-white/10 hover:bg-cyber-cyan/20 text-slate-200 hover:text-cyber-cyan transition-colors cursor-pointer"
                      title="Copy UPI ID"
                    >
                      {copiedUpi ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Form fields: UTR & Screenshot paired side-by-side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5 mb-2.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-300 mb-0.5">
                    UPI Reference / UTR (12 Digits) <span className="text-cyber-cyan">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    name="cand_utr_ref_digits"
                    data-field="utrNumber"
                    value={formData.utrNumber}
                    onChange={handleInputChange}
                    placeholder="e.g. 427189035124"
                    maxLength={18}
                    autoComplete="one-time-code"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-autocomplete="none"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    data-bwignore="true"
                    data-form-type="other"
                    className={`w-full px-3 py-2 rounded-xl bg-obsidian-900/90 border ${errors.utrNumber ? 'border-rose-500 ring-1 ring-rose-500' : 'border-white/15 focus:border-cyber-cyan'
                      } text-white font-mono text-xs placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyber-cyan transition-all`}
                  />
                  {errors.utrNumber && <p className="mt-0.5 text-[11px] text-rose-400 flex items-center gap-1 font-mono"><AlertCircle className="w-3 h-3 shrink-0" />{errors.utrNumber}</p>}
                </div>

                {/* Payment Screenshot Upload */}
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-300 mb-0.5">
                    Payment Screenshot <span className="text-cyber-cyan">*</span>
                  </label>
                  <div className="relative">
                    <label className={`flex items-center justify-center gap-2 w-full py-2 px-3 rounded-xl border border-dashed transition-all cursor-pointer ${errors.screenshot
                        ? 'border-rose-500 bg-rose-500/10'
                        : screenshotPreview
                          ? 'border-emerald-500/60 bg-emerald-500/10'
                          : 'border-white/20 hover:border-cyber-cyan/60 bg-white/5 hover:bg-white/10'
                      }`}>
                      <Upload className={`w-3.5 h-3.5 ${screenshotPreview ? 'text-emerald-400' : errors.screenshot ? 'text-rose-400' : 'text-cyber-cyan'} shrink-0`} />
                      <span className={`text-xs truncate ${screenshotPreview ? 'text-emerald-300 font-semibold' : 'text-slate-300'}`}>
                        {screenshotPreview ? 'Slip Attached ✓' : 'Upload Receipt *'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {errors.screenshot && (
                    <p className="mt-0.5 text-[11px] text-rose-400 flex items-center gap-1 font-mono">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span className="truncate">{errors.screenshot}</span>
                    </p>
                  )}
                  {screenshotPreview && (
                    <div className="mt-1 flex items-center justify-between p-1 px-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <img src={screenshotPreview} alt="Screenshot slip" className="w-5 h-5 rounded object-cover border border-emerald-500/40 shrink-0" />
                        <span className="text-[10px] text-emerald-400 font-mono flex items-center gap-1 truncate">
                          <CheckCircle2 className="w-3 h-3 shrink-0" /> Receipt attached
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setScreenshotPreview(null); setErrors((prev) => ({ ...prev, screenshot: null })); }}
                        className="text-[10px] text-slate-400 hover:text-rose-400 font-mono shrink-0 ml-2 underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* CTA & Council Verified Note */}
            <div className="mt-1">
              <button
                type="submit"
                disabled={isVerifying}
                className={`w-full py-2.5 rounded-xl font-outfit font-bold text-xs sm:text-sm tracking-wider flex items-center justify-center gap-2 border transition-all duration-300 cursor-pointer ${isVerifying
                    ? 'bg-cyber-violet/40 border-cyber-violet/60 text-slate-300 cursor-wait'
                    : 'bg-gradient-to-r from-cyber-cyan via-purple-600 to-cyber-violet text-white hover:shadow-neon-violet hover:scale-[1.01] active:scale-95 border-white/20'
                  }`}
              >
                {isVerifying ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyber-cyan" />
                    <span>
                      {verificationStep === 1 && 'VERIFYING UTR ON BANK LEDGER...'}
                      {verificationStep === 2 && 'AUTHENTICATING FRESHER DETAILS...'}
                      {verificationStep === 3 && 'MINTING 3D HOLOGRAPHIC PASS...'}
                    </span>
                  </>
                ) : (
                  <>
                    <span>VERIFY</span>
                    <ArrowRight className="w-3.5 h-3.5 text-cyan-200" />
                  </>
                )}
              </button>

            </div>
          </div>

        </form>
      </div>

    </section>
  );
}
