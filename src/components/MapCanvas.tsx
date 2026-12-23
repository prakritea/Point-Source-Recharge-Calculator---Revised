import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { GeoJsonObject } from 'geojson';
import { Crosshair, Loader2 } from 'lucide-react';
import type { LatLng, MapTool, RechargeSite } from '../types';
import {
  equalAreaCircleRadius,
  formatArea,
  formatCoord,
  isPointInPolygon,
  polygonAreaM2,
  polygonCentroid,
  siteBounds,
  wellRise,
} from '../lib/geo';

interface MapCanvasProps {
  site: RechargeSite;
  tool: MapTool;
  draftPoints: LatLng[];
  selectedWellId: string | null;
  onMapClick: (latlng: LatLng) => void;
  onSelectWell: (id: string) => void;
  onProjectMove: (latlng: LatLng) => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function initialView(site: RechargeSite): { center: LatLng; zoom: number } {
  if (site.influencePolygon) {
    const center = polygonCentroid(site.influencePolygon);
    if (center) return { center, zoom: 14 };
  }
  if (site.structureLocation) {
    return { center: site.structureLocation, zoom: 14 };
  }
  if (site.wells.length > 0) {
    return { center: site.wells[0].location, zoom: 12 };
  }
  // Default view over central India.
  return { center: { lat: 22.9734, lng: 78.6569 }, zoom: 5 };
}

export default function MapCanvas({
  site,
  tool,
  draftPoints,
  selectedWellId,
  onMapClick,
  onSelectWell,
  onProjectMove,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const onMapClickRef = useRef(onMapClick);
  const onSelectWellRef = useRef(onSelectWell);
  const onProjectMoveRef = useRef(onProjectMove);
  onMapClickRef.current = onMapClick;
  onSelectWellRef.current = onSelectWell;
  onProjectMoveRef.current = onProjectMove;

  const viewRef = useRef(initialView(site));

  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, {
      center: [viewRef.current.center.lat, viewRef.current.center.lng],
      zoom: viewRef.current.zoom,
      zoomControl: true,
      worldCopyJump: true,
    });
    mapRef.current = map;

    const street = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      maxZoom: 20,
      subdomains: 'abcd',
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    });
    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxZoom: 19,
        attribution: 'Tiles &copy; Esri, Maxar, Earthstar Geographics',
      }
    );

    street.addTo(map);
    L.control.layers({ Street: street, Satellite: satellite }, undefined, { position: 'topright' }).addTo(map);
    L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

    overlayRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      onMapClickRef.current({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    const bounds = siteBounds(site);
    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds.map((p) => [p.lat, p.lng] as [number, number])), {
        padding: [40, 40],
        maxZoom: 16,
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
    // Intentionally initialize once; site changes are handled by the overlay effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = tool === 'pan' ? '' : 'crosshair';
  }, [tool]);

  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay) return;
    overlay.clearLayers();

    // Influence polygon
    if (site.influencePolygon) {
      const feature = {
        type: 'Feature' as const,
        properties: {},
        geometry: site.influencePolygon,
      };
      const areaM2 = polygonAreaM2(site.influencePolygon);
      L.geoJSON(feature as GeoJsonObject, {
        style: {
          color: '#1A5FA8',
          weight: 2.5,
          fillColor: '#5A8FC2',
          fillOpacity: 0.22,
          dashArray: undefined,
        },
      }).addTo(overlay);

      if (areaM2 !== null) {
        const center = polygonCentroid(site.influencePolygon);
        if (center) {
          const label = L.divIcon({
            className: 'gw-divicon',
            html: `<div class="gw-area-label">${escapeHtml(formatArea(areaM2))}</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          });
          L.marker([center.lat, center.lng], { icon: label, interactive: false }).addTo(overlay);
        }
      }
    }

    // Recharge structure marker
    if (site.structureLocation) {
      const projectIcon = L.divIcon({
        className: 'gw-divicon',
        html: '<div class="gw-project-marker"><span></span></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      const marker = L.marker([site.structureLocation.lat, site.structureLocation.lng], {
        icon: projectIcon,
        draggable: true,
        title: 'Recharge structure location',
        bubblingMouseEvents: false,
      }).addTo(overlay);
      marker.bindTooltip('Recharge structure (drag to move)', { direction: 'top', offset: [0, -12] });
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onProjectMoveRef.current({ lat: pos.lat, lng: pos.lng });
      });

      if (site.influencePolygon) {
        const areaM2 = polygonAreaM2(site.influencePolygon);
        if (areaM2) {
          L.circle([site.structureLocation.lat, site.structureLocation.lng], {
            radius: equalAreaCircleRadius(areaM2),
            color: '#3572AC',
            weight: 1,
            opacity: 0.7,
            dashArray: '4 6',
            fill: false,
            interactive: false,
          }).addTo(overlay);
        }
      }
    }

    // Monitoring wells
    site.wells.forEach((well) => {
      const rise = wellRise(well);
      const color = rise === null ? '#6B7E90' : rise > 0 ? '#059669' : '#dc2626';
      const isSelected = well.id === selectedWellId;
      const icon = L.divIcon({
        className: 'gw-divicon',
        html: `<div class="gw-well-marker${isSelected ? ' gw-well-marker--selected' : ''}" style="--gw-well-color:${color}"></div>`,
        iconSize: isSelected ? [24, 24] : [18, 18],
        iconAnchor: isSelected ? [12, 12] : [9, 9],
      });
      const marker = L.marker([well.location.lat, well.location.lng], {
        icon,
        title: well.name,
        bubblingMouseEvents: false,
      }).addTo(overlay);

      const riseText =
        rise === null
          ? 'No paired pre/post readings'
          : `${rise > 0 ? '+' : ''}${rise.toFixed(2)} m`;
      const inside = isPointInPolygon(well.location, site.influencePolygon);
      marker.bindPopup(
        `<div class="gw-popup">
          <div class="gw-popup__title">${escapeHtml(well.name)}</div>
          <div class="gw-popup__row"><span>Net rise</span><strong>${escapeHtml(riseText)}</strong></div>
          <div class="gw-popup__row"><span>Lat / Lng</span><strong>${formatCoord(well.location.lat, 5)}, ${formatCoord(well.location.lng, 5)}</strong></div>
          <div class="gw-popup__row"><span>Readings</span><strong>${well.measurements.length}</strong></div>
          <div class="gw-popup__row"><span>In influence area</span><strong>${inside ? 'Yes' : 'No'}</strong></div>
        </div>`
      );

      marker.on('click', () => {
        onSelectWellRef.current(well.id);
      });
    });

    // Draft polygon being drawn
    if (draftPoints.length > 0) {
      const latlngs = draftPoints.map((p) => [p.lat, p.lng] as [number, number]);
      L.polyline(latlngs, {
        color: '#C8651C',
        weight: 2.5,
        dashArray: '6 6',
      }).addTo(overlay);

      if (draftPoints.length >= 3) {
        L.polygon(latlngs, {
          color: '#C8651C',
          weight: 2,
          fillColor: '#E29A6E',
          fillOpacity: 0.15,
          interactive: false,
        }).addTo(overlay);

        const draftPolygon = {
          type: 'Polygon' as const,
          coordinates: [
            [...draftPoints.map((p) => [p.lng, p.lat]), [draftPoints[0].lng, draftPoints[0].lat]],
          ],
        };
        const ghost = polygonCentroid(draftPolygon);
        const areaM2 = polygonAreaM2(draftPolygon);
        if (ghost && areaM2 !== null) {
          const label = L.divIcon({
            className: 'gw-divicon',
            html: `<div class="gw-area-label gw-area-label--draft">${escapeHtml(formatArea(areaM2))}</div>`,
            iconSize: [0, 0],
          });
          L.marker([ghost.lat, ghost.lng], { icon: label, interactive: false }).addTo(overlay);
        }
      }

      draftPoints.forEach((point, index) => {
        L.circleMarker([point.lat, point.lng], {
          radius: 5,
          color: '#8C4212',
          weight: 2,
          fillColor: index === 0 ? '#C8651C' : '#ffffff',
          fillOpacity: 1,
          interactive: false,
        }).addTo(overlay);
      });
    }
  }, [site, draftPoints, selectedWellId]);

  const handleLocate = () => {
    if (!mapRef.current || !navigator.geolocation) {
      setLocationError('Geolocation is not available in this browser.');
      return;
    }
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        mapRef.current?.setView([pos.coords.latitude, pos.coords.longitude], 15);
      },
      () => {
        setLocating(false);
        setLocationError('Unable to read your location.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const hint =
    tool === 'polygon'
      ? 'Click the map to add polygon vertices'
      : tool === 'project'
        ? 'Click the map to place the recharge structure'
        : tool === 'well'
          ? 'Click the map to place a monitoring well'
          : 'Drag to pan · scroll to zoom';

  return (
    <div className="relative z-0 isolate h-full w-full">
      <div ref={containerRef} className="h-full w-full rounded-2xl overflow-hidden" />

      <div className="absolute top-3 left-3 z-[500] flex flex-col gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-white/95 backdrop-blur border border-slate-200 rounded-lg shadow-sm px-3 py-1.5 text-[11px] font-medium text-slate-600">
          {hint}
        </div>
        <button
          type="button"
          onClick={handleLocate}
          className="pointer-events-auto inline-flex items-center gap-1.5 self-start bg-white/95 backdrop-blur border border-slate-200 rounded-lg shadow-sm px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:text-sky-700 hover:border-sky-300 transition-colors cursor-pointer"
        >
          {locating ? <Loader2 size={13} className="animate-spin" /> : <Crosshair size={13} />}
          Locate me
        </button>
        {locationError && (
          <div className="pointer-events-auto bg-red-50 border border-red-200 text-red-600 rounded-lg px-2.5 py-1 text-[10px] font-medium max-w-[200px]">
            {locationError}
          </div>
        )}
      </div>
    </div>
  );
}
