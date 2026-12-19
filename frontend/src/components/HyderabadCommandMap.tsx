"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DispatchRecord, HostelHub, OutreachSighting, Shelter } from "@/lib/api";

interface HyderabadCommandMapProps {
  shelters: Shelter[];
  hostelHubs: HostelHub[];
  dispatches: DispatchRecord[];
  outreach?: OutreachSighting[];
  selectedShelterId?: string | null;
  onSelectShelter?: (shelterId: string) => void;
}

export default function HyderabadCommandMap({
  shelters,
  hostelHubs,
  dispatches,
  outreach = [],
  selectedShelterId,
  onSelectShelter,
}: HyderabadCommandMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.CircleMarker>>(new Map());

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [17.392, 78.486],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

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
    markersRef.current.clear();

    const hubMap = new Map<string, HostelHub>();
    hostelHubs.forEach((hub) => {
      hubMap.set(hub.id, hub);
      const direction =
        hub.id === "Hostel-C"
          ? "right"
          : hub.id === "Hostel-A"
          ? "left"
          : "top";
      const offset: [number, number] =
        hub.id === "Hostel-C"
          ? [12, -2]
          : hub.id === "Hostel-A"
          ? [-12, -2]
          : [0, -10];

      L.circleMarker([hub.lat, hub.lng], {
        radius: 5.5,
        color: "#FFFFFF",
        weight: 2,
        fillColor: "#0F172A",
        fillOpacity: 1,
      })
        .bindTooltip(hub.id, {
          permanent: true,
          direction,
          offset,
          className: "warmhands-hub-tooltip",
        })
        .bindPopup(
          `<div style="font-family:var(--font-sans),sans-serif;font-size:13px;padding:2px;">
            <strong style="color:#0F172A;">${hub.name}</strong><br/>
            <span style="color:#475569;font-size:12px;">Campus Donation Hub</span>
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
        ? "#E11D48"
        : s.urgencyScore >= 48
        ? "#D97706"
        : "#059669";

      const priorityLabel = isFulfilled
        ? "Covered"
        : s.urgencyScore >= 68
        ? "Needs help urgently"
        : s.urgencyScore >= 48
        ? "High need"
        : "Moderate";

      const radius = isFulfilled ? 8.5 : Math.min(18, 9.5 + s.remainingNeed * 0.75);

      if (!isFulfilled && s.urgencyScore >= 68) {
        L.circleMarker([s.lat, s.lng], {
          radius: radius + 7,
          color: "#E11D48",
          weight: 1.5,
          opacity: 0.45,
          fillColor: "#E11D48",
          fillOpacity: 0.14,
        }).addTo(group);
      }

      const marker = L.circleMarker([s.lat, s.lng], {
        radius,
        color: "#FFFFFF",
        weight: 2.5,
        fillColor: color,
        fillOpacity: 0.94,
      });

      const covered = Math.max(0, s.totalCapacity - s.remainingNeed);
      marker.bindPopup(
        `<div style="font-family:var(--font-sans),sans-serif;font-size:13px;min-width:210px;padding:2px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <strong style="color:#0F172A;font-size:14px;">${s.name}</strong>
            <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:${color}18;color:${color};font-weight:600;">${priorityLabel}</span>
          </div>
          <div style="color:#475569;font-size:12px;line-height:1.5;">
            <strong>${s.remainingNeed}</strong> blankets &amp; jackets needed (${covered}/${s.totalCapacity} covered)<br/>
            <strong>${s.vulnerableCount}</strong> residents staying tonight &middot; ${s.distanceKm} km from ${s.nearestHostel}<br/>
            Priority score: <strong>${s.urgencyScore}/100</strong> at ${s.effectiveTempC}&deg;C
          </div>
        </div>`
      );

      marker.on("click", () => {
        onSelectShelter?.(s.shelterId);
      });

      marker.addTo(group);
      markersRef.current.set(s.shelterId, marker);
    });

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
          color: delivered ? "#059669" : "#D94E28",
          weight: 2.5,
          opacity: 0.85,
          dashArray: "6, 6",
        }
      )
        .bindPopup(
          `<div style="font-family:var(--font-sans),sans-serif;font-size:12px;">
            <strong>${d.route}</strong><br/>
            <span style="color:#475569;">Volunteer: ${d.volunteerName || "Assigned"} &middot; ${d.quantity ?? 1} warm items (${d.status})</span>
          </div>`
        )
        .addTo(group);
    });

    // Pulsing amber Street Outreach Rescue pins
    outreach
      .filter((o) => o.status !== "HELPED")
      .forEach((o) => {
        L.circleMarker([o.lat, o.lng], {
          radius: 15,
          color: "#F59E0B",
          weight: 1.5,
          opacity: 0.65,
          fillColor: "#F59E0B",
          fillOpacity: 0.22,
        }).addTo(group);

        L.circleMarker([o.lat, o.lng], {
          radius: 7.5,
          color: "#FFFFFF",
          weight: 2,
          fillColor: "#F59E0B",
          fillOpacity: 0.96,
        })
          .bindPopup(
            `<div style="font-family:var(--font-sans),sans-serif;font-size:13px;min-width:210px;padding:2px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                <strong style="color:#0F172A;font-size:13px;">Street Help Needed</strong>
                <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:#FEF3C7;color:#92400E;font-weight:600;">${o.vulnerability.toUpperCase()}</span>
              </div>
              <div style="color:#475569;font-size:12px;line-height:1.5;margin-bottom:8px;">
                <strong>${o.landmark}</strong><br/>
                ${o.peopleCount} people &middot; ~${o.etaMins} min scooter ETA from ${o.nearestShelterName}
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <a href="${o.mapsUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:5px 10px;border-radius:999px;background:#059669;color:#FFFFFF;font-size:11px;font-weight:600;text-decoration:none;">Google Maps Directions</a>
              </div>
            </div>`
          )
          .addTo(group);
      });
  }, [shelters, hostelHubs, dispatches, outreach, onSelectShelter]);

  useEffect(() => {
    if (!selectedShelterId || !mapRef.current) return;
    const marker = markersRef.current.get(selectedShelterId);
    if (marker) {
      mapRef.current.panTo(marker.getLatLng(), { animate: true, duration: 0.5 });
      marker.openPopup();
    }
  }, [selectedShelterId]);

  return (
    <div
      ref={containerRef}
      className="warmhands-light-map w-full h-[340px] lg:h-[490px] rounded-2xl border border-outline overflow-hidden z-10 shadow-card"
      aria-label="Hyderabad winter logistics geospatial map"
    />
  );
}
