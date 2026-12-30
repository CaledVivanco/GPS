export type UserRole = 'admin' | 'guide' | 'staff';
export type AppRole = UserRole | 'tourist';

export interface AppUser {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  phone: string;
  createdAt: number;
  updatedAt: number;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface MeetingPoint extends GeoPoint {
  label: string;
  instructions: string;
}

export type TourStatus = 'draft' | 'scheduled' | 'active' | 'completed' | 'cancelled';

export interface Tour {
  id: string;
  name: string;
  description: string;
  locationLabel: string;
  guideId: string;
  guideName: string;
  guidePhone: string;
  whatsappNumber: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  staffIds: Record<string, boolean>;
  status: TourStatus;
  startAt: number;
  endAt: number;
  endedAt?: number;
  allowJoin: boolean;
  joinExpiresAt: number;
  participantCount: number;
  meetingPoint: MeetingPoint;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
}

export interface TourSecret {
  code: string;
  expiresAt: number;
  rotatedAt: number;
}

export interface TourUpsertInput {
  id?: string;
  name: string;
  description: string;
  locationLabel: string;
  guideId: string;
  whatsappNumber: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  startAt: number;
  endAt: number;
  meetingPoint: MeetingPoint;
}

export interface CreatedTourResult {
  tourId: string;
}

export interface JoinCodeResult {
  code: string;
  expiresAt: number;
}

export interface RedeemAccessResult {
  sessionUid: string;
  tourId: string;
  expiresAt: number;
}

export interface TemporarySession {
  uid: string;
  tourId: string;
  displayName: string;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
  revokedAt?: number;
  lastSeenAt?: number;
  accessCode?: string;
}

export interface TourAssignment {
  tourId: string;
  role: UserRole;
  active: boolean;
  assignedAt: number;
}

export interface TourParticipant {
  uid: string;
  tourId: string;
  displayName: string;
  joinedAt: number;
  expiresAt: number;
}

export type PresenceStatus = 'live' | 'paused' | 'offline';

export interface GuideLocation extends GeoPoint {
  guideId: string;
  accuracy: number;
  heading: number | null;
  speed: number | null;
  capturedAt: number;
  updatedAt: number;
  lastSeenAt: number;
  status: PresenceStatus;
  connection: 'online' | 'offline';
}

export type SosStatus = 'pending' | 'received' | 'attending' | 'resolved' | 'cancelled';

export interface SosHistoryEntry {
  id: string;
  status: SosStatus | 'created' | 'escalated';
  actorUid: string;
  actorName: string;
  note: string;
  at: number;
}

export interface SosAlert {
  id: string;
  tourId: string;
  sessionUid: string;
  touristName: string;
  hasLocation: boolean;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  message: string;
  createdAt: number;
  receivedAt: number;
  status: SosStatus;
  assignedTo: string | null;
  assignedName: string | null;
  updatedAt: number;
  resolutionNote?: string;
  history: Record<string, SosHistoryEntry>;
  receivedProcessed?: boolean;
  lastEscalatedAt?: number;
}

export interface SosNewPayload {
  id: string;
  tourId: string;
  sessionUid: string;
  touristName: string;
  hasLocation: boolean;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  message: string;
  createdAt: number;
  receivedAt: number | { '.sv': string };
  status: 'pending';
  assignedTo: null;
  assignedName: null;
  updatedAt: number | { '.sv': string };
  history: Record<string, SosHistoryEntry | { at: number | { '.sv': string } }>;
}

export interface AlertIndexEntry {
  alertId: string;
  tourId: string;
  tourName: string;
  status: SosStatus;
  createdAt: number;
  receivedAt: number;
  assignedTo: string | null;
  assignedName: string | null;
  touristName: string;
  hasLocation?: boolean;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
}

export type AlertAction = 'acknowledge' | 'assign' | 'attend' | 'resolve' | 'cancel';

export interface AlertActionRequest {
  tourId: string;
  alertId: string;
  action: AlertAction;
  note?: string;
  assigneeUid?: string;
}

export interface ChatMessage {
  id?: string;
  senderUid: string;
  senderRole: AppRole;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface DeviceRegistration {
  token: string;
  platform: 'web';
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
  createdAt: number;
}

export interface CachedTourSnapshot {
  tourId: string;
  savedAt: number;
  tour: Tour;
  guideLocation?: GuideLocation | null;
}

export interface PendingSosRecord {
  id: string;
  tourId: string;
  createdAt: number;
  payload: SosNewPayload;
  attempts: number;
  lastError?: string;
}

export interface UserCreateInput {
  email: string;
  password: string;
  displayName: string;
  phone: string;
  role: UserRole;
}

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info' | 'warning';
  title: string;
  detail?: string;
}

export interface MarkerData {
  id: string;
  lat: number;
  lng: number;
  label: string;
  kind: 'guide' | 'meeting' | 'sos' | 'tour';
  stale?: boolean;
  caption?: string;
  directionsUrl?: string;
}
