import { AfterViewInit, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import * as L from 'leaflet';
import { environment } from '../../../environments/environment';
import { MarkerData } from '../../core/models/domain.models';

const SVG_ICONS: Record<MarkerData['kind'], string> = {
  guide: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m12 2 7 20-7-4-7 4Z"/></svg>',
  meeting: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4"/><path d="M4 4h13l-2 4 2 4H4"/></svg>',
  sos: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>',
  tour: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>'
};

@Component({
  selector: 'app-live-map',
  standalone: false,
  template: `
    <div class="vg-map" [style.height]="height" role="region" [attr.aria-label]="ariaLabel">
      <div #map class="map-canvas"></div>
      <p class="sr-only">{{ summary }}</p>
    </div>
  `
})
export class LiveMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() markers: MarkerData[] = [];
  @Input() height = '320px';
  @Input() zoom = 15;
  @Input() ariaLabel = 'Mapa de ubicaciones del recorrido';
  @Input() fitBounds = true;
  @Input() followPrimary = true;
  @ViewChild('map', { static: true }) mapElement!: ElementRef<HTMLDivElement>;
  private map?: L.Map;
  private layer?: L.LayerGroup;
  private initialized = false;
  private userInteracted = false;
  private pending = false;

  constructor(private readonly zone: NgZone) {}

  get summary(): string {
    if (!this.markers.length) return 'No hay ubicaciones disponibles en el mapa.';
    return this.markers.map((marker) => `${marker.label}: ${marker.lat.toFixed(5)}, ${marker.lng.toFixed(5)}`).join('. ');
  }

  ngAfterViewInit(): void {
    if (!this.mapElement) return;
    this.map = L.map(this.mapElement.nativeElement, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: false,
      minZoom: 3,
      worldCopyJump: true
    });
    L.tileLayer(environment.mapTileUrl, {
      attribution: environment.mapAttribution,
      maxZoom: 19,
      crossOrigin: true
    }).addTo(this.map);
    this.layer = L.layerGroup().addTo(this.map);
    this.map.on('dragstart', () => {
      this.userInteracted = true;
    });
    window.setTimeout(() => this.map?.invalidateSize(), 100);
    this.renderMarkers();
  }

  ngOnChanges(_changes: SimpleChanges): void {
    if (!this.map || !this.layer) {
      this.pending = true;
      return;
    }
    this.renderMarkers();
  }

  private renderMarkers(): void {
    if (!this.map || !this.layer) return;
    this.layer.clearLayers();
    for (const markerData of this.markers) {
      if (!Number.isFinite(markerData.lat) || !Number.isFinite(markerData.lng)) continue;
      const iconElement = document.createElement('div');
      iconElement.className = `vg-marker ${markerData.kind}${markerData.stale ? ' stale' : ''}`;
      const inner = document.createElement('span');
      inner.innerHTML = SVG_ICONS[markerData.kind];
      iconElement.appendChild(inner);
      const marker = L.marker([markerData.lat, markerData.lng], {
        icon: L.divIcon({ className: '', html: iconElement, iconSize: [42, 42], iconAnchor: [21, 39] }),
        keyboard: false,
        alt: markerData.label,
        riseOnHover: true
      });
      const tooltip = document.createElement('div');
      tooltip.textContent = markerData.label;
      marker.bindTooltip(tooltip, { direction: 'top', offset: [0, -26], opacity: 1, className: 'vg-tooltip' });
      const popup = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = markerData.label;
      popup.appendChild(strong);
      if (markerData.caption) {
        const caption = document.createElement('div');
        caption.textContent = markerData.caption;
        popup.appendChild(caption);
      }
      if (markerData.directionsUrl) {
        const route = document.createElement('a');
        route.href = markerData.directionsUrl;
        route.target = '_blank';
        route.rel = 'noopener noreferrer';
        route.className = 'vg-popup-route';
        route.textContent = 'Abrir ruta en Google Maps →';
        popup.appendChild(route);
      }
      marker.bindPopup(popup);
      marker.addTo(this.layer);
    }

    const points = this.markers.filter((marker) => Number.isFinite(marker.lat) && Number.isFinite(marker.lng));
    if (!points.length) {
      if (!this.initialized) {
        this.initialized = true;
        this.map.setView([10.4236, -75.5439], 14);
      }
      return;
    }

    const firstRender = !this.initialized;
    if (firstRender) {
      this.initialized = true;
      if (points.length > 1 && this.fitBounds) {
        const bounds = L.latLngBounds(points.map((marker) => [marker.lat, marker.lng] as L.LatLngTuple));
        this.map.fitBounds(bounds, { padding: [54, 54], maxZoom: 16, animate: false });
      } else {
        this.map.setView([points[0].lat, points[0].lng], this.zoom, { animate: false });
      }
      return;
    }

    if (this.followPrimary && !this.userInteracted) {
      const primary = points.find((marker) => marker.kind === 'guide') || points[0];
      this.zone.runOutsideAngular(() => this.map?.panTo([primary.lat, primary.lng], { animate: true, duration: 0.65, easeLinearity: 0.35 }));
    }
  }

  ngOnDestroy(): void {
    this.map?.remove();
    this.map = undefined;
  }
}
