import { useEffect, useState, type FormEvent } from 'react';
import {
  LogIn,
  RefreshCw,
  Trash2,
  Plus,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  ADMIN_ROLE_LABELS,
  ANNOUNCEMENT_CATEGORY_LABELS,
  BLUEPRINT_LIMITS,
  OperationType,
  STATUS_META,
  type AdminRole,
  type AdminUserRecord,
  type AnnouncementCategory,
  type AnnouncementRecord,
  type ApplicationStatus,
  type ServiceApplication,
} from '../types';
import { INITIAL_ANNOUNCEMENT_TEMPLATE, KUA_ASSETS, SERVICE_CATEGORIES } from '../data/kuaData';
import { db, handleFirestoreError, isQuotaExceededError } from '../lib/firebase';

interface AdminDashboardProps {
  user: User | null;
  isAdmin: boolean;
  isCheckingAdmin: boolean;
  onRequireSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onBackHome: () => void;
  onAnnouncementsChanged: () => void;
}

type AdminTab = 'applications' | 'announcements' | 'staff';

const ALL_STATUSES: ApplicationStatus[] = [
  'submitted',
  'verifying',
  'revision',
  'processing',
  'completed',
  'cancelled',
];

const DEFAULT_PUBLIC_NOTES: Record<ApplicationStatus, string> = {
  submitted: 'Permohonan diterima dan menunggu verifikasi petugas KUA Welahan.',
  verifying: 'Petugas KUA Welahan sedang memverifikasi kelengkapan dokumen permohonan Anda.',
  revision: 'Mohon periksa catatan petugas pada akun Anda untuk melengkapi berkas.',
  processing: 'Berkas telah terverifikasi dan sedang dalam proses penerbitan layanan.',
  completed: 'Layanan telah selesai diproses. Silakan hadir atau ambil dokumen sesuai jadwal.',
  cancelled: 'Permohonan telah dibatalkan.',
};

export function AdminDashboard({
  user,
  isAdmin,
  isCheckingAdmin,
  onRequireSignIn,
  onSignOut,
  onBackHome,
  onAnnouncementsChanged,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('applications');

  // Applications state
  const [applications, setApplications] = useState<ServiceApplication[]>([]);
  const [isLoadingApps, setIsLoadingApps] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | ApplicationStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedApp, setSelectedApp] = useState<ServiceApplication | null>(null);
  const [draftStatus, setDraftStatus] = useState<ApplicationStatus>('submitted');
  const [draftStaffNote, setDraftStaffNote] = useState('');
  const [draftPublicNote, setDraftPublicNote] = useState('');
  const [busyMessage, setBusyMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Announcements state
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCat, setAnnCat] = useState<AnnouncementCategory>('pengumuman');
  const [annLabel, setAnnLabel] = useState('Desember 2026');

  // Staff state
  const [staffList, setStaffList] = useState<AdminUserRecord[]>([]);
  const [newStaffUid, setNewStaffUid] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<AdminRole>('operator');

  const loadAllApps = async () => {
    if (!isAdmin) return;
    setIsLoadingApps(true);
    setErrorMsg('');
    try {
      const q = query(collection(db, 'applications'), limit(100));
      const snap = await getDocs(q);
      const rows: ServiceApplication[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ServiceApplication, 'id'>),
      }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setApplications(rows);
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setErrorMsg('Kuota pembacaan harian penuh.');
      } else {
        handleFirestoreError(err, OperationType.LIST, 'applications');
      }
    } finally {
      setIsLoadingApps(false);
    }
  };

  const loadAnnouncements = async () => {
    if (!isAdmin) return;
    try {
      const q = query(collection(db, 'announcements'), limit(50));
      const snap = await getDocs(q);
      const rows: AnnouncementRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AnnouncementRecord, 'id'>),
      }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setAnnouncements(rows);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'announcements');
    }
  };

  const loadStaff = async () => {
    if (!isAdmin) return;
    try {
      const q = query(collection(db, 'admins'), limit(50));
      const snap = await getDocs(q);
      const rows: AdminUserRecord[] = snap.docs.map((d) => d.data() as AdminUserRecord);
      setStaffList(rows);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admins');
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void loadAllApps();
      void loadAnnouncements();
      void loadStaff();
    }
  }, [isAdmin]);

  const openEditor = (app: ServiceApplication) => {
    setSelectedApp(app);
    setDraftStatus(app.status);
    setDraftStaffNote(app.staffNote);
    setDraftPublicNote(DEFAULT_PUBLIC_NOTES[app.status]);
    setSuccessMsg('');
    setErrorMsg('');
  };

  const handleStatusUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedApp || !isAdmin) return;
    setBusyMessage('Menyimpan...');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'applications', selectedApp.id), {
        status: draftStatus,
        staffNote: draftStaffNote.trim().slice(0, BLUEPRINT_LIMITS.staffNoteMax),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'tracking_codes', selectedApp.ticketCode), {
        status: draftStatus,
        publicNote: (draftPublicNote.trim() || DEFAULT_PUBLIC_NOTES[draftStatus]).slice(
          0,
          BLUEPRINT_LIMITS.publicNoteMax,
        ),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setSuccessMsg(`Status permohonan ${selectedApp.ticketCode} diperbarui ke ${STATUS_META[draftStatus].label}.`);
      setSelectedApp(null);
      await loadAllApps();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setErrorMsg('Kuota harian penuh.');
      } else {
        handleFirestoreError(err, OperationType.UPDATE, `applications/${selectedApp.id}`);
      }
    } finally {
      setBusyMessage('');
    }
  };

  const handleDeleteApp = async (app: ServiceApplication) => {
    if (!isAdmin) return;
    setBusyMessage('Menghapus...');
    setErrorMsg('');
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'applications', app.id));
      batch.delete(doc(db, 'tracking_codes', app.ticketCode));
      await batch.commit();
      setSuccessMsg(`Permohonan ${app.ticketCode} dihapus.`);
      if (selectedApp?.id === app.id) setSelectedApp(null);
      await loadAllApps();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `applications/${app.id}`);
    } finally {
      setBusyMessage('');
    }
  };

  const handleCreateAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setBusyMessage('Menerbitkan...');
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await addDoc(collection(db, 'announcements'), {
        title: annTitle.trim().slice(0, BLUEPRINT_LIMITS.announcementTitleMax),
        body: annBody.trim().slice(0, BLUEPRINT_LIMITS.announcementBodyMax),
        category: annCat,
        publishedLabel: annLabel.trim().slice(0, BLUEPRINT_LIMITS.publishedLabelMax),
        isActive: true,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAnnTitle('');
      setAnnBody('');
      setSuccessMsg('Pengumuman resmi berhasil diterbitkan.');
      await loadAnnouncements();
      onAnnouncementsChanged();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'announcements');
    } finally {
      setBusyMessage('');
    }
  };

  const handlePublishTemplate = async () => {
    if (!user || !isAdmin) return;
    setBusyMessage('Menerbitkan...');
    setErrorMsg('');
    try {
      await addDoc(collection(db, 'announcements'), {
        ...INITIAL_ANNOUNCEMENT_TEMPLATE,
        isActive: true,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSuccessMsg('Maklumat Standar Pelayanan Kepdirjen 888 Tahun 2026 berhasil diterbitkan.');
      await loadAnnouncements();
      onAnnouncementsChanged();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'announcements');
    } finally {
      setBusyMessage('');
    }
  };

  const handleToggleAnnouncement = async (item: AnnouncementRecord) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'announcements', item.id), {
        isActive: !item.isActive,
        updatedAt: serverTimestamp(),
      });
      await loadAnnouncements();
      onAnnouncementsChanged();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `announcements/${item.id}`);
    }
  };

  const handleDeleteAnnouncement = async (item: AnnouncementRecord) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'announcements', item.id));
      await loadAnnouncements();
      onAnnouncementsChanged();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `announcements/${item.id}`);
    }
  };

  const handleAddStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    const cleanUid = newStaffUid.trim();
    if (!BLUEPRINT_LIMITS.idRegex.test(cleanUid) || cleanUid.length < 6) {
      setErrorMsg('Format UID Firebase tidak valid.');
      return;
    }
    setBusyMessage('Menambahkan...');
    setErrorMsg('');
    try {
      await setDoc(doc(db, 'admins', cleanUid), {
        uid: cleanUid,
        displayName: newStaffName.trim().slice(0, BLUEPRINT_LIMITS.adminNameMax),
        role: newStaffRole,
        addedBy: user.uid,
        createdAt: serverTimestamp(),
      });
      setNewStaffUid('');
      setNewStaffName('');
      setSuccessMsg('Akses petugas berhasil ditambahkan.');
      await loadStaff();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `admins/${cleanUid}`);
    } finally {
      setBusyMessage('');
    }
  };

  const handleDeleteStaff = async (uid: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'admins', uid));
      await loadStaff();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admins/${uid}`);
    }
  };

  const filteredApps = applications.filter((app) => {
    if (statusFilter !== 'all' && app.status !== statusFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        app.ticketCode.toLowerCase().includes(q) ||
        app.applicantName.toLowerCase().includes(q) ||
        app.serviceTitle.toLowerCase().includes(q) ||
        app.village.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const counts = {
    total: applications.length,
    submitted: applications.filter((a) => a.status === 'submitted').length,
    verifying: applications.filter((a) => a.status === 'verifying' || a.status === 'revision').length,
    completed: applications.filter((a) => a.status === 'completed').length,
  };

  return (
    <section className="min-h-[calc(100vh-72px)] bg-[#FAF8F4] py-12 sm:py-16">
      <div className="max-w-[1200px] mx-auto px-6 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E2DCD0] pb-6">
          <div className="flex items-center gap-4">
            <img
              src={KUA_ASSETS.logo}
              alt="Logo Kementerian Agama RI"
              className="h-12 w-12 object-contain shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <p className="text-xs text-[#A17C2F] font-medium">Panel Administrasi Petugas</p>
              <h1 className="font-serif text-3xl font-semibold text-[#17211C] leading-tight">
                Ruang Kerja KUA Welahan
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-2 px-4 py-2 border border-[#D4CCC0] bg-white text-xs font-medium text-[#17211C] hover:bg-[#F3EFE6] transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Kembali ke Portal
            </button>
            {user && (
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="px-4 py-2 text-xs font-medium text-[#6B726D] hover:text-[#17211C] transition-colors whitespace-nowrap"
              >
                Keluar
              </button>
            )}
          </div>
        </div>

        {!user ? (
          <div className="max-w-lg mx-auto bg-white border border-[#E2DCD0] p-10 text-center space-y-5">
            <ShieldCheck className="h-9 w-9 text-[#0F4C36] mx-auto" />
            <h2 className="font-serif text-3xl font-semibold text-[#17211C]">
              Autentikasi Petugas Diperlukan
            </h2>
            <p className="text-sm text-[#4F5A54] leading-relaxed">
              Masuk menggunakan akun Google resmi petugas KUA Kecamatan Welahan untuk memverifikasi
              berkas permohonan masyarakat dan mengelola pengumuman.
            </p>
            <button
              type="button"
              onClick={() => void onRequireSignIn()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap"
            >
              <LogIn className="h-4 w-4" />
              Masuk dengan Google
            </button>
          </div>
        ) : isCheckingAdmin ? (
          <div className="bg-white border border-[#E2DCD0] p-10 text-center text-sm text-[#4F5A54]">
            Memverifikasi hak akses petugas...
          </div>
        ) : !isAdmin ? (
          <div className="max-w-lg mx-auto bg-white border border-[#E2DCD0] p-10 text-center space-y-4">
            <AlertCircle className="h-9 w-9 text-[#A17C2F] mx-auto" />
            <h2 className="font-serif text-2xl font-semibold text-[#17211C]">
              Akses Terbatas untuk Petugas KUA
            </h2>
            <p className="text-sm text-[#4F5A54] leading-relaxed">
              Akun Anda (<span className="font-medium text-[#17211C]">{user.email}</span>) belum
              terdaftar sebagai petugas KUA Welahan. Untuk melacak permohonan pribadi Anda, silakan
              kembali ke halaman Lacak.
            </p>
            <p className="text-xs text-[#6B726D] font-mono break-all">UID: {user.uid}</p>
            <button
              type="button"
              onClick={onBackHome}
              className="px-6 py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors"
            >
              Kembali ke Portal Layanan
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E2DCD0] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E2DCD0]">
              <div className="p-6">
                <p className="text-xs text-[#6B726D]">Total Permohonan</p>
                <p className="font-serif text-4xl font-semibold text-[#17211C] tabular-nums mt-1">
                  {counts.total}
                </p>
              </div>
              <div className="p-6">
                <p className="text-xs text-[#6B726D]">Menunggu Verifikasi</p>
                <p className="font-serif text-4xl font-semibold text-[#A17C2F] tabular-nums mt-1">
                  {counts.submitted}
                </p>
              </div>
              <div className="p-6">
                <p className="text-xs text-[#6B726D]">Verifikasi / Perbaikan</p>
                <p className="font-serif text-4xl font-semibold text-[#1E4068] tabular-nums mt-1">
                  {counts.verifying}
                </p>
              </div>
              <div className="p-6">
                <p className="text-xs text-[#6B726D]">Layanan Selesai</p>
                <p className="font-serif text-4xl font-semibold text-[#0F4C36] tabular-nums mt-1">
                  {counts.completed}
                </p>
              </div>
            </div>

            {/* Segmented Tab Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-1 p-1 bg-[#EDE9E0]">
                {(
                  [
                    { id: 'applications', label: 'Permohonan' },
                    { id: 'announcements', label: 'Pengumuman' },
                    { id: 'staff', label: 'Daftar Petugas' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setErrorMsg('');
                      setSuccessMsg('');
                    }}
                    className={`px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-white text-[#17211C] shadow-xs'
                        : 'text-[#4F5A54] hover:text-[#17211C]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {busyMessage && <span className="text-xs text-[#0F4C36]">{busyMessage}</span>}
            </div>

            {successMsg && (
              <div className="border border-[#B7E1CC] bg-[#ECF8F1] text-[#0A3D29] px-4 py-3 text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {errorMsg && (
              <div className="border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] px-4 py-3 text-sm flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* TAB 1: APPLICATIONS */}
            {activeTab === 'applications' && (
              <div className="space-y-5">
                <div className="flex flex-col md:flex-row gap-3">
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari kode tiket, nama pemohon, desa, atau layanan..."
                    className="flex-1 h-11 px-3.5 bg-white border border-[#D4CCC0] text-sm"
                  />
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | ApplicationStatus)}
                    className="h-11 px-3.5 bg-white border border-[#D4CCC0] text-sm"
                  >
                    <option value="all">Semua Status</option>
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void loadAllApps()}
                    disabled={isLoadingApps}
                    className="h-11 px-4 bg-white border border-[#D4CCC0] text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-[#F3EFE6] whitespace-nowrap"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isLoadingApps ? 'animate-spin' : ''}`} />
                    Muat Ulang
                  </button>
                </div>

                <div className="bg-white border border-[#E2DCD0] overflow-x-auto">
                  {filteredApps.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#4F5A54]">
                      Belum ada permohonan yang sesuai filter.
                    </div>
                  ) : (
                    <table className="w-full text-left text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-[#E2DCD0] text-xs text-[#6B726D]">
                          <th className="py-3.5 px-4 font-medium">Nomor Tiket</th>
                          <th className="py-3.5 px-4 font-medium">Pemohon & Desa</th>
                          <th className="py-3.5 px-4 font-medium">Layanan</th>
                          <th className="py-3.5 px-4 font-medium">Jadwal</th>
                          <th className="py-3.5 px-4 font-medium">Status</th>
                          <th className="py-3.5 px-4 font-medium text-right">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DCD0]">
                        {filteredApps.map((app) => {
                          const cat = SERVICE_CATEGORIES.find((c) => c.id === app.category);
                          return (
                            <tr key={app.id} className="hover:bg-[#FAF8F4] transition-colors">
                              <td className="py-4 px-4 font-mono text-xs text-[#A17C2F] tabular-nums whitespace-nowrap">
                                {app.ticketCode}
                              </td>
                              <td className="py-4 px-4">
                                <p className="font-medium text-[#17211C]">{app.applicantName}</p>
                                <p className="text-xs text-[#6B726D]">
                                  {app.village} · <span className="font-mono">{app.phone}</span>
                                </p>
                              </td>
                              <td className="py-4 px-4">
                                <p className="text-[#17211C]">{app.serviceTitle}</p>
                                <p className="text-xs text-[#6B726D]">
                                  {cat?.shortLabel} · Berkas {app.checkedCount}/
                                  {app.totalRequirements}
                                </p>
                              </td>
                              <td className="py-4 px-4 font-mono text-xs tabular-nums text-[#2B3530] whitespace-nowrap">
                                {app.preferredDate}
                              </td>
                              <td className="py-4 px-4 whitespace-nowrap">
                                <span
                                  className={`text-xs font-semibold ${STATUS_META[app.status].colorClass}`}
                                >
                                  {STATUS_META[app.status].label}
                                </span>
                              </td>
                              <td className="py-4 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openEditor(app)}
                                  className="px-3 py-1.5 bg-[#0F4C36] text-white text-xs font-medium hover:bg-[#0A3526] transition-colors"
                                >
                                  Proses
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Editor Drawer/Card */}
                {selectedApp && (
                  <form
                    onSubmit={handleStatusUpdate}
                    className="bg-white border border-[#0F4C36]/40 p-6 space-y-5 animate-kua-reveal"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2DCD0] pb-4">
                      <div>
                        <p className="font-mono text-xs text-[#A17C2F] tabular-nums">
                          {selectedApp.ticketCode} · {selectedApp.serviceCode}
                        </p>
                        <h3 className="font-serif text-2xl font-semibold text-[#17211C]">
                          {selectedApp.applicantName} — {selectedApp.serviceTitle}
                        </h3>
                        <p className="text-xs text-[#4F5A54] mt-1">
                          Desa {selectedApp.village} · WA: {selectedApp.phone} · Tanggal:{' '}
                          {selectedApp.preferredDate}
                          {selectedApp.marriageLocation !== 'none'
                            ? ` · Akad: ${
                                selectedApp.marriageLocation === 'kantor'
                                  ? 'Kantor KUA (Rp 0)'
                                  : 'Luar Kantor (PNBP Rp 600.000)'
                              }`
                            : ''}
                        </p>
                        {selectedApp.notes && (
                          <p className="text-sm text-[#2B3530] mt-2">
                            Catatan warga: {selectedApp.notes}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteApp(selectedApp)}
                        className="inline-flex items-center gap-1.5 text-xs text-[#991B1B] hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#17211C] mb-1.5">
                          Status Layanan
                        </label>
                        <select
                          value={draftStatus}
                          onChange={(e) => {
                            const next = e.target.value as ApplicationStatus;
                            setDraftStatus(next);
                            setDraftPublicNote(DEFAULT_PUBLIC_NOTES[next]);
                          }}
                          className="w-full h-11 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                        >
                          {ALL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-xs font-medium text-[#17211C] mb-1.5">
                          Catatan Publik (Muncul di Lacak Tiket — Tanpa Data Pribadi)
                        </label>
                        <input
                          type="text"
                          maxLength={BLUEPRINT_LIMITS.publicNoteMax}
                          value={draftPublicNote}
                          onChange={(e) => setDraftPublicNote(e.target.value)}
                          className="w-full h-11 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#17211C] mb-1.5">
                        Catatan Verifikasi untuk Pemohon (Privat di Akun Pemohon)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={BLUEPRINT_LIMITS.staffNoteMax}
                        value={draftStaffNote}
                        onChange={(e) => setDraftStaffNote(e.target.value)}
                        placeholder="Tuliskan berkas yang kurang, jadwal pemeriksaan nikah, atau arahan pengambilan dokumen."
                        className="w-full p-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm resize-none"
                      />
                    </div>

                    <div className="flex justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedApp(null)}
                        className="px-4 py-2 text-xs font-medium text-[#4F5A54]"
                      >
                        Tutup
                      </button>
                      <button
                        type="submit"
                        disabled={Boolean(busyMessage)}
                        className="px-6 py-2.5 bg-[#0F4C36] text-white text-xs font-medium hover:bg-[#0A3526] disabled:opacity-50"
                      >
                        Simpan Pembaruan
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* TAB 2: ANNOUNCEMENTS */}
            {activeTab === 'announcements' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <form
                  onSubmit={handleCreateAnnouncement}
                  className="lg:col-span-5 bg-white border border-[#E2DCD0] p-6 space-y-4 self-start"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif text-2xl font-semibold text-[#17211C]">
                      Terbitkan Pengumuman
                    </h3>
                  </div>
                  <input
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.announcementTitleMin}
                    maxLength={BLUEPRINT_LIMITS.announcementTitleMax}
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    placeholder="Judul pengumuman atau maklumat"
                    className="w-full h-11 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={annCat}
                      onChange={(e) => setAnnCat(e.target.value as AnnouncementCategory)}
                      className="h-10 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                    >
                      {(Object.keys(ANNOUNCEMENT_CATEGORY_LABELS) as AnnouncementCategory[]).map(
                        (k) => (
                          <option key={k} value={k}>
                            {ANNOUNCEMENT_CATEGORY_LABELS[k]}
                          </option>
                        ),
                      )}
                    </select>
                    <input
                      type="text"
                      required
                      minLength={BLUEPRINT_LIMITS.publishedLabelMin}
                      maxLength={BLUEPRINT_LIMITS.publishedLabelMax}
                      value={annLabel}
                      onChange={(e) => setAnnLabel(e.target.value)}
                      placeholder="Contoh: Desember 2026"
                      className="h-10 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                    />
                  </div>
                  <textarea
                    rows={4}
                    required
                    minLength={BLUEPRINT_LIMITS.announcementBodyMin}
                    maxLength={BLUEPRINT_LIMITS.announcementBodyMax}
                    value={annBody}
                    onChange={(e) => setAnnBody(e.target.value)}
                    placeholder="Isi pengumuman resmi untuk masyarakat Kecamatan Welahan..."
                    className="w-full p-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm resize-none"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyMessage)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526]"
                  >
                    <Plus className="h-4 w-4" />
                    Terbitkan Pengumuman
                  </button>
                  {announcements.length === 0 && (
                    <button
                      type="button"
                      onClick={() => void handlePublishTemplate()}
                      className="w-full py-2 border border-[#D4CCC0] text-xs font-medium text-[#17211C] hover:bg-[#FAF8F4]"
                    >
                      Muat Maklumat Standar Kepdirjen 888/2026
                    </button>
                  )}
                </form>

                <div className="lg:col-span-7 bg-white border border-[#E2DCD0] divide-y divide-[#E2DCD0]">
                  {announcements.length === 0 ? (
                    <div className="p-10 text-center text-sm text-[#4F5A54]">
                      Belum ada pengumuman yang diterbitkan.
                    </div>
                  ) : (
                    announcements.map((item) => (
                      <div key={item.id} className="p-5 space-y-2">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-xs text-[#6B726D]">
                              {ANNOUNCEMENT_CATEGORY_LABELS[item.category]} · {item.publishedLabel}{' '}
                              ·{' '}
                              <span
                                className={
                                  item.isActive ? 'text-[#0F4C36] font-medium' : 'text-[#9A3412]'
                                }
                              >
                                {item.isActive ? 'Aktif' : 'Disembunyikan'}
                              </span>
                            </p>
                            <h4 className="font-serif text-xl font-semibold text-[#17211C] mt-1">
                              {item.title}
                            </h4>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleAnnouncement(item)}
                              className="px-3 py-1 border border-[#D4CCC0] text-xs text-[#17211C] hover:bg-[#FAF8F4]"
                            >
                              {item.isActive ? 'Arsipkan' : 'Tampilkan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAnnouncement(item)}
                              aria-label="Hapus pengumuman"
                              className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                        <p className="text-sm text-[#4F5A54] leading-relaxed">{item.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: STAFF */}
            {activeTab === 'staff' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <form
                  onSubmit={handleAddStaff}
                  className="lg:col-span-5 bg-white border border-[#E2DCD0] p-6 space-y-4 self-start"
                >
                  <h3 className="font-serif text-2xl font-semibold text-[#17211C]">
                    Tambah Akses Petugas
                  </h3>
                  <p className="text-xs text-[#4F5A54] leading-relaxed">
                    Masukkan UID Firebase petugas yang ingin diberi kewenangan mengelola layanan.
                  </p>
                  <input
                    type="text"
                    required
                    value={newStaffUid}
                    onChange={(e) => setNewStaffUid(e.target.value)}
                    placeholder="UID Firebase petugas"
                    className="w-full h-11 px-3 bg-[#FAF8F4] border border-[#D4CCC0] font-mono text-xs"
                  />
                  <input
                    type="text"
                    required
                    minLength={BLUEPRINT_LIMITS.adminNameMin}
                    maxLength={BLUEPRINT_LIMITS.adminNameMax}
                    value={newStaffName}
                    onChange={(e) => setNewStaffName(e.target.value)}
                    placeholder="Nama lengkap petugas"
                    className="w-full h-11 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                  />
                  <select
                    value={newStaffRole}
                    onChange={(e) => setNewStaffRole(e.target.value as AdminRole)}
                    className="w-full h-11 px-3 bg-[#FAF8F4] border border-[#D4CCC0] text-sm"
                  >
                    {(Object.keys(ADMIN_ROLE_LABELS) as AdminRole[]).map((role) => (
                      <option key={role} value={role}>
                        {ADMIN_ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={Boolean(busyMessage)}
                    className="w-full py-2.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526]"
                  >
                    Simpan Petugas
                  </button>
                </form>

                <div className="lg:col-span-7 bg-white border border-[#E2DCD0] divide-y divide-[#E2DCD0]">
                  <div className="p-5 flex items-center justify-between gap-4 bg-[#FAF8F4]">
                    <div>
                      <p className="text-sm font-semibold text-[#17211C]">Admin Utama (Terverifikasi)</p>
                      <p className="text-xs text-[#6B726D]">hilal19muhammad@gmail.com</p>
                    </div>
                    <span className="text-xs text-[#0F4C36] font-medium">Akses Penuh</span>
                  </div>
                  {staffList.map((staff) => (
                    <div key={staff.uid} className="p-5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-[#17211C]">{staff.displayName}</p>
                        <p className="text-xs text-[#6B726D]">
                          {ADMIN_ROLE_LABELS[staff.role]} ·{' '}
                          <span className="font-mono">{staff.uid}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteStaff(staff.uid)}
                        className="p-2 text-[#991B1B] hover:bg-[#FEF2F2]"
                        aria-label={`Hapus ${staff.displayName}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
