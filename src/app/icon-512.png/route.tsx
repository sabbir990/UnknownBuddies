import { ImageResponse } from "next/og";
import { LOGO_PNG_DATA_URI } from "@/lib/logo-data";

export function GET() {
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    <img src={LOGO_PNG_DATA_URI} width={512} height={512} alt="" />,
    { width: 512, height: 512 },
  );
}
