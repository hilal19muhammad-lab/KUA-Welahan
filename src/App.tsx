import { useEffect, useState } from 'react';
import { ArrowRight, Search, Menu, X, ExternalLink, LogOut, LogIn } from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from 'firebase/firestore';
import {
  KUA_ASSETS,
  KUA_PROFILE,
  KUA_SERVICES,
  SERVICE_CATEGORIES,
} from './data/kuaData';
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  OperationType,
  type AnnouncementRecord,
  type ServiceCategory,
  type ServiceDefinition,
} from './types';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  isQuotaExceededError,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ServiceDetailDrawer } from './components/ServiceDetailDrawer';
import { ApplicationModal } from './components/ApplicationModal';
import { TrackingAndHistory } from './components/TrackingAndHistory';
import { GalleryAndSkm } from './components/GalleryAndSkm';
import { AdminDashboard } from './components/AdminDashboard';

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState(false);

  const [viewMode, setViewMode] = useState<'portal' | 'admin'>('portal');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Service catalog filters
  const [selectedCategory, setSelectedCategory] = useState<'all' | ServiceCategory>('all');
  const [serviceSearch, setServiceSearch] = useState('');

  // Drawers & Modals
  const [activeService, setActiveService] = useState<ServiceDefinition | null>(null);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [applyInitialService, setApplyInitialService] = useState<ServiceDefinition | null>(null);
  const [applyInitialChecked, setApplyInitialChecked] = useState(0);

  // Tracking sync after submission
  const [recentTicket, setRecentTicket] = useState<string | undefined>(undefined);
  const [refreshAppsSignal, setRefreshAppsSignal] = useState(0);

  // Public Announcements
  const [announcements, setAnnouncements] = useState<AnnouncementRecord[]>([]);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    let active = true;
    const checkAdminRole = async () => {
      if (!authReady || !user) {
        setIsAdmin(false);
        setIsCheckingAdmin(false);
        return;
      }
      if (user.emailVerified && user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
        setIsAdmin(true);
        setIsCheckingAdmin(false);
        return;
      }
      if (!user.emailVerified) {
        setIsAdmin(false);
        setIsCheckingAdmin(false);
        return;
      }
      setIsCheckingAdmin(true);
      try {
        const snap = await getDoc(doc(db, 'admins', user.uid));
        if (active) setIsAdmin(snap.exists());
      } catch {
        if (active) setIsAdmin(false);
      } finally {
        if (active) setIsCheckingAdmin(false);
      }
    };
    void checkAdminRole();
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const loadPublicAnnouncements = async () => {
    try {
      const q = query(
        collection(db, 'announcements'),
        where('isActive', '==', true),
        limit(6),
      );
      const snap = await getDocs(q);
      const rows: AnnouncementRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AnnouncementRecord, 'id'>),
      }));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setAnnouncements(rows);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        console.warn(
          'Akses baca koleksi announcements ditolak. Pastikan firestore.rules sudah dipublikasikan di Firebase Console proyek pelayanan-terpadu-kua-welahan.',
        );
        setAnnouncements([]);
      } else if (!isQuotaExceededError(err)) {
        handleFirestoreError(err, OperationType.LIST, 'announcements');
      }
    }
  };

  useEffect(() => {
    void loadPublicAnnouncements();
  }, []);

  const handleOpenApply = (service?: ServiceDefinition | null, checkedCount = 0) => {
    setActiveService(null);
    setApplyInitialService(service ?? KUA_SERVICES[0]);
    setApplyInitialChecked(checkedCount);
    setApplyModalOpen(true);
    setMobileMenuOpen(false);
  };

  const handleNavigateSection = (sectionId: string) => {
    setViewMode('portal');
    setMobileMenuOpen(false);
    setTimeout(() => {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 40);
  };

  const handleRequireSignIn = async () => {
    await signInWithGoogle();
  };

  const handleSubmitted = (ticketCode: string) => {
    setRecentTicket(ticketCode);
    setRefreshAppsSignal((n) => n + 1);
  };

  const filteredServices = KUA_SERVICES.filter((svc) => {
    if (selectedCategory !== 'all' && svc.category !== selectedCategory) return false;
    if (serviceSearch.trim()) {
      const q = serviceSearch.toLowerCase();
      return (
        svc.title.toLowerCase().includes(q) ||
        svc.summary.toLowerCase().includes(q) ||
        svc.code.toLowerCase().includes(q) ||
        svc.outputDocument.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#17211C]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-[72px] bg-[#FAF8F4]/95 backdrop-blur-md border-b border-[#E2DCD0]">
        <div className="max-w-[1200px] h-full mx-auto px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setViewMode('portal');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-[#0F4C36] whitespace-nowrap shrink-0"
          >
            Pelayanan Terpadu KUA WELAHAN
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4F5A54]"
          >
            <button
              type="button"
              onClick={() => handleNavigateSection('layanan')}
              className="hover:text-[#0F4C36] transition-colors whitespace-nowrap shrink-0"
            >
              Layanan
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('alur')}
              className="hover:text-[#0F4C36] transition-colors whitespace-nowrap shrink-0"
            >
              Alur
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('lacak')}
              className="hover:text-[#0F4C36] transition-colors whitespace-nowrap shrink-0"
            >
              Lacak
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('galeri')}
              className="hover:text-[#0F4C36] transition-colors whitespace-nowrap shrink-0"
            >
              Galeri
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('admin');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'admin'
                  ? 'text-[#0F4C36] underline underline-offset-8'
                  : 'hover:text-[#0F4C36]'
              }`}
            >
              Petugas
            </button>
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenApply()}
              className="hidden sm:inline-flex items-center px-5 py-2.5 bg-[#0F4C36] text-white text-xs font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap shrink-0"
            >
              Ajukan Layanan
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Menu navigasi"
              className="md:hidden h-11 w-11 flex items-center justify-center text-[#17211C] hover:bg-[#EDE9E0]"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-[#FAF8F4] border-b border-[#E2DCD0] px-6 py-4 space-y-2">
            <button
              type="button"
              onClick={() => handleNavigateSection('layanan')}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#17211C]"
            >
              Layanan
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('alur')}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#17211C]"
            >
              Alur
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('lacak')}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#17211C]"
            >
              Lacak
            </button>
            <button
              type="button"
              onClick={() => handleNavigateSection('galeri')}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#17211C]"
            >
              Galeri
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('admin');
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left py-2.5 text-sm font-medium text-[#17211C]"
            >
              Petugas
            </button>
            <button
              type="button"
              onClick={() => handleOpenApply()}
              className="w-full mt-2 py-3 bg-[#0F4C36] text-white text-sm font-medium"
            >
              Ajukan Layanan
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">
        {viewMode === 'admin' ? (
          <AdminDashboard
            user={user}
            isAdmin={isAdmin}
            isCheckingAdmin={isCheckingAdmin}
            onRequireSignIn={handleRequireSignIn}
            onSignOut={signOutUser}
            onBackHome={() => setViewMode('portal')}
            onAnnouncementsChanged={() => void loadPublicAnnouncements()}
          />
        ) : (
          <>
            {/* Editorial Institutional Hero */}
            <section className="bg-[#FAF8F4] pt-10 pb-12 sm:pt-14 sm:pb-16">
              <div className="max-w-[1200px] mx-auto px-6">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
                  {/* Left: Institutional Lockup & Primary Narrative */}
                  <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                    <div className="flex items-center gap-4">
                      <img
                        src={KUA_ASSETS.logo}
                        alt="Logo Kementerian Agama Republik Indonesia"
                        referrerPolicy="no-referrer"
                        className="h-14 w-14 sm:h-16 sm:w-16 object-contain shrink-0"
                      />
                      <div className="text-xs leading-snug text-[#4F5A54]">
                        <p className="font-semibold text-[#17211C]">{KUA_PROFILE.ministry}</p>
                        <p>{KUA_PROFILE.district}</p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h1 className="font-serif text-[clamp(2.5rem,4.4vw,4rem)] font-semibold leading-[1.06] tracking-tight text-[#17211C]">
                        Pelayanan Terpadu KUA WELAHAN
                      </h1>
                      <p className="font-serif italic text-lg sm:text-xl font-medium text-[#0F4C36] leading-snug max-w-[46ch]">
                        Semanak Melayani, Semanak Mengabdi, Bersih, Profesional, Ikhlas, Cepat dan Transparan
                      </p>
                      <p className="text-base text-[#4F5A54] leading-relaxed max-w-[54ch]">
                        Kemudahan akses administrasi pernikahan, bimbingan perkawinan, wakaf,
                        kemasjidan, konsultasi syariah, dan layanan keagamaan sesuai standar{' '}
                        <span className="font-medium text-[#17211C]">
                          {KUA_PROFILE.regulation}
                        </span>
                        .
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-2">
                      <button
                        type="button"
                        onClick={() => handleOpenApply()}
                        className="inline-flex items-center gap-2 px-7 py-3.5 bg-[#0F4C36] text-white text-sm font-medium hover:bg-[#0A3526] transition-colors whitespace-nowrap"
                      >
                        Ajukan Permohonan
                        <ArrowRight className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNavigateSection('layanan')}
                        className="inline-flex items-center gap-2 px-6 py-3.5 border border-[#C8C0B2] text-[#17211C] text-sm font-medium hover:border-[#0F4C36] hover:text-[#0F4C36] transition-colors whitespace-nowrap"
                      >
                        Lihat Standar Layanan
                      </button>
                    </div>
                  </div>

                  {/* Right: Newly Renovated KUA Welahan Building */}
                  <div className="lg:col-span-6 relative min-h-[320px] sm:min-h-[420px] bg-[#EDE9E0] border border-[#E2DCD0] overflow-hidden">
                    <img
                      src={KUA_ASSETS.heroBuilding}
                      alt="Gedung Kantor Urusan Agama Kecamatan Welahan"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0D1A14]/85 via-[#0D1A14]/45 to-transparent p-6 sm:p-8 text-white">
                      <p className="text-xs text-[#E8D5A3] font-medium mb-1">
                        Kantor Urusan Agama Kecamatan Welahan
                      </p>
                      <p className="font-serif text-xl sm:text-2xl font-medium leading-snug">
                        Jl. Raya Welahan No. 16, Kalipucang Wetan
                      </p>
                    </div>
                  </div>
                </div>

                {/* Operational Utility Ribbon (4-col full width row below split) */}
                <dl className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#E2DCD0] bg-white divide-y sm:divide-y-0 sm:divide-x divide-[#E2DCD0]">
                  <div className="p-5 sm:p-6">
                    <dt className="text-xs text-[#6B726D] mb-1">Jam Pelayanan</dt>
                    <dd className="text-sm font-medium text-[#17211C] leading-snug">
                      {KUA_PROFILE.hoursWeekday}
                    </dd>
                    <dd className="text-xs text-[#4F5A54] mt-0.5">{KUA_PROFILE.hoursFriday}</dd>
                  </div>
                  <div className="p-5 sm:p-6">
                    <dt className="text-xs text-[#6B726D] mb-1">Ketentuan Biaya Nikah</dt>
                    <dd className="text-sm font-medium text-[#0F4C36] leading-snug">
                      Rp 0 di Kantor KUA
                    </dd>
                    <dd className="text-xs text-[#4F5A54] mt-0.5">
                      PNBP Rp 600.000 di luar kantor
                    </dd>
                  </div>
                  <div className="p-5 sm:p-6">
                    <dt className="text-xs text-[#6B726D] mb-1">Wilayah Layanan</dt>
                    <dd className="text-sm font-medium text-[#17211C] leading-snug">
                      15 Desa Kecamatan Welahan
                    </dd>
                    <dd className="text-xs text-[#4F5A54] mt-0.5">Kab. Jepara, Jawa Tengah</dd>
                  </div>
                  <div className="p-5 sm:p-6">
                    <dt className="text-xs text-[#6B726D] mb-1">Acuan Standar</dt>
                    <dd className="text-sm font-medium text-[#17211C] leading-snug">
                      Kepdirjen Bimas Islam
                    </dd>
                    <dd className="text-xs text-[#4F5A54] mt-0.5">Nomor 888 Tahun 2026</dd>
                  </div>
                </dl>
              </div>
            </section>

            {/* Official Announcements Strip (only shown when active announcements exist) */}
            {announcements.length > 0 && (
              <section className="bg-[#0F4C36] text-white py-10">
                <div className="max-w-[1200px] mx-auto px-6">
                  <div className="flex flex-col md:flex-row md:items-start gap-8">
                    <div className="md:w-56 shrink-0">
                      <p className="text-xs text-[#E8D5A3] font-medium">Maklumat & Informasi</p>
                      <h2 className="font-serif text-2xl font-semibold mt-1">
                        Pengumuman Resmi KUA
                      </h2>
                    </div>
                    <div className="flex-1 divide-y divide-white/15">
                      {announcements.slice(0, 3).map((item) => (
                        <article key={item.id} className="py-4 first:pt-0 last:pb-0">
                          <div className="flex items-center gap-2 text-xs text-white/75 mb-1">
                            <span>{ANNOUNCEMENT_CATEGORY_LABELS[item.category]}</span>
                            <span aria-hidden="true">·</span>
                            <span>{item.publishedLabel}</span>
                          </div>
                          <h3 className="font-serif text-xl font-semibold text-white">
                            {item.title}
                          </h3>
                          <p className="text-sm text-white/85 leading-relaxed mt-1 max-w-3xl">
                            {item.body}
                          </p>
                        </article>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Editorial Highlight Pair (Akad Nikah & Bimwin Real Photos) */}
            <section className="py-20 bg-white border-t border-[#E2DCD0]">
              <div className="max-w-[1200px] mx-auto px-6 space-y-16">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                  <div className="lg:col-span-6 overflow-hidden border border-[#E2DCD0] bg-[#EDE9E0] aspect-[4/3]">
                    <img
                      src={KUA_ASSETS.bukuNikah}
                      alt="Penyerahan Buku Nikah Resmi di KUA Welahan"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  <div className="lg:col-span-6 space-y-5">
                    <p className="text-xs font-medium text-[#A17C2F]">01. Layanan Utama</p>
                    <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#17211C] leading-tight">
                      Pencatatan Nikah Resmi & Administrasi Buku Nikah
                    </h2>
                    <p className="text-sm sm:text-base text-[#4F5A54] leading-relaxed max-w-[55ch]">
                      Mulai dari pendaftaran kehendak nikah, rekomendasi numpang nikah, legalisasi,
                      perbaikan data, hingga penerbitan duplikat buku nikah—seluruh prosedur kini
                      terstandarisasi dan dapat disiapkan dari rumah.
                    </p>
                    <div className="flex flex-wrap items-center gap-5 pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveService(KUA_SERVICES[0])}
                        className="inline-flex items-center gap-2 text-sm font-medium text-[#0F4C36] hover:underline"
                      >
                        Lihat syarat Pendaftaran Nikah
                        <ArrowRight className="h-4 w-4" />
                      </button>
                      <a
                        href={KUA_PROFILE.simkahUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-sm text-[#4F5A54] hover:text-[#0F4C36]"
                      >
                        Portal SIMKAH Gen 4
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center pt-8 border-t border-[#E2DCD0]">
                  <div className="lg:col-span-6 order-2 lg:order-1 space-y-5">
                    <p className="text-xs font-medium text-[#A17C2F]">02. Ketahanan Keluarga</p>
                    <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#17211C] leading-tight">
                      Bimbingan Perkawinan Menuju Keluarga Sakinah
                    </h2>
                    <p className="text-sm sm:text-base text-[#4F5A54] leading-relaxed max-w-[55ch]">
                      KUA Kecamatan Welahan menyelenggarakan pembinaan pra-nikah bagi calon
                      pengantin, konsultasi keluarga sakinah, serta layanan mediasi rumah tangga
                      tanpa dipungut biaya.
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveService(
                          KUA_SERVICES.find((s) => s.code === 'SP-09') ?? KUA_SERVICES[0],
                        )
                      }
                      className="inline-flex items-center gap-2 text-sm font-medium text-[#0F4C36] hover:underline pt-2"
                    >
                      Lihat rincian Bimwin
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="lg:col-span-6 order-1 lg:order-2 overflow-hidden border border-[#E2DCD0] bg-[#F3EFE6] p-2 sm:p-3 flex items-center justify-center">
                    <img
                      src={KUA_ASSETS.binwin}
                      alt="Bimbingan Perkawinan Pra Nikah bagi Calon Pengantin KUA Welahan"
                      referrerPolicy="no-referrer"
                      className="w-full max-h-[540px] object-contain"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Full Interactive Service Directory (Kepdirjen 888 Tahun 2026) */}
            <section id="layanan" className="py-20 sm:py-24 border-t border-[#E2DCD0] bg-[#FAF8F4]">
              <div className="max-w-[1200px] mx-auto px-6 space-y-10">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                  <div>
                    <p className="text-xs font-medium text-[#A17C2F] mb-2">
                      Direktori Standar Pelayanan
                    </p>
                    <h2 className="font-serif text-3xl sm:text-5xl font-semibold text-[#17211C] leading-tight">
                      Katalog Layanan KUA Welahan
                    </h2>
                    <p className="text-sm sm:text-base text-[#4F5A54] mt-3 max-w-2xl">
                      7 klaster layanan utama berdasarkan {KUA_PROFILE.regulation}. Pilih layanan
                      untuk memeriksa daftar syarat interaktif, estimasi waktu, dan mengajukan
                      permohonan.
                    </p>
                  </div>

                  <div className="relative w-full lg:w-80 shrink-0">
                    <Search className="h-4 w-4 text-[#6B726D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder="Cari layanan (misal: wakaf, kiblat)..."
                      aria-label="Cari jenis layanan"
                      className="w-full h-11 pl-10 pr-4 bg-white border border-[#D4CCC0] text-sm text-[#17211C] placeholder:text-[#8E897E] focus:border-[#0F4C36]"
                    />
                  </div>
                </div>

                {/* Interactive Category Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDE9E0]">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategory === 'all'
                        ? 'bg-white text-[#0F4C36] shadow-xs'
                        : 'text-[#4F5A54] hover:text-[#17211C]'
                    }`}
                  >
                    Semua ({KUA_SERVICES.length})
                  </button>
                  {SERVICE_CATEGORIES.map((cat) => {
                    const count = KUA_SERVICES.filter((s) => s.category === cat.id).length;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          selectedCategory === cat.id
                            ? 'bg-white text-[#0F4C36] shadow-xs'
                            : 'text-[#4F5A54] hover:text-[#17211C]'
                        }`}
                      >
                        {cat.shortLabel} ({count})
                      </button>
                    );
                  })}
                </div>

                {/* Clean Editorial List Grid (single-level hairline rows, zero pill clutter) */}
                {filteredServices.length === 0 ? (
                  <div className="border border-[#E2DCD0] bg-white p-12 text-center space-y-3">
                    <p className="font-serif text-2xl text-[#17211C]">
                      Layanan Tidak Ditemukan
                    </p>
                    <p className="text-sm text-[#4F5A54]">
                      Coba kata kunci lain atau pilih kategori Semua.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setServiceSearch('');
                        setSelectedCategory('all');
                      }}
                      className="px-5 py-2 border border-[#0F4C36] text-[#0F4C36] text-xs font-medium"
                    >
                      Tampilkan Semua Layanan
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 border-t border-[#E2DCD0]">
                    {filteredServices.map((svc, idx) => {
                      const cat = SERVICE_CATEGORIES.find((c) => c.id === svc.category);
                      return (
                        <button
                          key={svc.code}
                          type="button"
                          onClick={() => setActiveService(svc)}
                          className={`group text-left py-7 border-b border-[#E2DCD0] flex flex-col justify-between gap-4 hover:bg-white transition-colors px-2 sm:px-5 ${
                            idx % 2 === 0 ? 'md:border-r md:border-[#E2DCD0]' : ''
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center gap-2 text-xs text-[#6B726D]">
                              <span className="font-mono text-[#A17C2F] font-medium">
                                {svc.code}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{cat?.label}</span>
                            </div>
                            <h3 className="font-serif text-2xl font-semibold text-[#17211C] group-hover:text-[#0F4C36] transition-colors leading-snug">
                              {svc.title}
                            </h3>
                            <p className="text-sm text-[#4F5A54] leading-relaxed">{svc.summary}</p>
                          </div>

                          <div className="flex items-center justify-between gap-4 text-xs pt-2">
                            <span className="text-[#4F5A54]">
                              {svc.fee.startsWith('Gratis (Rp 0)') ? 'Gratis (Rp 0)' : 'Rp 0 / PNBP'} ·{' '}
                              {svc.sla}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[#0F4C36] font-medium whitespace-nowrap shrink-0">
                              Persyaratan
                              <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Alur Pelayanan (4 Clean Editorial Steps) */}
            <section id="alur" className="py-20 bg-[#17211C] text-[#FAF8F4]">
              <div className="max-w-[1200px] mx-auto px-6 space-y-12">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
                  <div>
                    <p className="text-xs font-medium text-[#E8D5A3] mb-2">
                      Mekanisme Pelayanan
                    </p>
                    <h2 className="font-serif text-3xl sm:text-4xl font-semibold leading-tight">
                      Empat Langkah Mudah Mengakses Layanan
                    </h2>
                  </div>
                  <p className="text-sm text-[#CBD2CE] max-w-md leading-relaxed">
                    Dirancang agar masyarakat Kecamatan Welahan menghemat waktu kunjungan dengan
                    persiapan berkas yang pasti sejak awal.
                  </p>
                </div>

                <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-t border-white/15 divide-y sm:divide-y-0 sm:divide-x divide-white/15">
                  {[
                    {
                      step: '01',
                      title: 'Pilih Layanan & Cek Syarat',
                      desc: 'Telusuri katalog layanan Kepdirjen 888 Tahun 2026 dan tandai kelengkapan berkas Anda.',
                    },
                    {
                      step: '02',
                      title: 'Ajukan Permohonan Digital',
                      desc: 'Isi formulir singkat dan simpan Bukti Pendaftaran Digital beserta kode registrasi.',
                    },
                    {
                      step: '03',
                      title: 'Verifikasi di KUA Welahan',
                      desc: 'Hadir sesuai rencana jadwal membawa berkas asli untuk diperiksa petugas atau penghulu.',
                    },
                    {
                      step: '04',
                      title: 'Pantau & Terima Layanan',
                      desc: 'Lacak status layanan secara daring hingga akta, rekomendasi, atau dokumen terbit.',
                    },
                  ].map((item) => (
                    <li key={item.step} className="py-7 sm:px-6 first:sm:pl-0 last:sm:pr-0 space-y-3">
                      <span className="font-mono text-xs text-[#E8D5A3] tabular-nums">
                        {item.step}.
                      </span>
                      <h3 className="font-serif text-2xl font-medium text-white leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[#CBD2CE] leading-relaxed">{item.desc}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </section>

            {/* Tracking & Citizen History */}
            <TrackingAndHistory
              user={user}
              authReady={authReady}
              initialTicketCode={recentTicket}
              refreshSignal={refreshAppsSignal}
              onRequireSignIn={handleRequireSignIn}
              onOpenApply={() => handleOpenApply()}
            />

            {/* Real Photo Gallery & SKM Feedback */}
            <GalleryAndSkm user={user} onRequireSignIn={handleRequireSignIn} />
          </>
        )}
      </main>

      {/* Dignified Institutional Footer */}
      <footer className="bg-[#121A16] text-[#D7DDD9] border-t border-white/10 py-14">
        <div className="max-w-[1200px] mx-auto px-6 space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-4">
                <img
                  src={KUA_ASSETS.logo}
                  alt="Logo Kementerian Agama Republik Indonesia"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 object-contain shrink-0"
                />
                <div>
                  <p className="font-serif text-xl font-semibold text-white">
                    {KUA_PROFILE.shortName}
                  </p>
                  <p className="text-xs text-[#A9B3AD]">{KUA_PROFILE.ministry}</p>
                </div>
              </div>
              <p className="text-sm text-[#A9B3AD] leading-relaxed max-w-sm">
                {KUA_PROFILE.address}
              </p>
              <p className="text-xs italic text-[#E8D5A3] font-serif text-base">
                “{KUA_PROFILE.tagline}”
              </p>
            </div>

            <div className="md:col-span-4 space-y-3 text-sm">
              <p className="text-xs font-medium text-white">Tautan Layanan Nasional</p>
              <ul className="space-y-2 text-[#A9B3AD]">
                <li>
                  <a
                    href={KUA_PROFILE.simkahUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white inline-flex items-center gap-1.5"
                  >
                    SIMKAH Gen 4
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href={KUA_PROFILE.siwakUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white inline-flex items-center gap-1.5"
                  >
                    SIWAK (Sistem Informasi Wakaf)
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
                <li>
                  <a
                    href={KUA_PROFILE.simasUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white inline-flex items-center gap-1.5"
                  >
                    SIMAS (Sistem Informasi Masjid)
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </li>
              </ul>
            </div>

            <div className="md:col-span-3 space-y-3 text-sm">
              <p className="text-xs font-medium text-white">Akses Akun</p>
              {user ? (
                <div className="space-y-2">
                  <p className="text-xs text-[#A9B3AD] truncate">{user.email}</p>
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    className="inline-flex items-center gap-1.5 text-xs text-white hover:text-[#E8D5A3]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Keluar Akun
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRequireSignIn()}
                  className="inline-flex items-center gap-2 text-xs text-white hover:text-[#E8D5A3]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Masuk dengan Google
                </button>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('admin');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-xs text-[#A9B3AD] hover:text-white"
                >
                  Buka Panel Petugas KUA
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#8D9992]">
            <p>© {new Date().getFullYear()} {KUA_PROFILE.name}. Seluruh hak dilindungi.</p>
            <p>Acuan Regulasi: {KUA_PROFILE.regulation}</p>
          </div>
        </div>
      </footer>

      {/* Service Detail Drawer */}
      <ServiceDetailDrawer
        service={activeService}
        onClose={() => setActiveService(null)}
        onApply={(svc, count) => handleOpenApply(svc, count)}
      />

      {/* Application Modal */}
      <ApplicationModal
        isOpen={applyModalOpen}
        user={user}
        initialService={applyInitialService}
        initialCheckedCount={applyInitialChecked}
        onClose={() => setApplyModalOpen(false)}
        onRequireSignIn={handleRequireSignIn}
        onSubmitted={handleSubmitted}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
