"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DispatchRecord, HostelHub, Shelter } from "@/lib/api";

interface HyderabadCommandMapProps {
  shelters: Shelter[];
  hostelHubs: HostelHub[];
  dispatches: DispatchRecord[];
}

export default function HyderabadCommandMap({
  shelters,
  hostelHubs,
  dispatches,
}: HyderabadCommandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [17.392, 78.486],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
      {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: "abcd",
        maxZoom: 19,
      }
    ).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const hubMap = new Map<string, HostelHub>();
    hostelHubs.forEach((hub) => {
      hubMap.set(hub.id, hub);
      const pinIcon = L.divIcon({
        className: "warmhands-hostel-pin",
        html: `<div style="display:flex;align-items:center;gap:4px;background:#0F172A;color:#FFFFFF;padding:2px 6px;border-radius:4px;font-family:JetBrains Mono,monospace;font-size:10px;font-weight:600;white-space:nowrap;border:1px solid #334155;box-shadow:0 1px 3px rgba(0,0,0,0.2);">${hub.id}</div>`,
        iconSize: [90, 20],
        iconAnchor: [45, 10],
      });
      L.marker([hub.lat, hub.lng], { icon: pinIcon })
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;">
            <strong style="color:#0F172A;">${hub.name}</strong><br/>
            <span style="color:#475569;">Origin Donation Hub</span><br/>
            <span style="font-family:JetBrains Mono,monospace;font-size:11px;color:#627188;">${hub.lat.toFixed(4)}, ${hub.lng.toFixed(4)}</span>
          </div>`
        )
        .addTo(group);
    });

    const shelterMap = new Map<string, Shelter>();
    shelters.forEach((s) => {
      shelterMap.set(s.shelterId, s);
      const isFulfilled = s.status === "FULFILLED" || s.remainingNeed <= 0;
      const color = isFulfilled
        ? "#059669"
        : s.urgencyScore >= 68
        ? "#DC2626"
        : s.urgencyScore >= 48
        ? "#D97706"
        : "#059669";

      const radius = isFulfilled ? 8 : Math.min(18, 9 + s.remainingNeed * 0.75);

      if (!isFulfilled && s.urgencyScore >= 68) {
        L.circleMarker([s.lat, s.lng], {
          radius: radius + 6,
          color: "#DC2626",
          weight: 1.5,
          opacity: 0.45,
          fillColor: "#DC2626",
          fillOpacity: 0.12,
        }).addTo(group);
      }

      const marker = L.circleMarker([s.lat, s.lng], {
        radius,
        color: "#FFFFFF",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const bd = s.urgencyBreakdown || {
        thermalRisk: 0,
        deficitRatio: 0,
        vulnerableWeight: 0,
        proximityBonus: 0,
      };

      marker.bindPopup(
        `<div style="font-family:Inter,sans-serif;font-size:12px;min-width:210px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <strong style="color:#0F172A;font-size:13px;">${s.name}</strong>
            <span style="font-family:JetBrains Mono,monospace;font-size:11px;padding:1px 5px;border-radius:3px;background:${color}18;color:${color};font-weight:600;">${s.urgencyScore}/100</span>
          </div>
          <div style="color:#475569;margin-bottom:6px;">Deficit: <strong>${s.remainingNeed} / ${s.totalCapacity}</strong> • Vulnerable: <strong>${s.vulnerableCount}</strong></div>
          <div style="font-family:JetBrains Mono,monospace;font-size:10px;color:#475569;background:#F8F9FA;padding:5px;border-radius:4px;border:1px solid #E2E8F0;line-height:1.5;">
            Thermal (35%): ${bd.thermalRisk}%<br/>
            Deficit (30%): ${bd.deficitRatio}%<br/>
            Vulnerable (20%): ${bd.vulnerableWeight}%<br/>
            Proximity (15%): ${bd.proximityBonus}%<br/>
            Coords: ${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}
          </div>
        </div>`
      );
      marker.addTo(group);
    });

    // Dashed route polylines for active dispatches
    dispatches.forEach((d) => {
      const hub = d.originHostel ? hubMap.get(d.originHostel) : undefined;
      const dest = d.shelterId ? shelterMap.get(d.shelterId) : undefined;
      if (!hub || !dest) return;
      const delivered = d.status === "DELIVERED";
      L.polyline(
        [
          [hub.lat, hub.lng],
          [dest.lat, dest.lng],
        ],
        {
          color: delivered ? "#059669" : "#D95D39",
          weight: 2.5,
          opacity: 0.8,
          dashArray: "6, 6",
        }
      )
        .bindPopup(
          `<div style="font-family:Inter,sans-serif;font-size:12px;">
            <strong>${d.dispatchId}</strong> (${d.status})<br/>
            <span>${d.route}</span><br/>
            <span style="font-family:JetBrains Mono,monospace;font-size:11px;">Volunteer: ${d.volunteerName || "Assigned"} • Qty: ${d.quantity ?? 1}</span>
          </div>`
        )
        .addTo(group);
    });
  }, [shelters, hostelHubs, dispatches]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[320px] rounded-md border border-outline overflow-hidden z-10"
      aria-label="Hyderabad winter logistics geospatial map"
    />
  );
}
