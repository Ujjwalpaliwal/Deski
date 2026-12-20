import Link from "next/link";

export function DeskiLogo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link className={`deski-logo${compact ? " compact" : ""}`} href={href} aria-label="Deski home">
      <span className="deski-name">Deski</span>
    </Link>
  );
}
