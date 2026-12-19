"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Shelter } from "@/lib/api";

interface OutreachMapPickerProps {
  lat: number;
  lng: number;
  shelters: Shelter[];
  onPick: (lat: number, lng: number) => void;
}

export default function OutreachMapPicker({
  lat,
  lng,
  shelters,
  onPick,
}: OutreachMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      onPickRef.current(
        Math.round(e.latlng.lat * 1000000) / 1000000,
        Math.round(e.latlng.lng * 1000000) / 1000000
      );
    });

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = layerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    // Subtle shelter markers for geographic context
    shelters.forEach((s) => {
      L.circleMarker([s.lat, s.lng], {
        radius: 6,
        color: "#0F172A",
        weight: 1.5,
        fillColor: "#059669",
        fillOpacity: 0.75,
      })
        .bindTooltip(s.name, { direction: "top" })
        .addTo(group);
    });

    // Outer warm beacon pulse ring
    L.circleMarker([lat, lng], {
      radius: 18,
      color: "#F59E0B",
      weight: 2,
      opacity: 0.7,
      fillColor: "#F59E0B",
      fillOpacity: 0.2,
    }).addTo(group);

    // Core clickable beacon pin
    L.circleMarker([lat, lng], {
      radius: 8,
      color: "#FFFFFF",
      weight: 2.5,
      fillColor: "#D94E28",
      fillOpacity: 1,
    })
      .bindTooltip("Warm Beacon Pin (tap map to move)", {
        permanent: true,
        direction: "top",
        offset: [0, -10],
        className: "warmhands-hub-tooltip",
      })
      .addTo(group);

    map.panTo([lat, lng], { animate: true, duration: 0.35 });
  }, [lat, lng, shelters]);

  return (
    <div
      ref={containerRef}
      className="warmhands-light-map w-full h-[280px] sm:h-[340px] rounded-2xl border border-[#EAE7E1] overflow-hidden z-10 shadow-card cursor-crosshair"
      aria-label="Tap map to place Warm Beacon street outreach pin"
    />
  );
}
