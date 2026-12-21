import { ImageResponse } from "next/og";
import { LOGO_PNG_DATA_URI } from "@/lib/logo-data";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "UnknownBuddy Umbrella Shelter logo";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 56, padding: 80, background: "linear-gradient(135deg,#fff7ed,#ffedd5)", fontFamily: "sans-serif" }}>
        <img src={LOGO_PNG_DATA_URI} width={400} height={400} alt="" />
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 800, color: "#334155" }}>
            Unknown<span style={{ color: "#e11d48" }}>Buddy</span>
          </div>
          <div style={{ fontSize: 40, color: "#6b5d52" }}>Buddies helping buddies</div>
          <div style={{ display: "flex", alignSelf: "flex-start", background: "#ea580c", color: "#fff", fontSize: 30, fontWeight: 700, padding: "12px 28px", borderRadius: 999 }}>
            Shelter under one umbrella
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
