import { useEffect, useMemo, useRef, useState } from "react";
import { portfolio } from "../content/portfolio";
import { useStore } from "../store/useStore";
import { Story } from "./Story";

const external = { target: "_blank", rel: "noopener noreferrer" };

// Dual-mode Editorial Monograph Index: for recruiters, accessibility,
// instant scanning, and environments without WebGL.
export function PlainVersion({ canReturn = true }) {
  const heading = useRef();
  const p = portfolio;
  const [filter, setFilter] = useState("All");
  useEffect(() => heading.current?.focus(), []);

  const allProjects = useMemo(
    () =>
      [...p.years]
        .reverse()
        .flatMap((year) => year.projects.map((proj) => ({ ...proj, year: year.label })))
        .sort((a, b) => Boolean(b.story) - Boolean(a.story)), // the two with a story lead
    [p.years]
  );

  const filters = useMemo(() => {
    const cats = new Set(allProjects.map((pr) => pr.category).filter(Boolean));
    return ["All", ...p.years.map((y) => y.label).reverse(), ...cats];
  }, [allProjects, p.years]);

  const visibleProjects = useMemo(() => {
    if (filter === "All") return allProjects;
    return allProjects.filter((pr) => pr.year === filter || pr.category === filter);
  }, [allProjects, filter]);

  const links = [
    { label: "Résumé", value: "Open the PDF", href: p.links.resume },
    { label: "Email", value: p.links.email?.replace(/^mailto:/, ""), href: p.links.email },
    { label: "Phone", value: p.links.phone, href: p.links.phone && `tel:${p.links.phone.replace(/\s+/g, "")}` },
    { label: "GitHub", value: p.links.github?.replace(/^https?:\/\//, ""), href: p.links.github },
    { label: "LeetCode", value: p.links.leetcode?.replace(/^https?:\/\//, ""), href: p.links.leetcode },
    { label: "LinkedIn", value: p.links.linkedin?.replace(/^https?:\/\/(www\.)?/, ""), href: p.links.linkedin }
  ].filter((l) => l.href);

  return (
    <div className="plain">
      <div className="plain__topbar">
        <div className="plain__topbar-inner">
          <span className="plain__kicker">Developer Chronicles</span>
          {canReturn && (
            <button type="button" className="plain__back" onClick={() => useStore.setState({ plain: false })}>
              ← 3D book
            </button>
          )}
        </div>
      </div>

      <main className="plain__page">
        <header className="plain__header">
          <div className="plain__hero-copy">
            <p className="plain__tagline">
              <span className="plain__tag-kanji" aria-hidden="true">問</span>
              “{p.tagline}”
            </p>
            <h1 ref={heading} tabIndex={-1} className="plain__name">
              {p.name}
            </h1>
            <p className="plain__role">{p.role}</p>
            {p.award && (
              <p className="plain__award">
                <a href="#plain-hackathons">{p.award.title}</a> · {p.award.note}
              </p>
            )}
            <div className="plain__meta-row">
              <span>{p.college.name} · {p.college.branch} · {p.college.year}</span>
              {p.location && <span>{p.location}</span>}
              {p.extraRole && <span>{p.extraRole}</span>}
            </div>
            <div className="plain__quicklinks">
              {links.slice(0, 5).map((l) => (
                <a key={l.label} href={l.href} {...(/^(mailto|tel):/.test(l.href) ? {} : external)}>
                  {l.label} ↗
                </a>
              ))}
            </div>
          </div>

          {p.media?.photos?.portrait && (
            <figure className="plain__portrait">
              <img src={p.media.photos.portrait} alt={`${p.name} portrait`} />
            </figure>
          )}
        </header>

        <section className="plain__section" aria-labelledby="plain-projects">
          <div className="plain__section-head">
            <div>
              <h2 id="plain-projects">Selected works ({allProjects.length})</h2>
            </div>
            <a className="plain__all-repos" href={p.links.github} {...external}>
              github.com/mohithvulisi ↗
            </a>
          </div>

          <div className="plain__filters" role="tablist" aria-label="Filter projects">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                className={`plain__filter ${filter === f ? "is-active" : ""}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="plain__grid">
            {visibleProjects.map((project, idx) => (
              <article key={project.title} className={`plain__card ${project.story ? "plain__card--story" : ""}`}>
                {project.images?.[0] && <img className="plain__card-shot" src={project.images[0]} alt={`${project.title} screenshot`} loading="lazy" />}
                <div className="plain__card-top">
                  <span className="plain__card-idx">{idx + 1}</span>
                  <span className="plain__card-year">{project.year}{project.category ? ` · ${project.category}` : ""}</span>
                </div>
                <h3 className="plain__card-title">
                  <a href={project.repoUrl ?? p.links.github} {...external}>
                    {project.title}
                  </a>
                </h3>
                {project.note && <p className="plain__card-note">{project.note}</p>}
                {project.description && <p className="plain__card-desc">{project.description}</p>}
                {project.story && <Story story={project.story} />}
                {project.stack?.length > 0 && (
                  <ul className="plain__stack">
                    {project.stack.map((tech) => (
                      <li key={tech}>{tech}</li>
                    ))}
                  </ul>
                )}
                <div className="plain__card-links">
                  <a href={project.repoUrl ?? p.links.github} {...external}>
                    Repository ↗
                  </a>
                  {project.liveUrl && (
                    <a href={project.liveUrl} {...external}>
                      Live app ↗
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        <div className="plain__two-col">
          <section className="plain__section" aria-labelledby="plain-hackathons">
            <h2 id="plain-hackathons">Hackathons &amp; Events</h2>
            <ul className="plain__ledger">
              {p.hackathons.map((h, i) => (
                <li key={h.name}>
                  <span className="plain__ledger-idx">{i + 1}</span>
                  <div>
                    <strong>
                      {h.repoUrl ? (
                        <a href={h.repoUrl} {...external}>
                          {h.name} ↗
                        </a>
                      ) : (
                        h.name
                      )}
                    </strong>
                    {h.note && <p>{h.note}</p>}
                    {h.description && <p>{h.description}</p>}
                    {h.images?.map((src) => (
                      <img key={src} className="plain__ledger-photo" src={src} alt={`${h.name} team photo`} loading="lazy" />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section className="plain__section" aria-labelledby="plain-certificates">
            <h2 id="plain-certificates">Certificates</h2>
            <ul className="plain__ledger">
              {p.certificates.map((c, i) => (
                <li key={c.name}>
                  <span className="plain__ledger-idx">{i + 1}</span>
                  <div className="plain__ledger-body">
                    <strong>
                      {c.certificateUrl ? (
                        <a href={c.certificateUrl} {...external}>
                          {c.name} ↗
                        </a>
                      ) : (
                        c.name
                      )}
                    </strong>
                    {c.issuer && (
                      <p>
                        {c.issuer}
                        {c.issued ? ` · ${c.issued}` : ""}
                      </p>
                    )}
                  </div>
                  {c.image && (
                    c.certificateUrl ? (
                      <a className="plain__cert-thumb" href={c.certificateUrl} {...external} aria-label={`Open ${c.name}`}>
                        <img src={c.image} alt={`${c.name} certificate from ${c.issuer}`} loading="lazy" />
                      </a>
                    ) : (
                      <span className="plain__cert-thumb">
                        <img src={c.image} alt={`${c.name} certificate from ${c.issuer}`} loading="lazy" />
                      </span>
                    )
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="plain__section plain__contact" aria-labelledby="plain-contact">
          <h2 id="plain-contact">Contact &amp; profiles</h2>
          <ul className="plain__links">
            {links.map((l) => (
              <li key={l.label}>
                <span className="plain__label">{l.label}</span>
                <a href={l.href} {...(/^(mailto|tel):/.test(l.href) ? {} : external)}>
                  {l.value}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
