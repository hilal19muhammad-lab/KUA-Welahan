import type { Timestamp } from 'firebase/firestore';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export type ServiceCategory =
  | 'nikah'
  | 'binwin'
  | 'kemasjidan'
  | 'syariah'
  | 'wakaf'
  | 'penerangan'
  | 'informasi';

export type ApplicationStatus =
  | 'submitted'
  | 'verifying'
  | 'revision'
  | 'processing'
  | 'completed'
  | 'cancelled';

export type MarriageLocation = 'none' | 'kantor' | 'luar_kantor';

export type AdminRole = 'kepala_kua' | 'penghulu' | 'penyuluh' | 'operator';

export type AnnouncementCategory = 'jadwal' | 'regulasi' | 'pengumuman' | 'layanan';

export interface ServiceDefinition {
  code: string;
  category: ServiceCategory;
  title: string;
  summary: string;
  fee: string;
  sla: string;
  outputDocument: string;
  isMarriageRelated?: boolean;
  requirements: string[];
  procedures: string[];
}

export interface ServiceApplication {
  id: string;
  ticketCode: string;
  ownerId: string;
  serviceCode: string;
  serviceTitle: string;
  category: ServiceCategory;
  applicantName: string;
  phone: string;
  village: string;
  preferredDate: string;
  marriageLocation: MarriageLocation;
  checkedCount: number;
  totalRequirements: number;
  notes: string;
  status: ApplicationStatus;
  staffNote: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface TrackingCodeRecord {
  ticketCode: string;
  applicationId: string;
  ownerId: string;
  serviceCode: string;
  serviceTitle: string;
  category: ServiceCategory;
  status: ApplicationStatus;
  publicNote: string;
  updatedAt?: Timestamp | null;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  body: string;
  category: AnnouncementCategory;
  publishedLabel: string;
  isActive: boolean;
  authorId: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ServiceFeedbackRecord {
  id: string;
  ownerId: string;
  displayName: string;
  serviceCategory: ServiceCategory;
  rating: number;
  comment: string;
  createdAt?: Timestamp | null;
}

export interface AdminUserRecord {
  uid: string;
  displayName: string;
  role: AdminRole;
  addedBy: string;
  createdAt?: Timestamp | null;
}

// Validation constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  idRegex: /^[a-zA-Z0-9_-]+$/,
  ticketCodeRegex: /^KUA-WLH-[0-9]{4}-[A-Z0-9]{4,8}$/,
  serviceCodeRegex: /^SP-[0-9]{2}$/,
  phoneRegex: /^[0-9+\-\s]{8,20}$/,
  dateRegex: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  applicantNameMin: 2,
  applicantNameMax: 100,
  phoneMin: 8,
  phoneMax: 20,
  villageMin: 2,
  villageMax: 60,
  notesMax: 600,
  staffNoteMax: 600,
  publicNoteMax: 240,
  announcementTitleMin: 4,
  announcementTitleMax: 140,
  announcementBodyMin: 10,
  announcementBodyMax: 1000,
  publishedLabelMin: 4,
  publishedLabelMax: 40,
  feedbackNameMin: 2,
  feedbackNameMax: 60,
  feedbackCommentMin: 4,
  feedbackCommentMax: 400,
  adminNameMin: 2,
  adminNameMax: 80,
} as const;

export const INITIAL_PUBLIC_TRACKING_NOTE =
  'Permohonan diterima dan menunggu verifikasi petugas KUA Welahan.';

export const STATUS_META: Record<
  ApplicationStatus,
  { label: string; description: string; colorClass: string }
> = {
  submitted: {
    label: 'Diajukan',
    description: 'Berkas permohonan telah tercatat dan menunggu peninjauan petugas.',
    colorClass: 'text-[#6B4F13]',
  },
  verifying: {
    label: 'Verifikasi Berkas',
    description: 'Petugas KUA Welahan sedang memeriksa kelengkapan dokumen fisik maupun digital.',
    colorClass: 'text-[#1E4068]',
  },
  revision: {
    label: 'Perlu Perbaikan',
    description: 'Ada dokumen atau keterangan yang perlu dilengkapi pemohon.',
    colorClass: 'text-[#9A3412]',
  },
  processing: {
    label: 'Sedang Diproses',
    description: 'Permohonan telah terverifikasi dan dalam tahap penerbitan layanan/akta.',
    colorClass: 'text-[#0F4C36]',
  },
  completed: {
    label: 'Selesai',
    description: 'Layanan telah rampung. Dokumen atau hasil layanan dapat diambil/diterima.',
    colorClass: 'text-[#0A3D29]',
  },
  cancelled: {
    label: 'Dibatalkan',
    description: 'Permohonan dibatalkan atas permintaan pemohon atau petugas.',
    colorClass: 'text-[#6B7280]',
  },
};

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  kepala_kua: 'Kepala KUA',
  penghulu: 'Penghulu',
  penyuluh: 'Penyuluh Agama',
  operator: 'Operator Layanan',
};

export const ANNOUNCEMENT_CATEGORY_LABELS: Record<AnnouncementCategory, string> = {
  jadwal: 'Jadwal Kegiatan',
  regulasi: 'Regulasi & SOP',
  pengumuman: 'Pengumuman',
  layanan: 'Info Layanan',
};
