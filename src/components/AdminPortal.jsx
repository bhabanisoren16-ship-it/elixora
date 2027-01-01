import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  Unlock, 
  Search, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  CreditCard, 
  AlertTriangle, 
  ExternalLink, 
  Plus, 
  Trash2, 
  RefreshCw, 
  Ticket, 
  FileSpreadsheet, 
  Eye, 
  LogOut, 
  X, 
  Check, 
  Copy, 
  ChevronRight, 
  Megaphone, 
  BadgeCheck, 
  SlidersHorizontal,
  GraduationCap,
  KeyRound,
  UserPlus,
  Zap,
  Calendar,
  Save,
  Users,
  Settings,
  Edit3,
  Image,
  Download
} from 'lucide-react';
import { adminStore } from '../utils/adminStore';
import { soundController } from '../utils/audio';
import { copyTextSafely } from '../utils/clipboard';
import { safeExternalUrl, safeImageUrl } from '../utils/urlSafety';
import { RealisticCalendar, RealisticClock, RealisticMapPin, RealisticCompass, RealisticNavigation, RealisticShieldCheck, RealisticUser, RealisticGraduationCap, RealisticCreditCard } from './RealisticIcons';

export default function AdminPortal({ isOpen, onClose, onOpenTicket }) {
  // Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState(() => adminStore.isAuthenticated());
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isVerifyingAuth, setIsVerifyingAuth] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [lockout, setLockout] = useState(() => adminStore.getLockoutStatus?.() || { isLocked: false, remainingSeconds: 0, attemptsLeft: 5 });

  useEffect(() => {
    if (!lockout.isLocked) return;
    const interval = setInterval(() => {
      const status = adminStore.getLockoutStatus?.() || { isLocked: false, remainingSeconds: 0, attemptsLeft: 5 };
      setLockout(status);
      if (!status.isLocked) {
        clearInterval(interval);
        setAuthError('');
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [lockout.isLocked]);

  // Active Tab: 'overview' | 'registrations' | 'roster' | 'settings'
  const [activeTab, setActiveTab] = useState('overview');

  // Live Data State
  const [registrations, setRegistrations] = useState(() => adminStore.getRegistrations());
  const [roster, setRoster] = useState(() => adminStore.getSeniorRoster());
  const [settings, setSettings] = useState(() => adminStore.getSettings());
  const [stats, setStats] = useState(() => adminStore.getStats());

  // Real-time Clock
  const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString('en-IN', { hour12: true }));

  // Registration Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('ALL'); // ALL, FRESHER, SENIOR
  const [filterStatus, setFilterStatus] = useState('ALL'); // ALL, VERIFIED, PENDING, REJECTED
  const [filterCheckIn, setFilterCheckIn] = useState('ALL'); // ALL, CHECKED_IN, NOT_CHECKED_IN
  const [filterDiet, setFilterDiet] = useState('ALL'); // ALL, VEG, NON_VEG

  // Modals & Drawers
  const [selectedProof, setSelectedProof] = useState(null); // Registration object for receipt modal
  const [isAddPassOpen, setIsAddPassOpen] = useState(false);
  const [isAddSeniorOpen, setIsAddSeniorOpen] = useState(false);
  const [rejectingItem, setRejectingItem] = useState(null); // ticketId for rejection prompt
  const [rejectionReason, setRejectionReason] = useState('');
  const [editingItem, setEditingItem] = useState(null); // Registration object being edited
  const [editingSenior, setEditingSenior] = useState(null); // Senior roster object being edited
  const [copiedId, setCopiedId] = useState(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState('');


  // New Pass Manual Form
  const [manualPass, setManualPass] = useState({
    fullName: '',
    rollNo: '',
    phone: '',
    email: '',
    isSenior: false,
    diet: 'Veg',
    utrNumber: '',
    ticketPrice: 399,
    status: 'VERIFIED'
  });

  // New Senior Roster Form
  const [newSenior, setNewSenior] = useState({
    rollNo: '',
    name: '',
    branch: 'Biotechnology',
    batch: "Batch of '25 • Senior"
  });

  // Broadcast settings draft
  const [broadcastDraft, setBroadcastDraft] = useState(settings?.broadcastMessage || '');
  const [broadcastActiveDraft, setBroadcastActiveDraft] = useState(settings?.broadcastActive ?? false);

  // Official Schedule & Venue Management Draft
  const [scheduleDraft, setScheduleDraft] = useState({
    isDateVenueAnnounced: settings?.isDateVenueAnnounced ?? false,
    eventHumanDate: settings?.eventHumanDate || 'Saturday, October 24, 2026',
    eventDateIso: settings?.eventDateIso || '2026-10-24T18:30:00+05:30',
    eventTimeRange: settings?.eventTimeRange || '06:30 PM - 07:45 PM',
    eventTimingLabel: settings?.eventTimingLabel || 'Entry & Red Carpet',
    venueTitle: settings?.venueTitle || 'Grand Aurora Arena',
    venueSubtitle: settings?.venueSubtitle || 'Tech Campus Main Quadrangle & Open Air Amphitheatre.',
    venueSectorTag: settings?.venueSectorTag || 'AURORA ARENA • SECTOR 4',
    venueCoordinates: settings?.venueCoordinates || '28.5355° N, 77.3910° E',
    venueGateTag: settings?.venueGateTag || 'NORTH GATE',
    transitPoint1: settings?.transitPoint1 || 'Metro Line 3',
    transitPoint2: settings?.transitPoint2 || 'Gate 2 Drop',
    venueMapsUrl: settings?.venueMapsUrl || 'https://maps.google.com/?q=Tech+Campus+Grand+Arena',
    teaserBadge: settings?.teaserBadge || 'OFFICIAL SCHEDULE & VENUE',
    teaserTitle: settings?.teaserTitle || 'Yet to be announced',
    teaserMessage: settings?.teaserMessage?.replace(/,?\s*red carpet timings,?\s*and\s*/i, ' and ') || 'The official event date and secret venue coordinates will be revealed soon.',
    teaserPill: settings?.teaserPill || 'Dropping Soon • Keep An Eye Out',
  });
  const [schedulePreviewTab, setSchedulePreviewTab] = useState('auto'); // 'auto' | 'unlocked' | 'locked'

  // Google Sheets & Excel Online Sync State
  const [sheetsWebhookDraft, setSheetsWebhookDraft] = useState(settings?.sheetsWebhookUrl || '');
  const [sheetsSpreadsheetDraft, setSheetsSpreadsheetDraft] = useState(settings?.sheetsSpreadsheetUrl || '');
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [isSyncingSupabase, setIsSyncingSupabase] = useState(false);
  const [showScriptModal, setShowScriptModal] = useState(false);

  // Sync with storage changes and tick clock
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString('en-IN', { hour12: true }));
    }, 1000);

    const handleStorageUpdate = (e) => {
      const key = e?.detail?.key;
      if (!key || key === 'elixora_registrations_v4') {
        const fresh = adminStore.getRegistrations();
        setRegistrations(fresh);
        setStats(adminStore.getStats(fresh));
      }
      if (!key || key === 'elixora_senior_roster_v3') {
        setRoster(adminStore.getSeniorRoster());
      }
      if (!key || key === 'elixora_admin_settings_v3') {
        const newSettings = adminStore.getSettings();
        setSettings(newSettings);
        setSheetsWebhookDraft(newSettings.sheetsWebhookUrl || '');
        setSheetsSpreadsheetDraft(newSettings.sheetsSpreadsheetUrl || '');
        setScheduleDraft({
          isDateVenueAnnounced: newSettings.isDateVenueAnnounced ?? false,
          eventHumanDate: newSettings.eventHumanDate || 'Saturday, October 24, 2026',
          eventDateIso: newSettings.eventDateIso || '2026-10-24T18:30:00+05:30',
          eventTimeRange: newSettings.eventTimeRange || '06:30 PM - 07:45 PM',
          eventTimingLabel: newSettings.eventTimingLabel || 'Entry & Red Carpet',
          venueTitle: newSettings.venueTitle || 'Grand Aurora Arena',
          venueSubtitle: newSettings.venueSubtitle || 'Tech Campus Main Quadrangle & Open Air Amphitheatre.',
          venueSectorTag: newSettings.venueSectorTag || 'AURORA ARENA • SECTOR 4',
          venueCoordinates: newSettings.venueCoordinates || '28.5355° N, 77.3910° E',
          venueGateTag: newSettings.venueGateTag || 'NORTH GATE',
          transitPoint1: newSettings.transitPoint1 || 'Metro Line 3',
          transitPoint2: newSettings.transitPoint2 || 'Gate 2 Drop',
          venueMapsUrl: newSettings.venueMapsUrl || 'https://maps.google.com/?q=Tech+Campus+Grand+Arena',
          teaserBadge: newSettings.teaserBadge || 'OFFICIAL SCHEDULE & VENUE',
          teaserTitle: newSettings.teaserTitle || 'Yet to be announced',
          teaserMessage: newSettings.teaserMessage?.replace(/,?\s*red carpet timings,?\s*and\s*/i, ' and ') || 'The official event date and secret venue coordinates will be revealed soon.',
          teaserPill: newSettings.teaserPill || 'Dropping Soon • Keep An Eye Out',
        });
      }
    };

    window.addEventListener('elixora_admin_update', handleStorageUpdate);
    return () => {
      clearInterval(timer);
      window.removeEventListener('elixora_admin_update', handleStorageUpdate);
    };
  }, []);

  // Update stats whenever registrations change without triggering store mutations
  useEffect(() => {
    setStats(adminStore.getStats(registrations));
  }, [registrations]);

  // On mount or auth, immediately fetch fresh live records from Supabase
  useEffect(() => {
    if (isOpen) {
      adminStore.refreshFromBackend?.().then((liveList) => {
        if (Array.isArray(liveList)) {
          setRegistrations(liveList);
        }
      }).catch(() => {});
    }
  }, [isOpen, isAuthenticated]);

  // Flash action notification
  const notifySuccess = (msg) => {
    setActionSuccessMsg(msg);
    setTimeout(() => setActionSuccessMsg(''), 3000);
  };

  // Login handler with brute-force lockout guard
  const handleLogin = (e) => {
    e?.preventDefault();
    const currentLockout = adminStore.getLockoutStatus?.() || { isLocked: false };
    if (currentLockout.isLocked) {
      setLockout(currentLockout);
      setAuthError(`Security Lockout Active: Too many failed attempts. Try again in ${Math.ceil(currentLockout.remainingSeconds / 60)} minute(s).`);
      soundController.playError?.();
      return;
    }

    if (!passcode.trim()) {
      setAuthError('Please enter the administrative master passcode.');
      return;
    }

    setAuthError('');
    setIsVerifyingAuth(true);

    setTimeout(() => {
      setIsVerifyingAuth(false);
      const res = adminStore.login(passcode, rememberMe);
      if (res && res.success) {
        setIsAuthenticated(true);
        soundController.playSuccess?.();
        notifySuccess('Authenticated successfully. Welcome to Command Nexus!');
      } else {
        const status = adminStore.getLockoutStatus?.() || { isLocked: false };
        setLockout(status);
        const errMsg = res?.message || 'Invalid Master Passcode. Access Denied.';
        setAuthError(errMsg);
        soundController.playError?.();
      }
    }, 400);
  };

  const handleLogout = () => {
    adminStore.logout();
    setIsAuthenticated(false);
    setPasscode('');
    soundController.playClick?.();
  };

  const handleCopy = (text, id) => {
    copyTextSafely(text);
    setCopiedId(id);
    soundController.playClick?.();
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Action handlers
  const handleApprove = (ticketId) => {
    adminStore.approveRegistration(ticketId);
    setRegistrations(adminStore.getRegistrations());
    notifySuccess(`Pass ${ticketId} approved & verified!`);
    soundController.playSuccess?.();
  };

  const handleInitiateReject = (item) => {
    setRejectingItem(item);
    setRejectionReason('Payment reference or screenshot could not be verified.');
  };

  const handleConfirmReject = () => {
    if (!rejectingItem) return;
    adminStore.rejectRegistration(rejectingItem.ticketId, rejectionReason);
    setRegistrations(adminStore.getRegistrations());
    setRejectingItem(null);
    setRejectionReason('');
    notifySuccess(`Pass ${rejectingItem.ticketId} marked as Rejected.`);
    soundController.playError?.();
  };

  const handleToggleCheckIn = (ticketId) => {
    const updated = adminStore.toggleCheckIn(ticketId, 'Gate 2 (Aurora North Arch)');
    setRegistrations(adminStore.getRegistrations());
    if (updated?.checkedIn) {
      soundController.playSuccess?.();
      notifySuccess(`Check-In Confirmed for ${updated.fullName} (${updated.ticketId})`);
    } else {
      soundController.playClick?.();
      notifySuccess(`Check-In Reverted for ${ticketId}`);
    }
  };

  const handleDelete = async (targetItemOrTicketId, rowIndex = -1, name = '', rollNo = '') => {
    let target = targetItemOrTicketId;
    if (typeof targetItemOrTicketId === 'string') {
      target = registrations.find(
        (r) => (r._id && r._id === targetItemOrTicketId) || r.ticketId === targetItemOrTicketId || (rollNo && r.rollNo === rollNo)
      ) || {
        _id: targetItemOrTicketId,
        ticketId: targetItemOrTicketId,
        fullName: name,
        rollNo: rollNo,
      };
    }
    if (!target) return;

    // 1. Immediately remove from local store, UI & Supabase in real time
    const deletePromise = adminStore.deleteRegistration(target, null, rowIndex);

    // Refresh state directly from adminStore to guarantee 100% sync
    const remaining = adminStore.getRegistrations();
    setRegistrations(remaining);
    setStats(adminStore.getStats());

    const displayName = target.fullName || target.rollNo || (target.ticketId && target.ticketId !== '-' ? target.ticketId : 'Registration row');
    notifySuccess(`Registration "${displayName}" deleted.`);
    soundController.playClick?.();

    try {
      await deletePromise;
    } catch (err) {
      console.warn('[ELIXORA Admin] Real-time Supabase delete note:', err);
    }
  };

  const handleSaveEdit = (e) => {
    e.preventDefault();
    if (!editingItem) return;
    const cleanRoll = (editingItem.rollNo || '').trim().toUpperCase();
    const updatedData = {
      ...editingItem,
      rollNo: cleanRoll,
      ticketPrice: Number(editingItem.ticketPrice) || (editingItem.isSenior ? 600 : 399),
      role: editingItem.isSenior ? 'Senior VIP Pass' : 'VIP Fresher Access',
      tier: editingItem.isSenior ? 'SENIOR VIP COUNCIL ACCESS' : 'VIP FRESHER ACCESS',
      entryGate: editingItem.isSenior ? 'Gate 1 (Presidential Arch)' : 'Gate 2 (Aurora North Arch)',
    };
    adminStore.updateRegistration(editingItem.ticketId, updatedData);
    setRegistrations(adminStore.getRegistrations());
    setEditingItem(null);
    notifySuccess(`Saved changes for ${editingItem.fullName} (${cleanRoll}).`);
    soundController.playSuccess?.();
  };

  const handleDeleteSenior = (rollNo, name) => {
    adminStore.deleteSeniorFromRoster(rollNo);
    setRoster(adminStore.getSeniorRoster());
    notifySuccess(`Senior "${name}" (${rollNo}) removed from roster.`);
    soundController.playClick?.();
  };

  const handleSaveSeniorEdit = (e) => {
    e.preventDefault();
    if (!editingSenior) return;
    const cleanRoll = (editingSenior.rollNo || '').trim().toUpperCase();
    if (!cleanRoll || !editingSenior.name?.trim()) {
      alert('Please fill at least the Senior Name and Roll Number.');
      return;
    }
    adminStore.updateSeniorInRoster(editingSenior.originalRollNo, cleanRoll, {
      name: editingSenior.name.trim(),
      branch: editingSenior.branch || 'Biotechnology',
      batch: editingSenior.batch || "Batch of '25 • Senior",
    });
    setRoster(adminStore.getSeniorRoster());
    setEditingSenior(null);
    notifySuccess(`Updated senior "${editingSenior.name}" (${cleanRoll}).`);
    soundController.playSuccess?.();
  };


  // Add Manual Pass
  const handleCreateManualPass = (e) => {
    e.preventDefault();
    if (!manualPass.fullName.trim() || !manualPass.rollNo.trim()) {
      alert('Please fill at least the Full Name and Roll Number.');
      return;
    }

    const resolvedUtr = (manualPass.utrNumber || '').trim() || `MANUAL${Date.now().toString().slice(-8)}`;
    const newPass = adminStore.addRegistration({
      ...manualPass,
      utrNumber: resolvedUtr,
      ticketPrice: manualPass.isSenior ? 600 : 399,
      tier: manualPass.isSenior ? 'SENIOR VIP COUNCIL ACCESS' : 'VIP FRESHER ACCESS',
      entryGate: manualPass.isSenior ? 'Gate 1 (Presidential Arch)' : 'Gate 2 (Aurora North Arch)',
      tableZone: manualPass.isSenior ? 'VIP Lounge' : 'Arena Floor',
      issuedAt: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    });

    setRegistrations(adminStore.getRegistrations());
    setIsAddPassOpen(false);
    setManualPass({
      fullName: '',
      rollNo: '',
      phone: '',
      email: '',
      isSenior: false,
      diet: 'Veg',
      utrNumber: '',
      ticketPrice: 399,
      status: 'VERIFIED'
    });
    notifySuccess(`Created official pass ${newPass.ticketId} for ${newPass.fullName}!`);
  };

  // Add Senior to Roster
  const handleAddSenior = (e) => {
    e.preventDefault();
    if (!newSenior.rollNo.trim() || !newSenior.name.trim()) {
      alert('Please enter Roll Number and Senior Name.');
      return;
    }

    adminStore.addSeniorToRoster(newSenior.rollNo, newSenior);
    setRoster(adminStore.getSeniorRoster());
    setIsAddSeniorOpen(false);
    setNewSenior({
      rollNo: '',
      name: '',
      branch: 'Biotechnology',
      batch: "Batch of '25 • Senior"
    });
    notifySuccess(`Senior ${newSenior.name} (${newSenior.rollNo}) added to authorized roster.`);
  };

  // Save broadcast announcement
  const handleSaveBroadcast = () => {
    adminStore.saveSettings({
      broadcastMessage: broadcastDraft,
      broadcastActive: broadcastActiveDraft,
    });
    setSettings(adminStore.getSettings());
    notifySuccess('Website broadcast banner updated live!');
  };

  // Official Schedule & Venue Handlers
  const handleToggleScheduleAnnounced = () => {
    const nextState = !settings.isDateVenueAnnounced;
    adminStore.saveSettings({ isDateVenueAnnounced: nextState });
    const newSettings = adminStore.getSettings();
    setSettings(newSettings);
    setScheduleDraft((prev) => ({ ...prev, isDateVenueAnnounced: nextState }));
    if (nextState) {
      soundController.playSuccess?.();
      notifySuccess('🎉 Official Schedule & Venue UNLOCKED! Date, timings, venue and maps are now publicly visible.');
    } else {
      soundController.playClick?.();
      notifySuccess('🔒 Schedule & Venue LOCKED! Public view is now masked with "Yet to be announced" teaser.');
    }
  };

  const handleSaveScheduleDraft = (e) => {
    e?.preventDefault();
    adminStore.saveSettings(scheduleDraft);
    setSettings(adminStore.getSettings());
    soundController.playSuccess?.();
    notifySuccess('✅ Schedule, date, venue & teaser details updated live!');
  };

  const handleResetScheduleToDefaults = () => {
    if (window.confirm('Reset all schedule, date, timings and venue fields back to official defaults?')) {
      const defaults = {
        isDateVenueAnnounced: false,
        eventHumanDate: 'Saturday, October 24, 2026',
        eventDateIso: '2026-10-24T18:30:00+05:30',
        eventTimeRange: '06:30 PM - 07:45 PM',
        eventTimingLabel: 'Entry & Red Carpet',
        venueTitle: 'Grand Aurora Arena',
        venueSubtitle: 'Tech Campus Main Quadrangle & Open Air Amphitheatre.',
        venueSectorTag: 'AURORA ARENA • SECTOR 4',
        venueCoordinates: '28.5355° N, 77.3910° E',
        venueGateTag: 'NORTH GATE',
        transitPoint1: 'Metro Line 3',
        transitPoint2: 'Gate 2 Drop',
        venueMapsUrl: 'https://maps.google.com/?q=Tech+Campus+Grand+Arena',
        teaserBadge: 'OFFICIAL SCHEDULE & VENUE',
        teaserTitle: 'Yet to be announced',
        teaserMessage: 'The official event date and secret venue coordinates will be revealed soon.',
        teaserPill: 'Dropping Soon • Keep An Eye Out',
      };
      adminStore.saveSettings(defaults);
      setSettings(adminStore.getSettings());
      setScheduleDraft(defaults);
      notifySuccess('Schedule and venue reset to defaults.');
    }
  };

  // Save Google Sheets & Excel Online configuration
  const handleSaveSheetsConfig = () => {
    adminStore.saveSettings({
      sheetsWebhookUrl: sheetsWebhookDraft.trim(),
      sheetsSpreadsheetUrl: sheetsSpreadsheetDraft.trim(),
    });
    setSettings(adminStore.getSettings());
    notifySuccess('Google Sheets & Excel sync configuration saved!');
  };

  const handleSyncAllToSheets = async () => {
    if (!sheetsWebhookDraft.trim()) {
      alert('Please enter your Google Apps Script Webhook URL first.');
      return;
    }
    setIsSyncingSheets(true);
    const count = await adminStore.syncAllToOnlineSheet();
    setIsSyncingSheets(false);
    notifySuccess(`Sync signal sent! Processed ${count} attendee registrations to online sheet.`);
  };

  const handleSyncAllToSupabase = async () => {
    setIsSyncingSupabase(true);
    soundController.playClick?.();
    try {
      const count = await adminStore.syncAllToSupabase();
      notifySuccess(`⚡ Successfully synced ${count} attendee registrations to Supabase database!`);
      soundController.playSuccess?.();
    } catch (err) {
      notifySuccess(`⚠️ Supabase sync notice: ${err.message || err}`);
    } finally {
      setIsSyncingSupabase(false);
    }
  };

  // Reset all attendee and transaction data
  const handleResetData = async () => {
    if (window.confirm('⚠️ Are you sure you want to RESET ALL REGISTRATION DATA? All attendee tickets, check-in statuses, and revenue records will be wiped back to 0.')) {
      await adminStore.clearAllRegistrations();
      setRegistrations([]);
      setStats(adminStore.getStats([]));
      notifySuccess('All attendee data and revenue records have been wiped clean (0 registrations). Ready for live launch!');
    }
  };

  // Filtered registrations
  const filteredRegistrations = useMemo(() => {
    return registrations.filter((item) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = item.fullName?.toLowerCase().includes(q);
        const matchesRoll = item.rollNo?.toLowerCase().includes(q);
        const matchesTicket = item.ticketId?.toLowerCase().includes(q);
        const matchesPhone = item.phone?.toLowerCase().includes(q);
        const matchesUtr = item.utrNumber?.toLowerCase().includes(q);
        if (!matchesName && !matchesRoll && !matchesTicket && !matchesPhone && !matchesUtr) {
          return false;
        }
      }

      // Filter Category
      if (filterType === 'FRESHER' && item.isSenior) return false;
      if (filterType === 'SENIOR' && !item.isSenior) return false;

      // Filter Status
      if (filterStatus !== 'ALL' && item.status !== filterStatus) return false;

      // Filter CheckIn
      if (filterCheckIn === 'CHECKED_IN' && !item.checkedIn) return false;
      if (filterCheckIn === 'NOT_CHECKED_IN' && item.checkedIn) return false;

      // Filter Diet
      if (filterDiet !== 'ALL' && item.diet !== filterDiet) return false;

      return true;
    });
  }, [registrations, searchQuery, filterType, filterStatus, filterCheckIn, filterDiet]);

  // Senior roster list augmented with registration state
  const seniorRosterList = useMemo(() => {
    return Object.entries(roster).map(([roll, data]) => {
      const reg = registrations.find((r) => r.rollNo === roll);
      return {
        rollNo: roll,
        name: data.name,
        branch: data.branch,
        batch: data.batch,
        isRegistered: Boolean(reg),
        ticketId: reg?.ticketId,
        status: reg?.status || 'UNREGISTERED',
        checkedIn: reg?.checkedIn || false,
      };
    });
  }, [roster, registrations]);

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-obsidian-950/95 backdrop-blur-2xl overflow-y-auto animate-in fade-in duration-200"
      data-lenis-prevent
    >
      {/* Background Neon Grid Ambience */}
      <div className="absolute inset-0 pointer-events-none opacity-20">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-cyan-500/30 rounded-full blur-[120px]" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-purple-600/30 rounded-full blur-[120px]" />
        <div className="w-full h-full bg-[radial-gradient(#00f2fe_1px,transparent_1px)] [background-size:24px_24px] opacity-15" />
      </div>

      {/* Main Container */}
      <div className="relative w-full max-w-7xl h-[95vh] max-h-[920px] bg-obsidian-900/90 border border-cyan-500/30 rounded-2xl sm:rounded-3xl shadow-[0_0_50px_rgba(0,0,0,0.9),0_0_30px_rgba(6,182,212,0.2)] flex flex-col overflow-hidden text-slate-100">
        
        {/* ========================================================================= */}
        {/* CASE A: ADMIN NOT AUTHENTICATED -> RENDER CYBER SECURITY GATEWAY */}
        {/* ========================================================================= */}
        {!isAuthenticated ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center p-6 text-center z-10">
            {/* Top Close Button */}
            <button
              onClick={onClose}
              className="absolute top-5 right-5 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white border border-white/10 transition-colors"
              title="Close Portal"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Glowing Cyber Shield */}
            <div className="relative mb-6">
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-cyan-500 via-sky-500 to-cyber-violet p-[2px] shadow-[0_0_40px_rgba(6,182,212,0.4)] animate-pulse-glow">
                <div className="w-full h-full bg-obsidian-950 rounded-[22px] flex items-center justify-center">
                  <ShieldCheck className="w-10 h-10 text-cyan-300" />
                </div>
              </div>
              <div className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-cyan-400 text-obsidian-950 flex items-center justify-center font-bold text-xs shadow-neon-cyan animate-bounce">
                🔒
              </div>
            </div>

            {/* Passcode Form */}
            <form onSubmit={handleLogin} className="mt-2 w-full max-w-sm flex flex-col gap-4">
              <div className="relative">
                <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-cyan-400/80" />
                <input
                  type={showPasscode ? "text" : "password"}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  disabled={lockout.isLocked}
                  placeholder={lockout.isLocked ? `Locked (${lockout.remainingSeconds}s remaining)` : "Enter Admin Password..."}
                  className="w-full pl-12 pr-12 py-3.5 rounded-xl bg-obsidian-950 border border-cyan-500/40 focus:border-cyan-400 text-white placeholder-slate-500 font-mono tracking-widest text-center text-lg focus:outline-none focus:ring-2 focus:ring-cyan-500/30 transition-all shadow-[0_0_15px_rgba(6,182,212,0.15)] disabled:opacity-40 disabled:cursor-not-allowed"
                  autoFocus={!lockout.isLocked}
                />
                <button
                  type="button"
                  onClick={() => setShowPasscode(!showPasscode)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer p-1"
                  title={showPasscode ? "Hide password" : "Show password"}
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>

              {authError && (
                <div className="flex items-center justify-center gap-2 text-rose-400 text-xs font-semibold bg-rose-500/10 border border-rose-500/30 py-2 px-3 rounded-lg animate-shake">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-slate-700 bg-obsidian-950 text-cyan-500 focus:ring-cyan-500/40"
                  />
                  <span>Keep Session Active</span>
                </label>
                <span className="text-slate-500 text-[11px]">Authorized Staff Only</span>
              </div>

              <button
                type="submit"
                disabled={isVerifyingAuth || lockout.isLocked}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-cyber-violet hover:from-cyan-400 hover:to-purple-500 text-white font-outfit font-bold text-sm tracking-wider uppercase transition-all shadow-neon-cyan flex items-center justify-center gap-2 group cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {lockout.isLocked ? (
                  <>
                    <Lock className="w-4 h-4 text-rose-400" />
                    <span>LOCKED ({Math.ceil(lockout.remainingSeconds)}S REMAINING)</span>
                  </>
                ) : isVerifyingAuth ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin text-white" />
                    <span>VERIFYING PASSWORD...</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-4 h-4 group-hover:scale-110 transition-transform" />
                    <span>UNLOCK ADMIN PORTAL</span>
                  </>
                )}
              </button>
            </form>
          </div>
        ) : (
          /* ========================================================================= */
          /* CASE B: AUTHENTICATED -> FULL ADMIN DASHBOARD */
          /* ========================================================================= */
          <>
            {/* Top Navigation & Status Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-white/10 bg-obsidian-950/70 backdrop-blur-md shrink-0">
              
              {/* Title & Live Status */}
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-cyan-400/35 via-obsidian-900 to-obsidian-950 p-[1.5px] border border-cyan-400/50 shadow-[0_6px_18px_rgba(0,0,0,0.55),0_0_14px_rgba(6,182,212,0.35),inset_0_1px_1px_rgba(255,255,255,0.35)]">
                  <div className="w-full h-full bg-gradient-to-b from-obsidian-900 to-obsidian-950 rounded-[10px] flex items-center justify-center">
                    <RealisticShieldCheck className="w-6 h-6 drop-shadow-[0_2px_4px_rgba(0,0,0,0.75)]" />
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-outfit font-extrabold text-base sm:text-lg tracking-wide text-white">
                      ELIXORA 2.0 <span className="text-cyan-400 text-xs font-mono font-normal">ADMIN NEXUS</span>
                    </h1>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 text-[10px] font-mono font-bold shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                      LIVE
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                    <RealisticClock className="w-3.5 h-3.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)] shrink-0" />
                    <span>{currentTime} IST</span>
                    <span>•</span>
                    <span className="text-cyan-300 font-semibold">{stats.total} Passes Issued</span>
                  </p>
                </div>
              </div>

              {/* Action Buttons: Export, Add Pass, Reset, Logout, Close */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => adminStore.exportToCSV()}
                  className="px-3 py-1.5 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-[0_0_10px_rgba(6,182,212,0.15)] cursor-pointer"
                  title="Export complete attendee manifest to CSV / Excel"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>

                <button
                  onClick={handleSyncAllToSupabase}
                  disabled={isSyncingSupabase}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-all shadow-[0_0_10px_rgba(16,185,129,0.2)] cursor-pointer disabled:opacity-50"
                  title="Update and sync all Admin Portal registrations directly to live Supabase database"
                >
                  <Zap className={`w-3.5 h-3.5 text-emerald-400 ${isSyncingSupabase ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{isSyncingSupabase ? 'Syncing...' : 'Sync Supabase'}</span>
                </button>

                <button
                  onClick={() => setIsAddPassOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-neon-cyan cursor-pointer"
                  title="Generate a manual VIP ticket for a walk-in or guest"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">New Pass</span>
                </button>

                <button
                  onClick={handleResetData}
                  className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-cyan-300 border border-white/10 transition-colors"
                  title="Reset to initial sample demo data"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={handleLogout}
                  className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 transition-colors"
                  title="Log out of Admin Portal"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>

                <button
                  onClick={onClose}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-colors"
                  title="Close Portal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Flash Message Banner */}
            {actionSuccessMsg && (
              <div className="bg-cyan-500/20 border-b border-cyan-400/40 text-cyan-200 px-4 py-2 text-xs font-medium flex items-center justify-between animate-in fade-in duration-200 shrink-0">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>{actionSuccessMsg}</span>
                </div>
                <button onClick={() => setActionSuccessMsg('')} className="text-cyan-300 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Navigation Tabs Bar */}
            <div className="flex items-center gap-1 sm:gap-2 px-4 sm:px-6 py-2 border-b border-white/10 bg-obsidian-950/40 overflow-x-auto no-scrollbar shrink-0">
              {[
                { id: 'overview', label: 'Overview & Stats', icon: RealisticUser, realistic: true, badge: null },
                { id: 'registrations', label: 'Registrations', icon: Ticket, realistic: false, badge: registrations.length },
                { id: 'roster', label: 'Senior VIP Roster', icon: RealisticGraduationCap, realistic: true, badge: Object.keys(roster).length },
                { 
                  id: 'schedule', 
                  label: 'Schedule & Venue', 
                  icon: RealisticCalendar,
                  realistic: true,
                  badge: settings.isDateVenueAnnounced ? 'UNLOCKED' : 'LOCKED',
                  isUnlocked: Boolean(settings.isDateVenueAnnounced)
                },
                { id: 'settings', label: 'Broadcast & Config', icon: Settings, realistic: false, badge: null },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setActiveTab(tab.id);
                      soundController.playClick?.();
                    }}
                    className={`px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-b from-cyan-500/25 via-obsidian-900/90 to-cyber-violet/20 border border-cyan-400/60 text-cyan-200 font-bold shadow-[0_6px_16px_rgba(0,0,0,0.45),0_0_12px_rgba(6,182,212,0.28),inset_0_1px_1px_rgba(255,255,255,0.25)]'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <Icon className={tab.realistic ? 'w-4 h-4 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]' : `w-4 h-4 ${isActive ? 'text-cyan-400' : 'text-slate-400'}`} />
                    <span>{tab.label}</span>
                    {tab.badge !== null && (
                      <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                        tab.id === 'schedule'
                          ? tab.isUnlocked
                            ? 'bg-emerald-400 text-obsidian-950 shadow-[0_0_8px_rgba(52,211,153,0.5)]'
                            : 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                          : isActive
                            ? 'bg-cyan-400 text-obsidian-950 font-bold'
                            : 'bg-white/10 text-slate-300'
                      }`}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Main Tab Body Content Area (Scrollable) */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
              
              {/* ================================================================= */}
              {/* TAB 1: OVERVIEW & ANALYTICS */}
              {/* ================================================================= */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Top Stats Cards Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                    {/* 1. Total Revenue */}
                    <div className="p-4 rounded-2xl bg-gradient-to-b from-emerald-500/18 via-emerald-950/35 to-obsidian-950/90 border border-emerald-400/40 relative overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.22)]">
                      <div className="flex items-center justify-between text-emerald-300 text-xs font-semibold mb-1.5">
                        <span>Total Revenue</span>
                        <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)]">
                          <RealisticCreditCard className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
                        </div>
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-white font-outfit drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                        ₹{stats.totalRevenue.toLocaleString('en-IN')}
                      </div>
                      <p className="text-[10px] text-emerald-300/85 mt-1 font-mono">
                        +₹{stats.pendingRevenue} in review
                      </p>
                    </div>

                    {/* 2. Total Registrations */}
                    <div className="p-4 rounded-2xl bg-gradient-to-b from-cyan-500/18 via-cyan-950/35 to-obsidian-950/90 border border-cyan-400/40 relative overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.22)]">
                      <div className="flex items-center justify-between text-cyan-300 text-xs font-semibold mb-1.5">
                        <span>Total Passes</span>
                        <div className="w-7 h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)]">
                          <RealisticUser className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
                        </div>
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-white font-outfit drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                        {stats.total}
                      </div>
                      <p className="text-[10px] text-cyan-300/85 mt-1 font-mono">
                        {stats.freshers} Freshers • {stats.seniors} Seniors
                      </p>
                    </div>

                    {/* 3. Verified Passes */}
                    <div className="p-4 rounded-2xl bg-gradient-to-b from-sky-500/18 via-sky-950/35 to-obsidian-950/90 border border-sky-400/40 relative overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.22)]">
                      <div className="flex items-center justify-between text-sky-300 text-xs font-semibold mb-1.5">
                        <span>Verified</span>
                        <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/35 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)]">
                          <RealisticShieldCheck className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
                        </div>
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-white font-outfit drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                        {stats.verified}
                      </div>
                      <p className="text-[10px] text-sky-300/85 mt-1 font-mono">
                        {Math.round((stats.verified / (stats.total || 1)) * 100)}% approval rate
                      </p>
                    </div>

                    {/* 4. Pending Review */}
                    <div className="p-4 rounded-2xl bg-gradient-to-b from-amber-500/18 via-amber-950/35 to-obsidian-950/90 border border-amber-400/40 relative overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.22)]">
                      <div className="flex items-center justify-between text-amber-300 text-xs font-semibold mb-1.5">
                        <span>Pending UTR</span>
                        <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)]">
                          <RealisticClock className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
                        </div>
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-amber-300 font-outfit drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                        {stats.pending}
                      </div>
                      <p className="text-[10px] text-amber-300/85 mt-1 font-mono">
                        {stats.pending > 0 ? 'Requires attention' : 'All clear'}
                      </p>
                    </div>

                    {/* 5. Food Catering */}
                    <div className="p-4 rounded-2xl bg-gradient-to-b from-pink-500/18 via-pink-950/35 to-obsidian-950/90 border border-pink-400/40 relative overflow-hidden shadow-[0_10px_24px_rgba(0,0,0,0.45),inset_0_1px_1px_rgba(255,255,255,0.22)]">
                      <div className="flex items-center justify-between text-pink-300 text-xs font-semibold mb-1.5">
                        <span>Food Count</span>
                        <div className="w-7 h-7 rounded-lg bg-pink-500/15 border border-pink-400/35 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.25)] text-sm">
                          🍽️
                        </div>
                      </div>
                      <div className="text-xl sm:text-2xl font-extrabold text-white font-outfit drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                        {stats.veg} <span className="text-xs text-slate-400 font-normal">Veg</span> / {stats.nonVeg} <span className="text-xs text-slate-400 font-normal">Non</span>
                      </div>
                      <p className="text-[10px] text-pink-300/85 mt-1 font-mono">
                        Catering headcount
                      </p>
                    </div>
                  </div>

                  {/* Mid Row: Broadcast & Capacity Preview */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    {/* Left: Broadcast & Status Panel */}
                    <div className="lg:col-span-2 p-5 rounded-2xl bg-obsidian-950/60 border border-white/10 flex flex-col justify-between space-y-3">
                      {/* Live Broadcast Notice Preview */}
                      <div className="p-3.5 rounded-xl bg-cyan-950/40 border border-cyan-500/30 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <Megaphone className="w-4 h-4 text-cyan-400 shrink-0" />
                          <div className="text-xs text-cyan-200 truncate">
                            <span className="font-bold text-cyan-300 mr-2">LIVE WEBSITE BROADCAST:</span>
                            {settings.broadcastActive ? settings.broadcastMessage : '(Broadcast currently muted)'}
                          </div>
                        </div>
                        <button
                          onClick={() => setActiveTab('settings')}
                          className="text-xs text-cyan-300 hover:text-white font-semibold underline shrink-0 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>

                      {/* Live Schedule & Venue Status Ribbon */}
                      <div className="p-3.5 rounded-xl bg-obsidian-900/70 border border-white/10 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          <RealisticCalendar className="w-5 h-5 shrink-0 drop-shadow-sm" />
                          <div className="text-xs text-slate-200 truncate">
                            <span className="font-bold text-white mr-2">SCHEDULE &amp; VENUE STATUS:</span>
                            {settings.isDateVenueAnnounced ? (
                              <span className="text-emerald-300 font-medium">Publicly Unlocked • {settings.eventHumanDate || 'Sat, Oct 24'} • {settings.venueTitle || 'Grand Aurora Arena'}</span>
                            ) : (
                              <span className="text-amber-300 font-medium">Locked Behind Teaser Screen ("Yet to be announced")</span>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            setActiveTab('schedule');
                            soundController.playClick?.();
                          }}
                          className="text-xs text-cyan-300 hover:text-white font-semibold underline shrink-0 cursor-pointer"
                        >
                          Manage Blueprint
                        </button>
                      </div>
                    </div>

                    {/* Right: Progress & Capacity Card */}
                    <div className="p-5 rounded-2xl bg-obsidian-950/60 border border-white/10 flex flex-col justify-between">
                      <div>
                        <h3 className="font-outfit font-bold text-base text-white mb-3 flex items-center gap-2">
                          <SlidersHorizontal className="w-4 h-4 text-cyber-violet" />
                          Ballroom Capacity Gauge
                        </h3>
                        
                        {/* Attendance Progress Bar */}
                        <div className="space-y-2 mb-4">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400">Gate Check-in Ratio</span>
                            <span className="text-cyan-300 font-mono font-bold">
                              {stats.checkedIn} / {stats.total} ({Math.round((stats.checkedIn / (stats.total || 1)) * 100)}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-obsidian-900 rounded-full overflow-hidden border border-white/10">
                            <div 
                              className="h-full bg-gradient-to-r from-cyan-400 to-cyber-violet rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, Math.round((stats.checkedIn / (stats.total || 1)) * 100))}%` }}
                            />
                          </div>
                        </div>

                        {/* Payment Verification Progress Bar */}
                        <div className="space-y-2">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-400">Payment Verification Rate</span>
                            <span className="text-emerald-300 font-mono font-bold">
                              {stats.verified} / {stats.total} ({Math.round((stats.verified / (stats.total || 1)) * 100)}%)
                            </span>
                          </div>
                          <div className="w-full h-2.5 bg-obsidian-900 rounded-full overflow-hidden border border-white/10">
                            <div 
                              className="h-full bg-gradient-to-r from-emerald-400 to-sky-400 rounded-full transition-all duration-500"
                              style={{ width: `${Math.min(100, Math.round((stats.verified / (stats.total || 1)) * 100))}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                        <span>Target Arena Cap: <strong>250 Guests</strong></span>
                        <span className="text-cyan-400 font-mono font-bold">{Math.round((stats.total / 250) * 100)}% Booked</span>
                      </div>
                    </div>
                  </div>

                  {/* Recent Registrations Table Snapshot */}
                  <div className="p-5 rounded-2xl bg-obsidian-950/60 border border-white/10">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="font-outfit font-bold text-base text-white">Recent Guest Registrations</h3>
                        <p className="text-xs text-slate-400">Latest ticket mints across Freshers and Seniors</p>
                      </div>
                      <button
                        onClick={() => setActiveTab('registrations')}
                        className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <span>View All ({registrations.length})</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-outfit">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                            <th className="py-2.5 px-3">Student Name</th>
                            <th className="py-2.5 px-3">Roll No</th>
                            <th className="py-2.5 px-3">Category</th>
                            <th className="py-2.5 px-3">Ticket ID</th>
                            <th className="py-2.5 px-3">Photo</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {registrations.slice(0, 5).map((item) => (
                            <tr key={item.ticketId} className="hover:bg-white/5 transition-colors">
                              <td className="py-3 px-3 font-semibold text-white">
                                {item.fullName}
                              </td>
                              <td className="py-3 px-3 font-mono text-cyan-300">
                                {item.rollNo}
                              </td>
                              <td className="py-3 px-3">
                                {item.isSenior ? (
                                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold">
                                    SENIOR VIP
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-400/40 text-purple-300 text-[10px] font-bold">
                                    FRESHER
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono text-slate-300">
                                {item.ticketId}
                              </td>
                              <td className="py-3 px-3">
                                {(item.screenshot || item.screenshotUrl) ? (
                                  <button
                                    onClick={() => setSelectedProof(item)}
                                    className="w-8 h-8 rounded-lg overflow-hidden border border-cyan-400/40 hover:border-cyan-300 relative group cursor-pointer shadow-sm flex items-center justify-center bg-black/40"
                                    title="View Uploaded Photo"
                                  >
                                    <img
                                      src={item.screenshot || item.screenshotUrl}
                                      alt="Photo"
                                      className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                                    />
                                    <div className="absolute inset-0 bg-cyan-950/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                      <Eye className="w-3.5 h-3.5 text-cyan-200" />
                                    </div>
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-500 font-mono">No Photo</span>
                                )}
                              </td>
                              <td className="py-3 px-3">
                                {item.status === 'VERIFIED' && (
                                  <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold text-[11px]">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Verified
                                  </span>
                                )}
                                {item.status === 'PENDING' && (
                                  <span className="inline-flex items-center gap-1 text-amber-400 font-semibold text-[11px]">
                                    <Clock className="w-3.5 h-3.5" />
                                    Pending
                                  </span>
                                )}
                                {item.status === 'REJECTED' && (
                                  <span className="inline-flex items-center gap-1 text-rose-400 font-semibold text-[11px]">
                                    <XCircle className="w-3.5 h-3.5" />
                                    Rejected
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  {(item.screenshot || item.screenshotUrl) && (
                                    <button
                                      onClick={() => setSelectedProof(item)}
                                      className="px-2 py-1 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer"
                                      title="View Uploaded Photo"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Photo</span>
                                    </button>
                                  )}
                                  <button
                                    onClick={() => onOpenTicket?.(item)}
                                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-cyan-500/20 text-cyan-300 hover:text-white border border-white/10 text-[11px] font-medium transition-colors cursor-pointer"
                                  >
                                    View 3D Pass
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB 2: FULL REGISTRATIONS & APPROVALS LEDGER */}
              {/* ================================================================= */}
              {activeTab === 'registrations' && (
                <div className="space-y-4">
                  {/* Filters & Search Toolbar */}
                  <div className="p-4 rounded-2xl bg-obsidian-950/70 border border-white/10 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                    
                    {/* Search Field */}
                    <div className="relative flex-1 max-w-md">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by Name, Roll, Ticket ID, Phone, UTR..."
                        className="w-full pl-10 pr-4 py-2 rounded-xl bg-obsidian-900 border border-white/10 text-white placeholder-slate-500 text-xs focus:outline-none focus:border-cyan-400"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Filter Dropdowns */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Category Filter */}
                      <select
                        value={filterType}
                        onChange={(e) => setFilterType(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-obsidian-900 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                      >
                        <option value="ALL">All Categories</option>
                        <option value="FRESHER">VIP Freshers</option>
                        <option value="SENIOR">Senior VIPs</option>
                      </select>

                      {/* Status Filter */}
                      <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-obsidian-900 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                      >
                        <option value="ALL">All Statuses</option>
                        <option value="VERIFIED">Verified Only</option>
                        <option value="PENDING">Pending Review</option>
                        <option value="REJECTED">Rejected</option>
                      </select>

                      {/* Check-In Filter */}
                      <select
                        value={filterCheckIn}
                        onChange={(e) => setFilterCheckIn(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-obsidian-900 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                      >
                        <option value="ALL">All Gate States</option>
                        <option value="CHECKED_IN">Checked In</option>
                        <option value="NOT_CHECKED_IN">Awaiting Entry</option>
                      </select>

                      {/* Food Filter */}
                      <select
                        value={filterDiet}
                        onChange={(e) => setFilterDiet(e.target.value)}
                        className="px-3 py-2 rounded-xl bg-obsidian-900 border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                      >
                        <option value="ALL">All Food</option>
                        <option value="Veg">Veg</option>
                        <option value="Non-Veg">Non-Veg</option>
                      </select>
                    </div>
                  </div>

                  {/* Summary bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-1">
                    <span>
                      Showing <strong>{filteredRegistrations.length}</strong> of <strong>{registrations.length}</strong> registrations
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => {
                          const cleaned = adminStore.purgeGhostRegistrations();
                          setRegistrations(cleaned);
                          setStats(adminStore.getStats());
                          notifySuccess('Purged any empty or ghost registrations.');
                          soundController.playClick?.();
                        }}
                        className="text-xs text-rose-400/80 hover:text-rose-300 transition-colors flex items-center gap-1 cursor-pointer"
                        title="Remove any empty or corrupt ghost rows"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Purge Ghost Rows</span>
                      </button>
                      {filteredRegistrations.length < registrations.length && (
                        <button
                          onClick={() => {
                            setSearchQuery('');
                            setFilterType('ALL');
                            setFilterStatus('ALL');
                            setFilterCheckIn('ALL');
                            setFilterDiet('ALL');
                          }}
                          className="text-cyan-400 hover:underline cursor-pointer"
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Table View */}
                  <div className="rounded-2xl bg-obsidian-950/70 border border-white/10 overflow-hidden shadow-xl">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs font-outfit border-collapse">
                        <thead>
                          <tr className="bg-white/5 border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                            <th className="py-3 px-3.5">Student / Attendee</th>
                            <th className="py-3 px-3.5">Pass Category</th>
                            <th className="py-3 px-3.5">Ticket ID</th>
                            <th className="py-3 px-3.5">Photo / Receipt</th>
                            <th className="py-3 px-3.5">Payment &amp; UTR</th>
                            <th className="py-3 px-3.5">Food</th>
                            <th className="py-3 px-3.5">Approval Status</th>
                            <th className="py-3 px-3.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {registrations.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-16 text-center text-slate-400">
                                <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.15)]">
                                  <Ticket className="w-6 h-6" />
                                </div>
                                <p className="font-bold text-white text-sm">No Active Registrations</p>
                                <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                                  All registrations have been removed or none have been submitted yet. New guest passes will appear here in real-time.
                                </p>
                                <div className="mt-4 flex items-center justify-center gap-2">
                                  <button
                                    onClick={() => setIsAddPassOpen(true)}
                                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-black font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_15px_rgba(6,182,212,0.3)] hover:brightness-110 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>Issue Manual Pass</span>
                                  </button>
                                  <button
                                    onClick={async () => {
                                      const synced = await adminStore.refreshFromBackend();
                                      if (synced) setRegistrations(synced);
                                      notifySuccess('Synced with Supabase Cloud.');
                                      soundController.playClick?.();
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <RefreshCw className="w-3.5 h-3.5" />
                                    <span>Refresh Cloud</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ) : filteredRegistrations.length === 0 ? (
                            <tr>
                              <td colSpan={9} className="py-12 text-center text-slate-400">
                                <Search className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                                <p className="font-semibold text-slate-200">No matching guest registrations found</p>
                                <p className="text-[11px] text-slate-400 mt-1">Try relaxing search terms or reset your filter criteria.</p>
                                <button
                                  onClick={() => {
                                    setSearchQuery('');
                                    setFilterType('ALL');
                                    setFilterStatus('ALL');
                                    setFilterCheckIn('ALL');
                                    setFilterDiet('ALL');
                                  }}
                                  className="mt-3 px-3 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-semibold hover:bg-cyan-500/30 cursor-pointer"
                                >
                                  Reset Filters
                                </button>
                              </td>
                            </tr>
                          ) : (
                            filteredRegistrations.map((item, idx) => (
                              <tr key={item._id || item.ticketId || item.id || `reg-row-${idx}`} className="hover:bg-white/5 transition-colors group">
                                
                                {/* 1. Student Name & Roll */}
                                <td className="py-3 px-3.5">
                                  <div className="font-bold text-white text-sm flex items-center gap-1.5">
                                    <span>{item.fullName}</span>
                                    {item.seniorQuote && (
                                      <span title={`Quote: "${item.seniorQuote}"`} className="text-cyan-400 cursor-help">
                                        💬
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-cyan-300 mt-0.5">
                                    Roll: {item.rollNo}
                                  </div>
                                  {item.phone && (
                                    <div className="text-[10px] text-slate-400 mt-0.5">
                                      📞 {item.phone}
                                    </div>
                                  )}
                                </td>

                                {/* 2. Category */}
                                <td className="py-3 px-3.5">
                                  {item.isSenior ? (
                                    <div className="inline-flex flex-col">
                                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-[10px] font-extrabold tracking-wide">
                                        SENIOR VIP
                                      </span>
                                      <span className="text-[10px] text-slate-400 mt-0.5">{item.batch || "Batch of '25"}</span>
                                    </div>
                                  ) : (
                                    <div className="inline-flex flex-col">
                                      <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-purple-300 text-[10px] font-extrabold tracking-wide">
                                        FRESHER VIP
                                      </span>
                                      <span className="text-[10px] text-slate-400 mt-0.5">Batch of '26</span>
                                    </div>
                                  )}
                                </td>

                                {/* 3. Ticket ID */}
                                <td className="py-3 px-3.5">
                                  <div className="flex items-center gap-1">
                                    <code className="px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-cyan-200 font-mono text-[11px]">
                                      {item.ticketId}
                                    </code>
                                    <button
                                      onClick={() => handleCopy(item.ticketId, item.ticketId)}
                                      className="text-slate-400 hover:text-white p-1 transition-colors"
                                      title="Copy Ticket ID"
                                    >
                                      {copiedId === item.ticketId ? (
                                        <Check className="w-3 h-3 text-emerald-400" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  </div>
                                  <span className="text-[10px] text-slate-500 block mt-0.5">{item.issuedAt || 'Recent'}</span>
                                </td>

                                {/* 4. Photo / Slip Thumbnail & View Action */}
                                <td className="py-3 px-3.5">
                                  {(item.screenshot || item.screenshotUrl) ? (
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedProof(item)}
                                        className="relative group/thumb w-10 h-10 rounded-lg overflow-hidden border border-cyan-400/40 bg-black/40 hover:border-cyan-300 shadow-sm transition-all flex items-center justify-center shrink-0 cursor-pointer"
                                        title="Click to view full photo"
                                      >
                                        <img
                                          src={item.screenshot || item.screenshotUrl}
                                          alt="User upload"
                                          className="w-full h-full object-cover transition-transform duration-200 group-hover/thumb:scale-110"
                                        />
                                        <div className="absolute inset-0 bg-cyan-950/50 opacity-0 group-hover/thumb:opacity-100 transition-opacity flex items-center justify-center">
                                          <Eye className="w-4 h-4 text-cyan-200" />
                                        </div>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setSelectedProof(item)}
                                        className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer whitespace-nowrap bg-cyan-500/10 hover:bg-cyan-500/20 px-2 py-1 rounded-md border border-cyan-500/25 transition-all"
                                      >
                                        <Eye className="w-3 h-3" />
                                        <span>View Photo</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 text-slate-500 text-[11px]">
                                      <Image className="w-3.5 h-3.5 opacity-60" />
                                      <span>No Photo</span>
                                    </div>
                                  )}
                                </td>

                                {/* 5. Payment Info */}
                                <td className="py-3 px-3.5">
                                  <div className="font-bold text-white text-xs">
                                    ₹{item.ticketPrice || (item.isSenior ? 600 : 399)}
                                  </div>
                                  <div className="flex items-center gap-1 text-[11px] font-mono text-slate-300 mt-0.5">
                                    <span>UTR:</span>
                                    <span className="text-cyan-400 font-semibold">{item.utrNumber || 'N/A'}</span>
                                  </div>
                                  {item.screenshot && (
                                    <button
                                      onClick={() => setSelectedProof(item)}
                                      className="mt-1 text-[10px] text-cyan-400 hover:text-cyan-300 underline font-semibold flex items-center gap-1 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>View Receipt</span>
                                    </button>
                                  )}
                                </td>

                                {/* 5. Food */}
                                <td className="py-3 px-3.5">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    (item.food || item.diet) === 'Veg'
                                      ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                                      : 'bg-rose-500/15 border border-rose-500/40 text-rose-300'
                                  }`}>
                                    {item.food || item.diet || 'Veg'}
                                  </span>
                                </td>

                                {/* 6. Status */}
                                <td className="py-3 px-3.5">
                                  {item.status === 'VERIFIED' && (
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold text-[11px]">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>VERIFIED</span>
                                    </div>
                                  )}
                                  {item.status === 'PENDING' && (
                                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold text-[11px]">
                                      <Clock className="w-3.5 h-3.5 animate-pulse" />
                                      <span>REVIEW</span>
                                    </div>
                                  )}
                                  {item.status === 'REJECTED' && (
                                    <div className="inline-flex flex-col">
                                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold text-[11px]">
                                        <XCircle className="w-3.5 h-3.5" />
                                        <span>REJECTED</span>
                                      </span>
                                      {item.rejectionReason && (
                                        <span className="text-[10px] text-rose-400 mt-1 max-w-[140px] truncate" title={item.rejectionReason}>
                                          {item.rejectionReason}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </td>

                                {/* 8. Actions */}
                                <td className="py-3 px-3.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {/* Approve Button (if not already verified) */}
                                    {item.status !== 'VERIFIED' && (
                                      <button
                                        onClick={() => handleApprove(item.ticketId)}
                                        className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 transition-colors"
                                        title="Verify & Approve Payment"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    {/* Reject Button (if not rejected) */}
                                    {item.status !== 'REJECTED' && (
                                      <button
                                        onClick={() => handleInitiateReject(item)}
                                        className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 transition-colors"
                                        title="Reject / Flag Registration"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}

                                    {/* Edit Registration Button */}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingItem({ ...item });
                                      }}
                                      className="p-1.5 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 border border-blue-500/30 transition-colors cursor-pointer"
                                      title="Edit Attendee Registration"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>

                                    {/* View 3D Holographic Pass */}
                                    <button
                                      onClick={() => onOpenTicket?.(item)}
                                      className="p-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 transition-colors cursor-pointer"
                                      title="Open Interactive 3D Holographic Ticket"
                                    >
                                      <Ticket className="w-3.5 h-3.5" />
                                    </button>

                                    {/* Delete Button */}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDelete(item, idx);
                                      }}
                                      className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition-colors cursor-pointer"
                                      title="Delete Registration Row"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB 3: OFFICIAL SENIOR VIP ROSTER */}
              {/* ================================================================= */}
              {activeTab === 'roster' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-obsidian-950/70 border border-white/10">
                    <div>
                      <h2 className="font-outfit font-extrabold text-lg text-white flex items-center gap-2">
                        <GraduationCap className="w-5 h-5 text-cyan-400" />
                        Authorized Senior Roster (Batch of '25)
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Students on this roster are permitted to unlock and mint the VIP Senior Council Pass.
                      </p>
                    </div>

                    <button
                      onClick={() => setIsAddSeniorOpen(true)}
                      className="px-3.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer shrink-0"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>Add Senior to Roster</span>
                    </button>
                  </div>

                  {/* Senior Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {seniorRosterList.map((senior) => (
                      <div
                        key={senior.rollNo}
                        className={`p-3.5 rounded-2xl border transition-all ${
                          senior.isRegistered
                            ? 'bg-cyan-950/20 border-cyan-500/40 shadow-[0_0_15px_rgba(6,182,212,0.1)]'
                            : 'bg-obsidian-950/40 border-white/10 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-white text-sm">
                              {senior.name}
                            </div>
                            <div className="text-xs font-mono text-cyan-400 font-semibold mt-0.5">
                              {senior.rollNo}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {senior.batch}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {senior.isRegistered ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold">
                                PASS MINTED
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-slate-400 text-[10px]">
                                UNREGISTERED
                              </span>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingSenior({
                                  originalRollNo: senior.rollNo,
                                  rollNo: senior.rollNo,
                                  name: senior.name,
                                  branch: senior.branch,
                                  batch: senior.batch,
                                });
                              }}
                              className="p-1 rounded-lg text-slate-400 hover:text-cyan-400 hover:bg-cyan-500/10 border border-transparent hover:border-cyan-500/30 transition-colors cursor-pointer"
                              title={`Edit details for ${senior.name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteSenior(senior.rollNo, senior.name);
                              }}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-colors cursor-pointer"
                              title={`Remove ${senior.name} from authorized roster`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {senior.isRegistered && (
                          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
                            <span className="text-cyan-300 font-mono text-[11px]">
                              {senior.ticketId}
                            </span>
                            <span className={`text-[10px] font-bold ${
                              senior.checkedIn ? 'text-emerald-400' : 'text-slate-400'
                            }`}>
                              {senior.checkedIn ? '● Checked In' : '○ Not At Gate'}
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ================================================================= */}
              {/* TAB 4: OFFICIAL SCHEDULE & VENUE COMMAND NEXUS */}
              {/* ================================================================= */}
              {activeTab === 'schedule' && (
                <div className="space-y-6 max-w-5xl mx-auto">
                  
                  {/* Master Unlock / Lock Status Hero Card */}
                  <div className={`p-5 sm:p-6 rounded-2xl border transition-all relative overflow-hidden ${
                    settings.isDateVenueAnnounced
                      ? 'bg-gradient-to-r from-emerald-950/50 via-obsidian-950/80 to-teal-950/50 border-emerald-500/50 shadow-[0_0_40px_rgba(16,185,129,0.18)]'
                      : 'bg-gradient-to-r from-amber-950/50 via-obsidian-950/80 to-cyan-950/50 border-amber-500/50 shadow-[0_0_40px_rgba(245,158,11,0.18)]'
                  }`}>
                    {/* Ambient Glow */}
                    <div className={`absolute -right-20 -top-20 w-60 h-60 rounded-full blur-[90px] pointer-events-none opacity-40 ${
                      settings.isDateVenueAnnounced ? 'bg-emerald-400' : 'bg-amber-400'
                    }`} />

                    <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                      <div className="space-y-2 max-w-2xl">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold uppercase tracking-wider ${
                            settings.isDateVenueAnnounced
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)]'
                              : 'bg-amber-500/20 border border-amber-400/50 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.4)]'
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${
                              settings.isDateVenueAnnounced ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
                            }`} />
                            {settings.isDateVenueAnnounced ? 'PUBLIC VIEW: UNLOCKED & LIVE' : 'PUBLIC VIEW: LOCKED BEHIND TEASER'}
                          </span>
                          <span className="text-[11px] text-slate-400 font-mono">
                            Controlled via Admin Portal
                          </span>
                        </div>

                        <h2 className="font-outfit font-extrabold text-xl sm:text-2xl text-white tracking-tight">
                          {settings.isDateVenueAnnounced
                            ? 'Official Schedule & Venue is Publicly Unlocked'
                            : 'Official Schedule & Venue is Concealed (Teaser Active)'}
                        </h2>

                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-outfit">
                          {settings.isDateVenueAnnounced
                            ? 'Attendees can view the real event date, Grand Aurora Arena coordinates, map navigation, and can sync to their calendars.'
                            : 'Visitors see the frosted glass teaser ("Yet to be announced"). Date, times, and venue coordinates are hidden until you unlock them here.'}
                        </p>
                      </div>

                      {/* Main Action Toggle Button */}
                      <button
                        type="button"
                        onClick={handleToggleScheduleAnnounced}
                        className={`px-5 py-3 rounded-xl font-outfit font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-all shadow-lg shrink-0 cursor-pointer ${
                          settings.isDateVenueAnnounced
                            ? 'bg-amber-500 hover:bg-amber-400 text-obsidian-950 hover:scale-[1.02] shadow-[0_0_20px_rgba(245,158,11,0.35)]'
                            : 'bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-obsidian-950 hover:scale-[1.02] shadow-[0_0_25px_rgba(16,185,129,0.45)]'
                        }`}
                      >
                        {settings.isDateVenueAnnounced ? (
                          <>
                            <Lock className="w-4 h-4 text-obsidian-950" />
                            <span>Lock Behind Teaser ("Yet to be announced")</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-4 h-4 text-obsidian-950" />
                            <span>Unlock &amp; Announce Date &amp; Venue to Public</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Form for Configuring Date, Time, Venue & Teaser */}
                  <form onSubmit={handleSaveScheduleDraft} className="space-y-6">
                    
                    {/* SECTION 1: Date & Time Schedule Blueprint */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-obsidian-950/70 border border-white/10 space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-cyan-500/35 via-cyan-900/50 to-obsidian-950/80 border border-cyan-400/50 flex items-center justify-center p-1 shadow-[0_0_12px_rgba(6,182,212,0.4)]">
                            <RealisticCalendar className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />
                          </div>
                          <div>
                            <h3 className="font-outfit font-bold text-base text-white">Event Date &amp; Timing Schedule</h3>
                            <p className="text-xs text-slate-400">Configure public date, doors-open time, and countdown timer synchronization.</p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        {/* Event Human Date */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Human-Readable Event Date *
                          </label>
                          <input
                            type="text"
                            required
                            value={scheduleDraft.eventHumanDate}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, eventHumanDate: e.target.value })}
                            placeholder="e.g. Saturday, October 24, 2026"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs font-semibold focus:outline-none focus:border-cyan-400"
                          />
                          <span className="text-[10px] text-slate-500 mt-1 block">
                            Displayed prominently as the main event date header.
                          </span>
                        </div>

                        {/* ISO Timestamp for Countdown & Calendar */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Event Target Timestamp (ISO Date &amp; Time) *
                          </label>
                          <input
                            type="text"
                            required
                            value={scheduleDraft.eventDateIso}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, eventDateIso: e.target.value })}
                            placeholder="e.g. 2026-10-24T18:30:00+05:30"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-cyan-300 text-xs font-mono focus:outline-none focus:border-cyan-400"
                          />
                          <span className="text-[10px] text-slate-500 mt-1 block">
                            Powers the Hero Section real-time countdown clock and calendar event start.
                          </span>
                        </div>

                        {/* Timing Label */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Entry Schedule Tag / Label
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.eventTimingLabel}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, eventTimingLabel: e.target.value })}
                            placeholder="e.g. Entry & Red Carpet"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-cyan-400"
                          />
                        </div>

                        {/* Time Range */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Event Time Range *
                          </label>
                          <input
                            type="text"
                            required
                            value={scheduleDraft.eventTimeRange}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, eventTimeRange: e.target.value })}
                            placeholder="e.g. 06:30 PM - 07:45 PM"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs font-semibold focus:outline-none focus:border-cyan-400"
                          />
                          <span className="text-[10px] text-slate-500 mt-1 block">
                            Entry window for pass holders and red carpet arrivals.
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* SECTION 2: Venue, Radar Blueprint & Navigation */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-obsidian-950/70 border border-white/10 space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-cyan-500/35 via-cyan-900/50 to-obsidian-950/80 border border-cyan-400/50 flex items-center justify-center p-1 shadow-[0_0_12px_rgba(6,182,212,0.4)]">
                            <RealisticMapPin className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />
                          </div>
                          <div>
                            <h3 className="font-outfit font-bold text-base text-white">Venue Location, Arena &amp; Navigation</h3>
                            <p className="text-xs text-slate-400">Configure venue title, quadrangle address, coordinates, and navigation pointers.</p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        {/* Venue Title */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Venue Arena Title *
                          </label>
                          <input
                            type="text"
                            required
                            value={scheduleDraft.venueTitle}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, venueTitle: e.target.value })}
                            placeholder="e.g. Grand Aurora Arena"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs font-bold focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Venue Subtitle / Campus Address */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Campus &amp; Location Address Subtitle *
                          </label>
                          <input
                            type="text"
                            required
                            value={scheduleDraft.venueSubtitle}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, venueSubtitle: e.target.value })}
                            placeholder="e.g. Tech Campus Main Quadrangle & Open Air Amphitheatre."
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Sector Tag */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Radar Sector Tag
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.venueSectorTag}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, venueSectorTag: e.target.value })}
                            placeholder="e.g. AURORA ARENA • SECTOR 4"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs font-mono focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Coordinates */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            GPS Target Coordinates
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.venueCoordinates}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, venueCoordinates: e.target.value })}
                            placeholder="e.g. 28.5355° N, 77.3910° E"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-cyan-300 text-xs font-mono focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Compass Marker */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Compass Heading / Entry Gate
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.venueGateTag}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, venueGateTag: e.target.value })}
                            placeholder="e.g. NORTH GATE"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs font-mono focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Transit 1 */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Transit Guide 1
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.transitPoint1}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, transitPoint1: e.target.value })}
                            placeholder="e.g. Metro Line 3"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Transit 2 */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Transit Guide 2
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.transitPoint2}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, transitPoint2: e.target.value })}
                            placeholder="e.g. Gate 2 Drop"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-violet-400"
                          />
                        </div>

                        {/* Maps URL */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Google Maps Navigation URL
                          </label>
                          <input
                            type="url"
                            value={scheduleDraft.venueMapsUrl}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, venueMapsUrl: e.target.value })}
                            placeholder="https://maps.google.com/?q=..."
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-cyan-300 text-xs font-mono focus:outline-none focus:border-violet-400"
                          />
                        </div>
                      </div>
                    </div>

                    {/* SECTION 3: Teaser Screen Customization (When Locked) */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-obsidian-950/70 border border-white/10 space-y-4">
                      <div className="flex items-center justify-between pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
                            <SlidersHorizontal className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="font-outfit font-bold text-base text-white">Locked Teaser Screen Customization</h3>
                            <p className="text-xs text-slate-400">Controls what attendees see when the schedule is in locked/confidential mode.</p>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        {/* Teaser Badge */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Teaser Top Badge Text
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.teaserBadge}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, teaserBadge: e.target.value })}
                            placeholder="OFFICIAL SCHEDULE & VENUE"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-amber-400"
                          />
                        </div>

                        {/* Teaser Headline */}
                        <div>
                          <label className="block text-slate-300 font-semibold mb-1">
                            Teaser Main Headline *
                          </label>
                          <input
                            type="text"
                            required
                            value={scheduleDraft.teaserTitle}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, teaserTitle: e.target.value })}
                            placeholder="Yet to be announced"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs font-bold focus:outline-none focus:border-amber-400"
                          />
                        </div>

                        {/* Teaser Subtext */}
                        <div className="md:col-span-2">
                          <label className="block text-slate-300 font-semibold mb-1">
                            Teaser Informational Subtext
                          </label>
                          <textarea
                            rows={2}
                            value={scheduleDraft.teaserMessage}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, teaserMessage: e.target.value })}
                            placeholder="The official event date and secret venue coordinates will be revealed soon."
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-amber-400"
                          />
                        </div>

                        {/* Teaser Status Pill */}
                        <div className="md:col-span-2">
                          <label className="block text-slate-300 font-semibold mb-1">
                            Teaser Footer Pill Text
                          </label>
                          <input
                            type="text"
                            value={scheduleDraft.teaserPill}
                            onChange={(e) => setScheduleDraft({ ...scheduleDraft, teaserPill: e.target.value })}
                            placeholder="Dropping Soon • Keep An Eye Out"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/15 text-white text-xs focus:outline-none focus:border-amber-400"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Action Bar: Save & Reset */}
                    <div className="flex items-center justify-between flex-wrap gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleResetScheduleToDefaults}
                        className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white border border-white/10 text-xs font-semibold transition-all cursor-pointer"
                      >
                        Reset to Official Defaults
                      </button>

                      <div className="flex items-center gap-3">
                        <button
                          type="submit"
                          className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-obsidian-950 font-outfit font-extrabold text-xs sm:text-sm uppercase tracking-wider transition-all shadow-[0_0_20px_rgba(6,182,212,0.35)] cursor-pointer flex items-center gap-2"
                        >
                          <Save className="w-4 h-4" />
                          <span>Save Schedule &amp; Venue Settings</span>
                        </button>
                      </div>
                    </div>

                  </form>

                  {/* SECTION 4: Live Website Blueprint Preview (WYSIWYG) */}
                  <div className="p-5 sm:p-6 rounded-2xl bg-obsidian-950/80 border border-cyan-500/30 space-y-4">
                    <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-white/10">
                      <div>
                        <h3 className="font-outfit font-bold text-base text-white flex items-center gap-2">
                          <Eye className="w-4 h-4 text-cyan-400" />
                          Live Website Interactive Preview
                        </h3>
                        <p className="text-xs text-slate-400">
                          Accurate simulation of how attendees see this section on the public website.
                        </p>
                      </div>

                      {/* Preview Mode Switcher */}
                      <div className="flex items-center gap-1 p-1 bg-obsidian-900 rounded-xl border border-white/10 text-xs font-mono">
                        <button
                          type="button"
                          onClick={() => setSchedulePreviewTab('auto')}
                          className={`px-2.5 py-1 rounded-lg transition-all ${
                            schedulePreviewTab === 'auto'
                              ? 'bg-cyan-500 text-obsidian-950 font-bold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Current Live Mode ({settings.isDateVenueAnnounced ? 'Unlocked' : 'Locked'})
                        </button>
                        <button
                          type="button"
                          onClick={() => setSchedulePreviewTab('unlocked')}
                          className={`px-2.5 py-1 rounded-lg transition-all ${
                            schedulePreviewTab === 'unlocked'
                              ? 'bg-emerald-500 text-obsidian-950 font-bold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Preview Unlocked View
                        </button>
                        <button
                          type="button"
                          onClick={() => setSchedulePreviewTab('locked')}
                          className={`px-2.5 py-1 rounded-lg transition-all ${
                            schedulePreviewTab === 'locked'
                              ? 'bg-amber-500 text-obsidian-950 font-bold'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Preview Locked Teaser
                        </button>
                      </div>
                    </div>

                    {/* Interactive Preview Container */}
                    {(() => {
                      const isSimulatedLocked =
                        schedulePreviewTab === 'locked'
                          ? true
                          : schedulePreviewTab === 'unlocked'
                          ? false
                          : !settings.isDateVenueAnnounced;

                      return (
                        <div className="relative rounded-2xl sm:rounded-3xl p-4 sm:p-6 translucent-glass-screen light-spotlight-card border border-white/20 shadow-[0_12px_45px_0_rgba(0,0,0,0.4),0_0_35px_rgba(0,229,255,0.2)] overflow-hidden">
                          <div className="light-spotlight-overlay" />
                          <div className="light-spotlight-border" />
                          <div className="card-top-light-beam" />
                          <div className="light-glint-sweep" />

                          {/* Ambient glowing aurora light beacons */}
                          <div className="absolute -top-20 -left-20 w-72 h-72 bg-cyan-400/20 rounded-full blur-[80px] pointer-events-none" />
                          <div className="absolute -bottom-20 -right-20 w-72 h-72 bg-purple-500/20 rounded-full blur-[80px] pointer-events-none" />

                          {/* Cards underneath */}
                          <div className={`grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 relative z-10 ${
                            isSimulatedLocked ? 'filter blur-[7px] opacity-70 pointer-events-none select-none max-h-[320px] overflow-hidden' : ''
                          }`}>
                            {/* Date Card Preview */}
                            <div className="rounded-2xl p-4 sm:p-5 flex flex-col justify-between translucent-glass-card light-spotlight-card border border-cyan-400/40 hover:border-cyan-300/60 bg-white/[0.06] backdrop-blur-xl relative overflow-hidden transition-all duration-300 shadow-[0_8px_30px_rgba(0,0,0,0.35)] group">
                              <div className="light-spotlight-overlay" />
                              <div className="light-spotlight-border" />
                              <div className="card-top-light-beam" />

                              <div className="relative z-10">
                                {/* 3D Realistic Icon Badge Container */}
                                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-b from-cyan-500/35 via-cyan-900/50 to-obsidian-950/80 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_18px_rgba(6,182,212,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] mb-3 p-1 transition-transform group-hover:scale-105">
                                  <RealisticCalendar className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                                </div>

                                <span className="text-[10px] sm:text-xs text-cyan-300 font-outfit font-black uppercase tracking-widest block mb-1">
                                  WHEN TO ARRIVE
                                </span>
                                <h4 className="font-outfit font-black text-xl sm:text-2xl text-white tracking-tight mb-2.5">
                                  {scheduleDraft.eventHumanDate}
                                </h4>

                                <div className="space-y-2 mb-3.5">
                                  <div className="flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-3 rounded-xl bg-white/[0.08] backdrop-blur-md border border-white/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.25)]">
                                    <div className="w-8 h-8 rounded-lg bg-gradient-to-b from-cyan-500/30 via-cyan-950/60 to-obsidian-950 border border-cyan-400/50 flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(6,182,212,0.3)]">
                                      <RealisticClock className="w-5 h-5 drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]" />
                                    </div>
                                    <div>
                                      <div className="text-[10px] sm:text-xs text-cyan-200 font-outfit font-bold tracking-wide">{scheduleDraft.eventTimingLabel}</div>
                                      <div className="font-outfit font-black text-white text-xs sm:text-sm">{scheduleDraft.eventTimeRange}</div>
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <div className="relative z-10 mt-auto pt-3 border-t border-white/15">
                                <div className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500/40 via-sky-500/35 to-violet-500/35 hover:from-cyan-500/60 hover:to-sky-500/60 border border-cyan-300/60 text-white font-outfit font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_4px_18px_rgba(0,229,255,0.3)] backdrop-blur-md cursor-pointer transition-all hover:scale-[1.02]">
                                  <RealisticCalendar className="w-4 h-4 drop-shadow-sm" />
                                  <span>+ Add to Google Calendar</span>
                                </div>
                              </div>
                            </div>

                            {/* Venue Card Preview */}
                            <div className="rounded-2xl p-4 sm:p-5 flex flex-col justify-between translucent-glass-card light-spotlight-card border border-cyan-400/40 hover:border-cyan-300/60 bg-white/[0.06] backdrop-blur-xl relative overflow-hidden transition-all duration-300 shadow-[0_8px_30px_rgba(0,0,0,0.35)] group">
                              <div className="light-spotlight-overlay" />
                              <div className="light-spotlight-border" />
                              <div className="card-top-light-beam" />

                              <div className="relative z-10">
                                {/* 3D Realistic Icon Badge Container */}
                                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-b from-cyan-500/35 via-cyan-900/50 to-obsidian-950/80 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_18px_rgba(6,182,212,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] mb-3 p-1 transition-transform group-hover:scale-105">
                                  <RealisticMapPin className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]" />
                                </div>

                                <span className="text-[10px] sm:text-xs text-cyan-300 font-outfit font-black uppercase tracking-widest block mb-1">
                                  LOCATION &amp; BLUEPRINT
                                </span>
                                <h4 className="font-outfit font-black text-xl sm:text-2xl text-white tracking-tight mb-1 leading-snug">
                                  {scheduleDraft.venueTitle}
                                </h4>
                                <p className="text-xs sm:text-sm text-slate-200 font-outfit font-bold mb-3 subheading-readable leading-relaxed">
                                  {scheduleDraft.venueSubtitle}
                                </p>
                                
                                {/* Radar Location Box */}
                                <div className="relative rounded-xl overflow-hidden border border-cyan-400/50 bg-white/[0.08] backdrop-blur-md p-2.5 sm:p-3 mb-3 flex items-center justify-between gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                                  <div className="absolute inset-0 cyber-grid opacity-25 pointer-events-none" />
                                  <div className="absolute inset-0 bg-gradient-to-r from-cyan-950/30 via-transparent to-transparent pointer-events-none" />

                                  <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                                    <div className="relative flex items-center justify-center shrink-0">
                                      <span className="absolute w-5 h-5 rounded-full bg-cyan-400/50 animate-ping" />
                                      <div className="w-7 h-7 rounded-full bg-cyan-500/40 border-2 border-cyan-300 flex items-center justify-center shadow-[0_0_14px_rgba(6,182,212,0.8)]">
                                        <RealisticMapPin className="w-4 h-4 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                                      </div>
                                    </div>
                                    <div className="min-w-0">
                                      <div className="text-white font-outfit font-black text-xs sm:text-sm truncate">{scheduleDraft.venueSectorTag}</div>
                                      <div className="text-cyan-300 text-[10px] sm:text-xs font-mono font-bold tracking-wide mt-0.5">{scheduleDraft.venueCoordinates}</div>
                                    </div>
                                  </div>

                                  <div className="relative z-10 flex items-center gap-1.5 text-[10px] font-mono text-cyan-200 bg-white/[0.12] px-2 py-1 rounded-lg border border-white/25 backdrop-blur-md font-bold shrink-0">
                                    <RealisticCompass className="w-3.5 h-3.5 shrink-0 drop-shadow-sm" />
                                    <span>{scheduleDraft.venueGateTag}</span>
                                  </div>
                                </div>
                              </div>

                              <div className="relative z-10 mt-auto pt-3 border-t border-white/15">
                                <div className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500/30 via-slate-800/80 to-obsidian-950 hover:from-cyan-500/50 hover:to-slate-800/90 border border-cyan-400/40 text-white font-outfit font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(0,0,0,0.5)] backdrop-blur-md cursor-pointer transition-all hover:scale-[1.02]">
                                  <RealisticNavigation className="w-4 h-4 drop-shadow-sm text-cyan-200" />
                                  <span>Open in Google Maps Navigation</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Teaser Overlay Preview when locked */}
                          {isSimulatedLocked && (
                            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center backdrop-blur-md bg-obsidian-950/75 border border-cyan-400/35 rounded-2xl">
                              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/50 text-cyan-300 text-[10px] font-outfit font-black uppercase tracking-wider mb-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                                <span>{scheduleDraft.teaserBadge}</span>
                              </div>
                              <h4 className="font-outfit font-black text-2xl sm:text-3xl text-white tracking-tight mb-1.5">
                                {scheduleDraft.teaserTitle}
                              </h4>
                              <p className="text-xs text-cyan-100/90 font-outfit max-w-sm mx-auto leading-relaxed mb-3">
                                {scheduleDraft.teaserMessage}
                              </p>
                              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/[0.08] border border-white/20 text-white font-outfit font-bold text-[11px]">
                                <span className="text-cyan-200">{scheduleDraft.teaserPill}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                  </div>

                </div>
              )}

              {/* ================================================================= */}
              {/* TAB 5: PORTAL SETTINGS & LIVE BROADCAST NEXUS */}
              {/* ================================================================= */}
              {activeTab === 'settings' && (
                <div className="space-y-6 max-w-3xl mx-auto">
                  
                  {/* Broadcast Banner Config */}
                  <div className="p-5 rounded-2xl bg-obsidian-950/70 border border-white/10">
                    <h3 className="font-outfit font-bold text-base text-white mb-1 flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-cyan-400" />
                      Live Website Broadcast Marquee
                    </h3>
                    <p className="text-xs text-slate-400 mb-4">
                      Broadcast real-time announcements, urgent gate advisories, or artist schedule updates directly across the top banner of the website.
                    </p>

                    <div className="space-y-3">
                      <div>
                        <label className="text-xs font-semibold text-slate-300 block mb-1">
                          Announcement Message
                        </label>
                        <textarea
                          rows={2}
                          value={broadcastDraft}
                          onChange={(e) => setBroadcastDraft(e.target.value)}
                          placeholder="e.g. ✨ Gates Open at 6:00 PM • Bring College ID • DJ VORTEX at 8:30 PM"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-400"
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={broadcastActiveDraft}
                            onChange={(e) => setBroadcastActiveDraft(e.target.checked)}
                            className="rounded border-slate-700 bg-obsidian-900 text-cyan-500 focus:ring-cyan-500/30"
                          />
                          <span>Show Announcement Bar on Website</span>
                        </label>

                        <button
                          onClick={handleSaveBroadcast}
                          className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-obsidian-950 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
                        >
                          Publish Broadcast
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Live Google Sheets & Excel Cloud Integration */}
                  <div className="p-5 rounded-2xl bg-obsidian-950/70 border border-emerald-500/40 shadow-[0_0_25px_rgba(16,185,129,0.1)]">
                    <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
                      <div>
                        <h3 className="font-outfit font-bold text-base text-white flex items-center gap-2">
                          <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                          <span>Google Sheets &amp; Excel Online Real-Time Sync</span>
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Stores: Payment Time, Full Name, Registration No, Category, Amount Paid, Phone Number, Refreshment Preference (Veg/Non-Veg), UTR No, Ticket ID.
                        </p>
                      </div>

                      {safeExternalUrl(settings.sheetsSpreadsheetUrl, '') && (
                        <a
                          href={safeExternalUrl(settings.sheetsSpreadsheetUrl, '')}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(16,185,129,0.2)] shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Open Live Sheet</span>
                        </a>
                      )}
                    </div>

                    <div className="space-y-4 text-xs">
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">
                          Viewable Spreadsheet Link (Google Sheets or OneDrive Excel)
                        </label>
                        <input
                          type="url"
                          value={sheetsSpreadsheetDraft}
                          onChange={(e) => setSheetsSpreadsheetDraft(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/your-sheet-id/edit"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/10 text-white text-xs font-mono focus:outline-none focus:border-emerald-400"
                        />
                        <span className="text-[10px] text-slate-500 mt-1 block">
                          Paste your online Google Sheets or Excel Online link here to easily view payments in 1 click.
                        </span>
                      </div>

                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">
                          Google Apps Script Webhook URL (For Automatic Real-Time Row Appending)
                        </label>
                        <input
                          type="url"
                          value={sheetsWebhookDraft}
                          onChange={(e) => setSheetsWebhookDraft(e.target.value)}
                          placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-obsidian-900 border border-white/10 text-white text-xs font-mono focus:outline-none focus:border-emerald-400"
                        />
                        <span className="text-[10px] text-slate-500 mt-1 block">
                          Every new ticket generated from the Fresher or Senior checkout will automatically POST to this webhook URL.
                        </span>
                      </div>

                      <div className="pt-2 flex items-center justify-between flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setShowScriptModal(true)}
                          className="text-cyan-400 hover:text-cyan-300 underline font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <span>How to set up Google Sheets Webhook in 2 minutes (Click for Code)</span>
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSyncAllToSheets}
                            disabled={isSyncingSheets || !sheetsWebhookDraft}
                            className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-40"
                            title="Sends all current attendee records to your online sheet"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isSyncingSheets ? 'animate-spin' : ''}`} />
                            <span>{isSyncingSheets ? 'Syncing...' : 'Sync All Records Now'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSaveSheetsConfig}
                            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-obsidian-950 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            Save Sheet Settings
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Financial & Ticket Config */}
                  <div className="p-5 rounded-2xl bg-obsidian-950/70 border border-white/10">
                    <h3 className="font-outfit font-bold text-base text-white mb-1 flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-emerald-400" />
                      Event Pricing &amp; Bank UPI Details
                    </h3>
                    <p className="text-xs text-slate-400 mb-4">
                      Parameters used for dynamic QR codes and checkout ledger.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div>
                        <label className="text-slate-400 block mb-1">Fresher VIP Ticket Price (INR)</label>
                        <input
                          type="number"
                          value={settings.fresherPrice}
                          readOnly
                          className="w-full px-3 py-2 rounded-xl bg-obsidian-900/60 border border-white/10 text-slate-300 font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-slate-400 block mb-1">Senior VIP Ticket Price (INR)</label>
                        <input
                          type="number"
                          value={settings.seniorPrice}
                          readOnly
                          className="w-full px-3 py-2 rounded-xl bg-obsidian-900/60 border border-white/10 text-slate-300 font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-slate-400 block mb-1">Receiving UPI VPA</label>
                        <input
                          type="text"
                          value={settings.upiId}
                          readOnly
                          className="w-full px-3 py-2 rounded-xl bg-obsidian-900/60 border border-white/10 text-slate-300 font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-slate-400 block mb-1">Payee Name</label>
                        <input
                          type="text"
                          value={settings.payeeName}
                          readOnly
                          className="w-full px-3 py-2 rounded-xl bg-obsidian-900/60 border border-white/10 text-slate-300 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Admin Security Passcode Info */}
                  <div className="p-5 rounded-2xl bg-obsidian-950/70 border border-white/10">
                    <h3 className="font-outfit font-bold text-base text-white mb-1 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-cyber-violet" />
                      Portal Security Keys
                    </h3>
                    <p className="text-xs text-slate-400 mb-3">
                      Authorized passkeys for ELIXORA administrator access.
                    </p>

                    <div className="flex items-center gap-3 text-xs font-mono">
                      <span className="text-slate-400">Master Passcode:</span>
                      <code className="px-2 py-1 rounded bg-black/40 border border-cyan-500/30 text-cyan-300 font-bold tracking-wider">
                        •••••••• (Protected)
                      </code>
                      <span className="text-slate-500">•</span>
                      <span className="text-slate-400">Emergency Backup:</span>
                      <code className="px-2 py-1 rounded bg-black/40 border border-purple-500/30 text-purple-300 font-bold tracking-wider">
                        •••••••• (Protected)
                      </code>
                    </div>
                  </div>

                  {/* Data Reset & Export */}
                  <div className="p-5 rounded-2xl bg-obsidian-950/70 border border-rose-500/30">
                    <h3 className="font-outfit font-bold text-base text-rose-300 mb-1 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-400" />
                      Danger Zone &amp; Data Maintenance
                    </h3>
                    <p className="text-xs text-slate-400 mb-4">
                      Restore default demo datasets or download full offline backup.
                    </p>

                    <div className="flex items-center gap-3 flex-wrap">
                      <button
                        onClick={() => adminStore.exportToCSV()}
                        className="px-4 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 text-xs font-bold transition-all cursor-pointer"
                      >
                        Download Full CSV Backup
                      </button>

                      <button
                        onClick={handleResetData}
                        className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-bold transition-all cursor-pointer"
                      >
                        Wipe All Attendee Data (Reset to 0)
                      </button>
                    </div>
                  </div>

                </div>
              )}

            </div>
          </>
        )}

      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: VIEW PAYMENT SCREENSHOT PROOF */}
      {/* ===================================================================== */}
      {selectedProof && (() => {
        const rawPhotoUrl = selectedProof.screenshot || selectedProof.screenshotUrl || selectedProof['SCREENSHOT'] || selectedProof.photo || selectedProof.receipt_url || selectedProof['RECEIPT'];
        const photoUrl = safeImageUrl(rawPhotoUrl);
        const isSupabaseUrl = typeof photoUrl === 'string' && (photoUrl.includes('supabase.co') || photoUrl.startsWith('https://'));

        const handleDownload = async () => {
          if (!photoUrl) return;
          try {
            const filename = `receipt_${selectedProof.ticketId || selectedProof.rollNo || 'proof'}.jpg`;
            if (photoUrl.startsWith('data:')) {
              const link = document.createElement('a');
              link.href = photoUrl;
              link.download = filename;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            } else {
              const res = await fetch(photoUrl);
              const blob = await res.blob();
              const objectUrl = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = objectUrl;
              link.download = filename;
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              URL.revokeObjectURL(objectUrl);
            }
          } catch (e) {
            const safeFallbackUrl = safeExternalUrl(photoUrl, '');
            if (safeFallbackUrl) window.open(safeFallbackUrl, '_blank', 'noopener,noreferrer');
          }
        };

        return (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
            <div className="relative w-full max-w-2xl bg-obsidian-900 border border-cyan-500/40 rounded-2xl shadow-2xl p-4 sm:p-6 text-slate-100 flex flex-col max-h-[92vh] overflow-hidden">
              {/* Header */}
              <div className="flex items-start justify-between pb-3.5 border-b border-white/10 gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-outfit font-extrabold text-base sm:text-lg text-white flex items-center gap-2">
                      <Image className="w-5 h-5 text-cyan-400" />
                      Uploaded Payment Proof &amp; Photo
                    </h3>
                    {isSupabaseUrl ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Supabase Storage
                      </span>
                    ) : photoUrl ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 border border-cyan-500/40 text-cyan-300">
                        Direct Upload
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-300 mt-1 truncate">
                    <span className="font-bold text-white">{selectedProof.fullName}</span> • Roll: <span className="font-mono text-cyan-300">{selectedProof.rollNo}</span> • Ticket: <span className="font-mono text-purple-300">{selectedProof.ticketId}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {photoUrl && (
                    <>
                      <button
                        type="button"
                        onClick={handleDownload}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-cyan-300 hover:text-white transition-colors cursor-pointer"
                        title="Download photo to your device"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <a
                        href={photoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 hover:text-white transition-colors cursor-pointer"
                        title="Open original high-res image in new tab / Supabase"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </>
                  )}
                  <button
                    onClick={() => setSelectedProof(null)}
                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer ml-1"
                    title="Close preview"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Main Photo View Canvas */}
              <div className="flex-1 overflow-y-auto py-3.5 flex flex-col items-center justify-center min-h-[220px]">
                {photoUrl ? (
                  <div className="relative group w-full flex flex-col items-center justify-center">
                    <div className="relative rounded-xl overflow-hidden border border-white/15 bg-black/60 shadow-2xl max-h-[55vh] flex items-center justify-center p-1">
                      <img
                        src={photoUrl}
                        alt={`Receipt uploaded by ${selectedProof.fullName}`}
                        className="max-h-[52vh] max-w-full object-contain rounded-lg"
                      />
                    </div>
                    {isSupabaseUrl && (
                      <p className="text-[10px] text-slate-400 mt-2 font-mono flex items-center gap-1 truncate max-w-full px-2">
                        <span className="text-emerald-400">●</span> Supabase URL: <a href={photoUrl} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline truncate">{photoUrl}</a>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="py-14 text-center text-slate-400 text-xs px-4">
                    <CreditCard className="w-12 h-12 mx-auto mb-2 text-slate-600" />
                    <p className="font-semibold text-slate-300">No photo/screenshot was uploaded for this attendee.</p>
                    <p className="text-[11px] text-slate-500 mt-1">Attendees who register via cash or direct admin issuance might not have an uploaded receipt slip.</p>
                  </div>
                )}
              </div>

              {/* Attendee & Transaction Context Strip */}
              <div className="p-3 rounded-xl bg-black/40 border border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono mb-3">
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">Payment UTR / Ref</span>
                  <span className="text-cyan-300 font-bold truncate block">{selectedProof.utrNumber || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">Amount</span>
                  <span className="text-emerald-400 font-bold">₹{selectedProof.ticketPrice || 399}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">Verification Status</span>
                  <span className={`font-bold ${
                    selectedProof.status === 'VERIFIED' ? 'text-emerald-400' :
                    selectedProof.status === 'REJECTED' ? 'text-rose-400' : 'text-amber-400'
                  }`}>
                    {selectedProof.status || 'PENDING'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block font-sans">Pass Type</span>
                  <span className="text-purple-300 font-bold">
                    {selectedProof.isSenior ? 'SENIOR VIP' : 'FRESHER'}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-slate-400">
                  Phone: <strong className="text-slate-200 font-mono">{selectedProof.phone || 'N/A'}</strong>
                </span>

                <div className="flex items-center gap-2">
                  {selectedProof.status !== 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() => {
                        handleApprove(selectedProof.ticketId);
                        setSelectedProof(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-obsidian-950 font-bold text-xs cursor-pointer shadow-lg shadow-emerald-500/20 transition-all flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve Payment
                    </button>
                  )}

                  {selectedProof.status !== 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => {
                        handleInitiateReject(selectedProof);
                        setSelectedProof(null);
                      }}
                      className="px-4 py-2 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30 font-bold text-xs cursor-pointer transition-all flex items-center gap-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject Payment
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedProof(null)}
                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 text-xs font-semibold cursor-pointer transition-all"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL 2: MANUAL ISSUE PASS */}
      {/* ===================================================================== */}
      {isAddPassOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-obsidian-900 border border-cyan-500/40 rounded-2xl shadow-2xl p-5 text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <h3 className="font-outfit font-bold text-base text-white flex items-center gap-2">
                <Ticket className="w-4 h-4 text-cyan-400" />
                Issue Manual VIP Pass
              </h3>
              <button
                onClick={() => setIsAddPassOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateManualPass} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={manualPass.fullName}
                  onChange={(e) => setManualPass({ ...manualPass, fullName: e.target.value })}
                  placeholder="e.g. John Doe"
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">College Roll / Student ID *</label>
                <input
                  type="text"
                  required
                  value={manualPass.rollNo}
                  onChange={(e) => setManualPass({ ...manualPass, rollNo: e.target.value })}
                  placeholder="e.g. 26110099"
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Contact Phone</label>
                  <input
                    type="tel"
                    value={manualPass.phone}
                    onChange={(e) => setManualPass({ ...manualPass, phone: e.target.value })}
                    placeholder="10-digit phone"
                    className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Food Preference</label>
                  <select
                    value={manualPass.diet}
                    onChange={(e) => setManualPass({ ...manualPass, diet: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                  >
                    <option value="Veg">Veg</option>
                    <option value="Non-Veg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Category / Role</label>
                <select
                  value={manualPass.isSenior ? 'SENIOR' : 'FRESHER'}
                  onChange={(e) => setManualPass({ ...manualPass, isSenior: e.target.value === 'SENIOR' })}
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                >
                  <option value="FRESHER">VIP Fresher (₹399)</option>
                  <option value="SENIOR">Senior VIP Pass (₹600)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">UPI Transaction / UTR (Optional)</label>
                <input
                  type="text"
                  value={manualPass.utrNumber}
                  onChange={(e) => setManualPass({ ...manualPass, utrNumber: e.target.value })}
                  placeholder="e.g. 429100000000 or CASH_DESK"
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddPassOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white font-bold shadow-neon-cyan cursor-pointer"
                >
                  Generate Pass
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: ADD SENIOR TO AUTHORIZED ROSTER */}
      {/* ===================================================================== */}
      {isAddSeniorOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-obsidian-900 border border-cyan-500/40 rounded-2xl shadow-2xl p-5 text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <h3 className="font-outfit font-bold text-base text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-cyan-400" />
                Authorize New Senior
              </h3>
              <button
                onClick={() => setIsAddSeniorOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSenior} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Registration / Roll No *</label>
                <input
                  type="text"
                  required
                  value={newSenior.rollNo}
                  onChange={(e) => setNewSenior({ ...newSenior, rollNo: e.target.value })}
                  placeholder="e.g. 25110073"
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Senior Full Name *</label>
                <input
                  type="text"
                  required
                  value={newSenior.name}
                  onChange={(e) => setNewSenior({ ...newSenior, name: e.target.value })}
                  placeholder="e.g. Priya Sharma"
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Batch / Designation</label>
                <input
                  type="text"
                  value={newSenior.batch}
                  onChange={(e) => setNewSenior({ ...newSenior, batch: e.target.value })}
                  placeholder="Batch of '25 • Senior"
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddSeniorOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white font-bold shadow-neon-cyan cursor-pointer"
                >
                  Add to Roster
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: REJECTION REASON PROMPT */}
      {/* ===================================================================== */}
      {rejectingItem && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-sm bg-obsidian-900 border border-rose-500/40 rounded-2xl shadow-2xl p-5 text-slate-100">
            <h3 className="font-outfit font-bold text-base text-rose-300 mb-2 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
              Reject Registration
            </h3>
            <p className="text-xs text-slate-300 mb-3">
              Mark pass <strong>{rejectingItem.ticketId}</strong> ({rejectingItem.fullName}) as rejected. Provide reason for attendee reference:
            </p>

            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. UTR number not found in college bank ledger or invalid receipt screenshot."
              className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white text-xs focus:outline-none focus:border-rose-400 mb-4"
            />

            <div className="flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                className="px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                className="px-4 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold cursor-pointer"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: EDIT ATTENDEE REGISTRATION */}
      {/* ===================================================================== */}
      {editingItem && (
        <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg bg-obsidian-900 border border-cyan-500/50 rounded-2xl shadow-2xl p-5 text-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div>
                <h3 className="font-outfit font-bold text-base text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-cyan-400" />
                  Edit & Control Registration
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  Ticket ID: <span className="text-cyan-300 font-bold">{editingItem.ticketId}</span>
                </p>
              </div>
              <button
                onClick={() => setEditingItem(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editingItem.fullName || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, fullName: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Registration / Roll No *</label>
                  <input
                    type="text"
                    required
                    value={editingItem.rollNo || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, rollNo: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono uppercase focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Mobile / WhatsApp No.</label>
                  <input
                    type="tel"
                    value={editingItem.phone || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, phone: e.target.value })}
                    placeholder="e.g. 9876543210"
                    className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">12-Digit UTR Number</label>
                  <input
                    type="text"
                    value={editingItem.utrNumber || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, utrNumber: e.target.value })}
                    placeholder="12-digit UPI reference"
                    className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Pass Category</label>
                  <select
                    value={editingItem.isSenior ? 'SENIOR' : 'FRESHER'}
                    onChange={(e) => {
                      const isSenior = e.target.value === 'SENIOR';
                      setEditingItem({
                        ...editingItem,
                        isSenior,
                        ticketPrice: isSenior ? 600 : 399,
                        batch: isSenior ? "Batch of '25 • Senior" : "Batch of '26 • Fresher",
                      });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="FRESHER">Fresher (₹399)</option>
                    <option value="SENIOR">Senior VIP (₹600)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Food Preference</label>
                  <select
                    value={editingItem.diet || 'Veg'}
                    onChange={(e) => setEditingItem({ ...editingItem, diet: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="Veg">Vegetarian</option>
                    <option value="Non-Veg">Non-Vegetarian</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Status</label>
                  <select
                    value={editingItem.status || 'VERIFIED'}
                    onChange={(e) => setEditingItem({ ...editingItem, status: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="VERIFIED">VERIFIED</option>
                    <option value="PENDING">PENDING</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
              </div>

              {/* Gate Attendance Toggle */}
              <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">Gate Attendance Check-In</div>
                  <div className="text-[11px] text-slate-400">Mark attendee as entered through event security</div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingItem({
                    ...editingItem,
                    checkedIn: !editingItem.checkedIn,
                    checkedInAt: !editingItem.checkedIn ? new Date().toLocaleTimeString('en-IN') : null
                  })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    editingItem.checkedIn
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/50'
                      : 'bg-white/5 text-slate-400 border border-white/10'
                  }`}
                >
                  {editingItem.checkedIn ? '✓ Checked In' : '○ Not At Gate'}
                </button>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleDelete(editingItem);
                    setEditingItem(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Pass</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingItem(null)}
                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white font-bold shadow-neon-cyan flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save & Sync</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: EDIT SENIOR ROSTER ENTRY */}
      {/* ===================================================================== */}
      {editingSenior && (
        <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-md bg-obsidian-900 border border-cyan-500/50 rounded-2xl shadow-2xl p-5 text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div>
                <h3 className="font-outfit font-bold text-base text-white flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-cyan-400" />
                  Edit Senior Roster Member
                </h3>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  Roll: <span className="text-cyan-300 font-bold">{editingSenior.originalRollNo}</span>
                </p>
              </div>
              <button
                onClick={() => setEditingSenior(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSeniorEdit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Senior Full Name *</label>
                <input
                  type="text"
                  required
                  value={editingSenior.name || ''}
                  onChange={(e) => setEditingSenior({ ...editingSenior, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Registration / Roll No *</label>
                <input
                  type="text"
                  required
                  value={editingSenior.rollNo || ''}
                  onChange={(e) => setEditingSenior({ ...editingSenior, rollNo: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white font-mono uppercase focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Branch / Department</label>
                <input
                  type="text"
                  value={editingSenior.branch || 'Biotechnology'}
                  onChange={(e) => setEditingSenior({ ...editingSenior, branch: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Batch / Cohort</label>
                <input
                  type="text"
                  value={editingSenior.batch || "Batch of '25 • Senior"}
                  onChange={(e) => setEditingSenior({ ...editingSenior, batch: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-obsidian-950 border border-white/10 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleDeleteSenior(editingSenior.originalRollNo, editingSenior.name);
                    setEditingSenior(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Senior</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSenior(null)}
                    className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white font-bold shadow-neon-cyan flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: GOOGLE APPS SCRIPT WEBHOOK SETUP GUIDE */}
      {/* ===================================================================== */}
      {showScriptModal && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl bg-obsidian-900 border border-emerald-500/50 rounded-2xl shadow-2xl p-5 sm:p-6 text-slate-100 flex flex-col max-h-[92vh]">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                <h3 className="font-outfit font-bold text-base text-white">
                  Google Sheets &amp; Excel Live Webhook Setup Guide
                </h3>
              </div>
              <button
                onClick={() => setShowScriptModal(false)}
                className="p-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs font-outfit">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                ✨ <strong>Zero server required!</strong> Every ticket payment will be appended as a new row in your Google Sheet in real-time. You can view or download it as an Excel (.xlsx) file at any moment.
              </div>

              <div className="space-y-3 text-slate-300">
                <div className="flex gap-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center font-bold text-[11px] shrink-0">1</span>
                  <span>Open <a href="https://docs.google.com/spreadsheets/d/1K5EIJ0YWwLzctCVlQHbAu212kaiYvKIOB53HMm6RKLQ/edit?hl=en-GB&gid=0#gid=0" target="_blank" rel="noopener noreferrer" className="text-cyan-400 underline font-bold">your ELIXORA Google Sheet</a> in your browser.</span>
                </div>

                <div className="flex gap-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center font-bold text-[11px] shrink-0">2</span>
                  <span>In the top menu, click <strong>Extensions</strong> → <strong>Apps Script</strong>.</span>
                </div>

                <div className="flex gap-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center font-bold text-[11px] shrink-0">3</span>
                  <span>Delete any existing code in the editor, and paste this script:</span>
                </div>

                <div className="relative">
                  <pre className="p-3.5 rounded-xl bg-black/70 border border-white/10 font-mono text-[11px] text-cyan-200 overflow-x-auto select-all max-h-72">
{`function getOrCreateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    try {
      ss = SpreadsheetApp.openById("1K5EIJ0YWwLzctCVlQHbAu212kaiYvKIOB53HMm6RKLQ");
    } catch(err) {}
  }
  return ss ? ss.getActiveSheet() : SpreadsheetApp.getActiveSheet();
}

function setupProperTable(sheet) {
  var headers = [
    "Payment Time / Date",
    "Name of Student",
    "Registration / Roll Number",
    "Pass Category",
    "Amount Paid (INR)",
    "Phone Number",
    "Refreshment Preference",
    "UPI UTR / Ref Number",
    "Ticket ID",
    "Verification Status",
    "Gate Check-In",
    "Senior Quote / Notes"
  ];
  
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  } else {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  
  // Format Header Row (Executive Navy + Cyan + Bold + 38px height)
  var headerRange = sheet.getRange(1, 1, 1, headers.length);
  headerRange.setBackground("#0F172A");
  headerRange.setFontColor("#38BDF8");
  headerRange.setFontWeight("bold");
  headerRange.setFontSize(11);
  headerRange.setHorizontalAlignment("center");
  sheet.setRowHeight(1, 38);
  sheet.setFrozenRows(1);
  
  // Format Currency column (Column E)
  sheet.getRange("E2:E").setNumberFormat("₹#,##0");
}

// Click "Run" on this function once in Apps Script to instantly draw the headers!
function initialSetup() {
  var sheet = getOrCreateSheet();
  setupProperTable(sheet);
}

function doGet(e) {
  return ContentService.createTextOutput("ELIXORA Live Sync Active!")
    .setMimeType(ContentService.MimeType.TEXT);
}

function doPost(e) {
  try {
    var sheet = getOrCreateSheet();
    if (sheet.getLastRow() === 0) {
      setupProperTable(sheet);
    }
    
    var data = {};
    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        data = e.parameter || {};
      }
    } else if (e && e.parameter) {
      data = e.parameter;
    }

    sheet.appendRow([
      data.paymentTime || new Date().toLocaleString("en-IN", {timeZone: "Asia/Kolkata"}),
      data.fullName || "",
      data.rollNo || "",
      data.category || "Pass",
      data.ticketPrice || 0,
      data.phone || "",
      data.diet || "Veg",
      data.utrNumber || "N/A",
      data.ticketId || "",
      data.status || "VERIFIED",
      data.gateCheckIn || "NO",
      data.seniorQuote || ""
    ]);
    
    var lastRow = sheet.getLastRow();
    var rowBg = (lastRow % 2 === 0) ? "#F8FAFC" : "#FFFFFF";
    var dataRange = sheet.getRange(lastRow, 1, 1, 12);
    dataRange.setBackground(rowBg);
    dataRange.setFontSize(10);
    
    return ContentService.createTextOutput(JSON.stringify({ status: "success", row: lastRow }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`}
                  </pre>
                  <button
                    type="button"
                    onClick={() => {
                      copyTextSafely(`function getOrCreateSheet() {\n  var ss = SpreadsheetApp.getActiveSpreadsheet();\n  if (!ss) {\n    try {\n      ss = SpreadsheetApp.openById("1K5EIJ0YWwLzctCVlQHbAu212kaiYvKIOB53HMm6RKLQ");\n    } catch(err) {}\n  }\n  return ss ? ss.getActiveSheet() : SpreadsheetApp.getActiveSheet();\n}\n\nfunction setupProperTable(sheet) {\n  var headers = [\n    "Payment Time / Date",\n    "Name of Student",\n    "Registration / Roll Number",\n    "Pass Category",\n    "Amount Paid (INR)",\n    "Phone Number",\n    "Refreshment Preference",\n    "UPI UTR / Ref Number",\n    "Ticket ID",\n    "Verification Status",\n    "Gate Check-In",\n    "Senior Quote / Notes"\n  ];\n  if (sheet.getLastRow() === 0) {\n    sheet.appendRow(headers);\n  } else {\n    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);\n  }\n  var headerRange = sheet.getRange(1, 1, 1, headers.length);\n  headerRange.setBackground("#0F172A");\n  headerRange.setFontColor("#38BDF8");\n  headerRange.setFontWeight("bold");\n  headerRange.setFontSize(11);\n  headerRange.setHorizontalAlignment("center");\n  sheet.setRowHeight(1, 38);\n  sheet.setFrozenRows(1);\n  sheet.getRange("E2:E").setNumberFormat("₹#,##0");\n}\n\nfunction initialSetup() {\n  var sheet = getOrCreateSheet();\n  setupProperTable(sheet);\n}\n\nfunction doGet(e) {\n  return ContentService.createTextOutput("ELIXORA Live Sync Active!").setMimeType(ContentService.MimeType.TEXT);\n}\n\nfunction doPost(e) {\n  try {\n    var sheet = getOrCreateSheet();\n    if (sheet.getLastRow() === 0) {\n      setupProperTable(sheet);\n    }\n    var data = {};\n    if (e && e.postData && e.postData.contents) {\n      try { data = JSON.parse(e.postData.contents); } catch (err) { data = e.parameter || {}; }\n    } else if (e && e.parameter) {\n      data = e.parameter;\n    }\n    sheet.appendRow([\n      data.paymentTime || new Date().toLocaleString("en-IN", {timeZone: "Asia/Kolkata"}),\n      data.fullName || "",\n      data.rollNo || "",\n      data.category || "Pass",\n      data.ticketPrice || 0,\n      data.phone || "",\n      data.diet || "Veg",\n      data.utrNumber || "N/A",\n      data.ticketId || "",\n      data.status || "VERIFIED",\n      data.gateCheckIn || "NO",\n      data.seniorQuote || ""\n    ]);\n    var lastRow = sheet.getLastRow();\n    var rowBg = (lastRow % 2 === 0) ? "#F8FAFC" : "#FFFFFF";\n    var dataRange = sheet.getRange(lastRow, 1, 1, 12);\n    dataRange.setBackground(rowBg);\n    dataRange.setFontSize(10);\n    return ContentService.createTextOutput(JSON.stringify({ status: "success", row: lastRow })).setMimeType(ContentService.MimeType.JSON);\n  } catch (err) {\n    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: err.toString() })).setMimeType(ContentService.MimeType.JSON);\n  }\n}`);
                      notifySuccess('Enhanced Google Apps Script copied to clipboard!');
                    }}
                    className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy Script</span>
                  </button>
                </div>

                <div className="flex gap-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center font-bold text-[11px] shrink-0">4</span>
                  <span>Click <strong>Deploy</strong> (top right) → <strong>New deployment</strong> → Select <strong>Web app</strong>.</span>
                </div>

                <div className="flex gap-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center font-bold text-[11px] shrink-0">5</span>
                  <span>Set <strong>Who has access</strong> to <strong>"Anyone"</strong> (crucial so the website can post data), then click <strong>Deploy</strong>.</span>
                </div>

                <div className="flex gap-2">
                  <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 flex items-center justify-center font-bold text-[11px] shrink-0">6</span>
                  <span>Copy the generated <strong>Web app URL</strong> (starts with <code>https://script.google.com/macros/s/...</code>) and paste it into the <strong>Google Apps Script Webhook URL</strong> box in settings!</span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setShowScriptModal(false)}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-600 text-white font-bold text-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
