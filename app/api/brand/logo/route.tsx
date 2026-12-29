import { ImageResponse } from "next/og";

export function GET() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div style={{ fontSize: 92, lineHeight: 1, letterSpacing: -3, color: "#1f3a4d" }}>GemEx</div>
        <div style={{ fontSize: 26, lineHeight: 1, letterSpacing: 14, paddingLeft: 14, marginTop: 8, color: "#2f6f99" }}>AUCTIONS</div>
      </div>
    ),
    { width: 300, height: 130 },
  );
}
