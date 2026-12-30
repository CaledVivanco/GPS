import { GeoPoint, GuideLocation, SosStatus, Tour, TourStatus, UserRole } from '../../core/models/domain.models';

export const ROLE_HOME: Record<UserRole | 'tourist', string> = {
  admin: '/admin',
  guide: '/guia',
  staff: '/staff',
  tourist: '/tour'
};

export const ROLE_LABEL: Record<UserRole | 'tourist', string> = {
  admin: 'Administrador',
  guide: 'Guía',
  staff: 'Staff de seguridad',
  tourist: 'Turista'
};

export const TOUR_STATUS_LABEL: Record<TourStatus, string> = {
  draft: 'Borrador',
  scheduled: 'Programado',
  active: 'En vivo',
  completed: 'Finalizado',
  cancelled: 'Cancelado'
};

export const SOS_STATUS_LABEL: Record<SosStatus, string> = {
  pending: 'Pendiente',
  received: 'Recibida',
  attending: 'Atendiendo',
  resolved: 'Resuelta',
  cancelled: 'Cancelada'
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isFiniteCoordinate(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const earthRadius = 6371000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

export function isLocationFresh(location: GuideLocation | null | undefined, now = Date.now(), staleAfterMs = 30000): boolean {
  return !!location && location.connection === 'online' && location.status === 'live' && now - location.updatedAt <= staleAfterMs;
}

export function locationStateLabel(location: GuideLocation | null | undefined, now = Date.now(), staleAfterMs = 30000):
  'fresh' | 'paused' | 'offline' | 'stale' | 'waiting' {
  if (!location) return 'waiting';
  if (location.connection === 'offline') return 'offline';
  if (location.status === 'paused') return 'paused';
  if (now - location.updatedAt > staleAfterMs) return 'stale';
  return 'fresh';
}

export function timeAgo(timestamp: number | null | undefined, now = Date.now()): string {
  if (!timestamp) return 'sin registro';
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 10) return 'hace instantes';
  if (seconds < 60) return `hace ${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}

export function formatClock(timestamp: number | null | undefined): string {
  if (!timestamp) return '—';
  return new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' }).format(timestamp);
}

export function formatDateTime(timestamp: number | null | undefined): string {
  if (!timestamp) return '—';
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(timestamp);
}

export function toDateTimeLocal(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function digitsOnly(value: string): string {
  return (value || '').replace(/[^\d]/g, '');
}

export function whatsappUrl(phone: string, message: string): string {
  const digits = digitsOnly(phone);
  const international = digits.length === 10 ? `57${digits}` : digits;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}

/** Abre Google Maps con navegación peatonal hasta una coordenada. */
export function googleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
}

export function googleMapsPlaceUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

export function tourIsLive(tour: Pick<Tour, 'status'>): boolean {
  return tour.status === 'active';
}

export function roleCanAccess(role: string | undefined, allowed: readonly string[]): boolean {
  return !!role && allowed.includes(role);
}

export function newLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function safeText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function errorMessage(error: unknown, fallback = 'No pudimos completar la operación. Intenta de nuevo.'): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = String((error as { message?: unknown }).message || '');
    if (message && !/firebase|internal|stack|permission_denied/i.test(message)) return message;
  }
  return fallback;
}
