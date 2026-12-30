import { describe, expect, it } from 'vitest';
import { GuideLocation } from '../../src/app/core/models/domain.models';
import {
  ROLE_HOME,
  clamp,
  haversineMeters,
  isFiniteCoordinate,
  isLocationFresh,
  locationStateLabel,
  roleCanAccess,
  whatsappUrl
} from '../../src/app/shared/utilities/domain-utils';

const baseLocation: GuideLocation = {
  guideId: 'guide',
  lat: 10.4236,
  lng: -75.5449,
  accuracy: 8,
  heading: null,
  speed: null,
  capturedAt: 10000,
  updatedAt: 10000,
  lastSeenAt: 10000,
  status: 'live',
  connection: 'online'
};

describe('reglas de dominio y estado GPS', () => {
  it('calcula una distancia geográfica razonable', () => {
    const distance = haversineMeters({ lat: 10.4236, lng: -75.5449 }, { lat: 10.425, lng: -75.548 });
    expect(distance).toBeGreaterThan(300);
    expect(distance).toBeLessThan(430);
  });

  it('rechaza coordenadas fuera de rango o no finitas', () => {
    expect(isFiniteCoordinate(10.4, -75.5)).toBe(true);
    expect(isFiniteCoordinate(91, -75.5)).toBe(false);
    expect(isFiniteCoordinate(10.4, -181)).toBe(false);
    expect(isFiniteCoordinate(Number.NaN, -75.5)).toBe(false);
  });

  it('nunca presenta una señal antigua como actual', () => {
    expect(isLocationFresh(baseLocation, 35000, 30000)).toBe(true);
    expect(isLocationFresh(baseLocation, 41000, 30000)).toBe(false);
    expect(locationStateLabel(baseLocation, 41000, 30000)).toBe('stale');
  });

  it('distingue pausa, desconexión y espera', () => {
    expect(locationStateLabel(null)).toBe('waiting');
    expect(locationStateLabel({ ...baseLocation, status: 'paused' }, 12000)).toBe('paused');
    expect(locationStateLabel({ ...baseLocation, connection: 'offline' }, 12000)).toBe('offline');
  });

  it('normaliza WhatsApp colombiano y limita valores', () => {
    expect(whatsappUrl('+57 (300) 123-4567', 'Hola mundo')).toBe('https://wa.me/573001234567?text=Hola%20mundo');
    expect(clamp(120, 0, 100)).toBe(100);
  });

  it('asigna rutas por rol sin permitir escalamiento', () => {
    expect(ROLE_HOME.tourist).toBe('/tour');
    expect(roleCanAccess('staff', ['staff'])).toBe(true);
    expect(roleCanAccess('tourist', ['admin', 'staff'])).toBe(false);
  });
});
