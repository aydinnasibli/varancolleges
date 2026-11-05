import Image from "next/image";
import { getTranslations } from "next-intl/server";

// Display order is deliberate. Names are proper nouns and stay in Azerbaijani
// in every locale; roles are translated via About.teamRoles.<id>. Each id
// matches /public/images/team/<id>.webp (the full branded staff card, logo and
// caption included).
const members = [
  { id: "bextiyar-necefov", name: "Prof. Dr. Bəxtiyar Nəcəfov" },
  { id: "esmer-memmedova", name: "Əsmər Məmmədova" },
  { id: "natavan-emikisiyeva", name: "Natavan Əmikişiyeva" },
  { id: "aytac-cebiyeva", name: "Aytac Cəbiyeva" },
  { id: "aynur-huseynova", name: "Aynur Hüseynova" },
  { id: "kamran-huseynov", name: "Kamran Hüseynov" },
  { id: "lale-kazimli", name: "Lalə Kazımlı" },
  { id: "leyla-rehimova", name: "Leyla Rəhimova" },
  { id: "ayse-memmedli", name: "Ayşə Məmmədli" },
  { id: "cavid-emirov", name: "Cavid Əmirov" },
  { id: "resad-nuriyev", name: "Rəşad Nuriyev" },
  { id: "elisefa-mahmudov", name: "Ələsəfa Mahmudov" },
  { id: "elekber-serbetov", name: "Ələkbər Şərbətov" },
  { id: "huseyn-huseynov", name: "Hüseyn Hüseynov" },
  { id: "sine-ehmedova", name: "Sinə Əhmədova" },
] as const;

export default async function Team() {
  const t = await getTranslations("About");

  return (
    <section
      aria-labelledby="team-heading"
      className="py-20 lg:py-32 bg-white border-t border-border"
    >
      <div className="container-main">
        <header className="max-w-[44rem] mb-14 lg:mb-20">
          <p className="text-xs font-semibold tracking-[0.18em] text-text-muted uppercase mb-3">
            {t("teamEyebrow")}
          </p>
          <h2
            id="team-heading"
            className="font-serif text-[clamp(2rem,1.4rem+2.2vw,3rem)] font-bold text-navy leading-[1.05] mb-5"
          >
            {t("teamTitle")}
          </h2>
          <p className="text-[15px] text-text-secondary leading-[1.75]">
            {t("teamDesc")}
          </p>
        </header>

        <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {members.map((member) => (
            <li key={member.id}>
              {/* The card artwork already prints the name and role, so they
                  live in alt text rather than a visible caption. */}
              <div className="relative aspect-[3/4] overflow-hidden rounded-lg border border-border bg-warm">
                <Image
                  src={`/images/team/${member.id}.webp`}
                  alt={`${member.name} — ${t(`teamRoles.${member.id}`)}`}
                  fill
                  sizes="(min-width: 1240px) 290px, (min-width: 1024px) 23vw, (min-width: 768px) 31vw, 46vw"
                  className="object-cover"
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
