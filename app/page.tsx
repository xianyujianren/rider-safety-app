/**
 * 占位首页：本包只做应用端（/rider、/station），落地页在另一个素材包里。
 * 保留这一个文件是为了 `npm run dev` 能直接起、`npm run build` 不报“缺少根页面”。
 */
import Link from "next/link";

export default function Home() {
  return (
    <main style={{ padding: 48, fontFamily: "system-ui" }}>
      <h1 style={{ fontSize: 24, marginBottom: 12 }}>应用端源码包</h1>
      <p style={{ opacity: 0.7, marginBottom: 16 }}>这个包只包含骑手端与站长端。</p>
      <p style={{ display: "flex", gap: 16 }}>
        <Link href="/rider">→ /rider（骑手端）</Link>
        <Link href="/station">→ /station（站长端）</Link>
      </p>
    </main>
  );
}
