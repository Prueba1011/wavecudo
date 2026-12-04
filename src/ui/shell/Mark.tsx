import Link from "next/link";

/** The brand mark: WAVE in blue and CUDO in fuchsia. The name is a brand, so it is not translated. */
export function Mark() {
  return (
    <Link href="/" className="mark" aria-label="Wavecudo">
      <span className="wave">WAVE</span>
      <span className="cudo">CUDO</span>
    </Link>
  );
}