// Turns the arrays in portfolio.js into a right-to-left manga volume.
//
// Reading order is a flat list of pages. Page 0 sits on the inside of the front
// cover (right side of spread 1); the last page sits on the inside of the back
// cover. Everything in between is printed on leaves: leaf j carries page 2j+1 on
// its front and page 2j+2 on its back.
//
// There are two editions. The spread edition composes facing pages. The phone
// edition ("compact") shows one page at a time, so it prints one thing per page
// in larger type.
//
// Pages are composed on a 650 x 1000 sheet. `rect(x, y, w, h)` turns sheet units
// into the normalised [x, y, w, h] that pages, hit areas and lifted cards use.

export const PAGE_ASPECT = 0.65; // width / height of one page (tankobon ~ 112 x 174 mm)

const YEAR_KANJI = ["一年目", "二年目", "三年目", "四年目", "五年目", "六年目"];
const INNER = 54; // margin at the gutter
const OUTER = 40;

const rect = (x, y, w, h) => [x / 650, y / 1000, w / 650, h / 1000];

// the printable column, and the same column running off the outer edge of the paper
const column = (side, y, h) => (side === "right" ? rect(INNER, y, 650 - INNER - OUTER, h) : rect(OUTER, y, 650 - INNER - OUTER, h));
const bleed = (y, h) => rect(0, y, 650, h);

const chunk = (items, size) => {
  const groups = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  return groups;
};

// ── pages: each returns (side) => blocks ────────────────────────────────────

const prologuePage = (p) => () => [
  {
    kind: "prologue",
    rect: bleed(0, 1000),
    data: {
      src: p.media?.photos?.prologue,
      thought: p.tagline,
      name: p.name,
      role: p.role,
      facts: [[p.college.name, p.college.branch, p.college.year].join(", "), [p.location, p.extraRole].filter(Boolean).join(". ")]
    }
  }
];

const certificateAction = (item) => ({
  action: { type: "certificate", item },
  label: `Certificate: ${item.name}${item.issuer ? `, ${item.issuer}` : ""}`
});

// certificates with a picture lie on the page as papers, the rest are a list
const certificatePages = (certs, compact) => {
  const papers = certs.filter((c) => c.image);
  const listed = certs.filter((c) => !c.image);
  const slots = compact
    ? [rect(36, 150, 578, 352), rect(28, 526, 306, 268), rect(318, 542, 306, 268)]
    : [rect(48, 138, 552, 408), rect(40, 574, 292, 262), rect(322, 594, 292, 262)];
  const groups = papers.length ? chunk(papers, slots.length) : [[]];
  return groups.map((group, page) => (side) => [
    { kind: "heading", rect: column(side, 48, 90), data: { title: "Certificates" } },
    ...group.map((item, i) => ({ kind: "paper", rect: slots[i], data: { ...item, turn: [-0.035, 0.05, -0.045][i], big: i === 0 }, ...certificateAction(item) })),
    ...(page === groups.length - 1 && listed.length ? [{ kind: "ledger", rect: column(side, compact ? 822 : 872, 90), data: { rows: listed.map((c) => ({ name: c.name, note: c.issuer })) } }] : [])
  ]);
};

const hackathonPages = (hacks, photo, compact) => {
  const [first, ...others] = hacks;
  const lead = (side) => [
    { kind: "heading", rect: column(side, 48, 90), data: { title: "Hackathons" } },
    {
      kind: "prize",
      rect: bleed(146, compact ? 800 : 522), // down to and including its "Open"
      data: { ...first, src: photo ?? first.images?.[0] },
      action: { type: "hackathon", item: first },
      label: `Hackathon: ${first.name}${first.note ? `, ${first.note}` : ""}`
    }
  ];
  const rows = others.map(({ name, note }) => ({ name, note }));
  if (!compact) return [(side) => [...lead(side), ...(rows.length ? [{ kind: "ledger", rect: column(side, 676, 272), data: { rows, title: "Also at" } }] : [])]];
  return [lead, ...chunk(rows, 7).map((group) => (side) => [{ kind: "ledger", rect: column(side, 60, 860), data: { rows: group, title: "Also at" } }])];
};

const projectBlock = (item, year, at, template, seed) => ({
  kind: "project",
  rect: at,
  data: { ...item, template, seed },
  action: { type: "project", item, year },
  label: `Project: ${item.title}${item.note ? `, ${item.note}` : ""}. Open details.`
});

const storyPages = (item, year, compact) => {
  const { intro, art, beats } = item.story;
  const beat = (data, at, seed) => ({ kind: "beat", rect: at, data: { ...data, seed } });
  const cover = (at) => ({
    kind: "storyCover",
    rect: at,
    data: { ...item, intro, art },
    action: { type: "project", item, year },
    label: `Project: ${item.title}, the full story. Open details.`
  });
  if (compact) return [() => [cover(bleed(0, 1000))], ...chunk(beats, 2).map((pair) => () => pair.map((b, i) => beat(b, bleed(i * 490, pair.length > 1 ? 490 : 960), beats.indexOf(b))))];
  // right page: the cover and the first beat; left page: everything else
  const [first, ...rest] = beats;
  const height = 965 / Math.max(rest.length, 1);
  return [
    () => [cover(bleed(0, 640)), ...(first ? [beat(first, bleed(640, 330), 0)] : [])],
    () => rest.map((b, i) => beat(b, bleed(i * height, height), i + 1))
  ];
};

// An opening with the first project, then one page per featured project, then
// pairs. Stories take a spread of their own at the end of the chapter.
const yearPages = (year, yearIndex, compact) => {
  const plain = year.projects.filter((p) => !p.story && !p.featured);
  const featured = year.projects.filter((p) => p.featured && !p.story);
  const stories = year.projects.filter((p) => p.story);
  const solo = (item, seed) => () => [projectBlock(item, year.label, bleed(0, 965), "solo", seed)];
  const opening = { title: year.label, arcTitle: year.arcTitle ?? "", jp: YEAR_KANJI[yearIndex] ?? "" };
  const [first, ...rest] = plain;
  const pages = [
    () => [
      { kind: "chapter", rect: bleed(0, compact ? 390 : 430), data: opening },
      ...(first ? [projectBlock(first, year.label, bleed(compact ? 390 : 430, compact ? 575 : 535), "under", yearIndex)] : [])
    ],
    ...featured.map((item, i) => solo(item, i))
  ];
  if (compact) pages.push(...rest.map((item, i) => solo(item, i + 1)));
  else
    chunk(rest, 2).forEach((pair, i) =>
      pages.push(
        pair.length === 1
          ? solo(pair[0], i)
          : () => [projectBlock(pair[0], year.label, bleed(0, 490), "over", i * 2), projectBlock(pair[1], year.label, bleed(490, 510), "under", i * 2 + 1)]
      )
    );
  if (stories.length && !compact && pages.length % 2) pages.push(interludePage(yearIndex + 1));
  return [...pages, ...stories.flatMap((item) => storyPages(item, year.label, compact))];
};

const interludePage = (seed) => () => [{ kind: "interlude", rect: bleed(0, 1000), data: { seed } }];

const contactPage = (p, compact) => (side) => {
  const bare = (url) => url?.replace(/^(mailto:|https?:\/\/(www\.)?)/, "");
  const rows = [
    { label: "Résumé", value: "Open the PDF", href: p.links.resume },
    { label: "Email", value: bare(p.links.email), href: p.links.email },
    { label: "Phone", value: p.links.phone, href: p.links.phone && `tel:${p.links.phone.replace(/\s+/g, "")}` },
    { label: "GitHub", value: bare(p.links.github), href: p.links.github },
    { label: "LeetCode", value: bare(p.links.leetcode), href: p.links.leetcode },
    { label: "LinkedIn", value: bare(p.links.linkedin), href: p.links.linkedin }
  ].filter((row) => row.href);
  const top = compact ? 380 : 440;
  const each = (945 - top) / rows.length;
  return [
    { kind: "contactArt", rect: bleed(0, top - 10), data: { src: p.media?.photos?.contact, title: "Contact" } },
    ...rows.map((row, i) => ({
      kind: "contactRow",
      rect: column(side, top + i * each, each),
      data: row,
      action: { type: "link", href: row.href },
      label: `${row.label}: ${row.value}`
    }))
  ];
};

const closingPage = (p) => () => [{ kind: "closing", rect: bleed(0, 1000), data: { src: p.media?.photos?.closing, next: `Year ${(p.years?.length ?? 0) + 1}` } }];

// ── assembly ────────────────────────────────────────────────────────────────

export function buildBook(p, compact = false) {
  const chapters = [];
  const flat = [null]; // the contents page is composed last
  const add = (title, pages) => {
    // chapters open on a right-hand page, where there are facing pages
    if (!compact && flat.length % 2 && title !== p.tagline) flat.push(interludePage(flat.length));
    chapters.push({ title, pageIndex: flat.length });
    flat.push(...pages);
  };

  add(p.tagline, [prologuePage(p)]);
  if (p.certificates?.length) add("Certificates", certificatePages(p.certificates, compact));
  if (p.hackathons?.length) {
    chapters.push({ title: "Hackathons", pageIndex: flat.length });
    flat.push(...hackathonPages(p.hackathons, p.media?.photos?.foundations, compact));
  }
  (p.years ?? []).forEach((year, i) => {
    if (year.projects?.length) add(year.label, yearPages(year, i, compact));
  });
  const ending = [contactPage(p, compact), closingPage(p)];
  if (compact && (flat.length + ending.length) % 2) flat.push(interludePage(3)); // a book has an even number of pages
  add("Contact", ending);

  const top = compact ? 360 : 400;
  const each = Math.min(96, (900 - top) / chapters.length);
  flat[0] = (side) => [
    { kind: "contents", rect: bleed(0, top - 8), data: { src: p.media?.photos?.portrait, title: "Contents" } },
    ...chapters.map((chapter, i) => ({
      kind: "contentsRow",
      rect: column(side, top + i * each, each),
      data: { title: chapter.title, page: chapter.pageIndex + 1 },
      action: { type: "jump", page: chapter.pageIndex },
      label: `${chapter.title}, page ${chapter.pageIndex + 1}`
    })),
    { kind: "hand", rect: column(side, 912, 40), data: { text: "Reads right to left, like manga" } }
  ];

  const pages = flat.map((build, index) => {
    const side = index % 2 === 0 ? "right" : "left";
    return { index, number: index + 1, side, spread: Math.floor(index / 2) + 1, compact, blocks: build(side) };
  });
  const spreads = Array.from({ length: pages.length / 2 }, (_, i) => ({ index: i + 1, right: i * 2, left: i * 2 + 1 }));

  return { pages, spreads, toc: chapters, pageCount: pages.length, spreadCount: spreads.length, leafCount: (pages.length - 2) / 2 };
}

export const leafFrontPage = (leafIndex) => 2 * leafIndex + 1;
export const leafBackPage = (leafIndex) => 2 * leafIndex + 2;
