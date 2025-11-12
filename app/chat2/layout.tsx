// app/blog/layout.tsx
import { Lekton } from "next/font/google";
const lekton = Lekton({ subsets: ["latin"], weight: ["400", "700"] });

export default function BlogLayout({ children }: { children: React.ReactNode }) {
  return <section className={lekton.className}>{children}</section>;
}
