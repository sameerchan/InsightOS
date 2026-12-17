import "./style.css";
export const metadata = {
  title: "InsightOS · Business intelligence",
  description: "Turn market evidence into decisions.",
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
