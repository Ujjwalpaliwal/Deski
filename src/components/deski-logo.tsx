import Link from "next/link";

export function DeskiSparkStar({ className = "deski-star" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 1.2c.55 6.05 4.75 10.25 10.8 10.8-6.05.55-10.25 4.75-10.8 10.8-.55-6.05-4.75-10.25-10.8-10.8C7.25 11.45 11.45 7.25 12 1.2Z" />
    </svg>
  );
}

export function DeskiWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`deski-wordmark${className ? ` ${className}` : ""}`}>
      desk
      <span className="deski-i" aria-hidden="true">
        ı
        <DeskiSparkStar className="deski-star" />
      </span>
      <span className="sr-only">i</span>
    </span>
  );
}

export function DeskiLogo({
  href = "/",
  compact = false,
  tone,
}: {
  href?: string;
  compact?: boolean;
  tone?: "light" | "dark";
}) {
  return (
    <Link
      className={`deski-logo${compact ? " compact" : ""}${tone ? ` tone-${tone}` : ""}`}
      href={href}
      aria-label="deski home"
    >
      <DeskiWordmark />
    </Link>
  );
}
