// Single source of truth for site navigation.

export const CANDIDATE_NAV_LINKS = [
  { label: "Home", to: "/", end: true },
  { label: "Jobs", to: "/jobs" },
  { label: "Applications", to: "/applications" },
  { label: "Courses", to: "/courses" },
  { label: "Resume", to: "/resume" },
];

export const GUEST_NAV_LINKS = [
  { label: "Home", to: "/", end: true },
  { label: "Jobs", to: "/jobs" },
  { label: "Courses", to: "/courses" },
  { label: "Resume", to: "/resume" },
];

export const RECRUITER_NAV_LINKS = [
  { label: "Recruiter Portal", to: "/recruiter" },
];

export function getNavLinks(user) {
  if (!user) return GUEST_NAV_LINKS;
  if (user.role === "RECRUITER") return RECRUITER_NAV_LINKS;
  return CANDIDATE_NAV_LINKS;
}

export const NAV_LINKS = CANDIDATE_NAV_LINKS;

export const INFO_PAGES = [
  {
    path: "/about",
    title: "About HireHub",
    subtitle:
      "A unified job aggregation, explainable AI matching, and upskilling platform built for students and early-career engineers.",
    sections: [
      {
        heading: "Why HireHub Exists",
        body: "Students often have to jump across dozens of job boards and guess why they are rejected. HireHub aggregates listings across global and India-focused sources, ranks them using Sentence-BERT semantic similarity and normalized skill overlap, highlights missing competencies, and maps free playlists, courses, and official docs to bridge those gaps.",
      },
      {
        heading: "Project Team",
        body: "Developed as a B.Tech Final Year Project at the Department of Electronics and Communication Engineering, National Institute of Technology (NIT) Silchar.",
      },
    ],
  },
  {
    path: "/contact",
    title: "Contact & Campus Partnerships",
    subtitle: "Questions, feedback, or campus placement collaborations.",
    sections: [
      {
        heading: "Recruiters & Placement Cells",
        body: "Recruiters and university placement teams can register a Recruiter / Campus account on /signup?role=recruiter to publish HireHub Direct roles and manage student applications directly on the platform.",
      },
      {
        heading: "Support",
        body: "For technical feedback or issue reports, reach out to the HireHub engineering team via the project repository on GitHub.",
      },
    ],
  },
  {
    path: "/privacy",
    title: "Privacy Policy",
    subtitle: "How HireHub handles your account, resume PDF, and AI analysis data.",
    sections: [
      {
        heading: "Resume Storage & Processing",
        body: "Uploaded PDF resumes are stored securely in cloud asset storage and parsed into plain text in PostgreSQL solely to generate structured career profiles, semantic embeddings, and job recommendations.",
      },
      {
        heading: "Data Control",
        body: "You can replace your active resume anytime on the Resume page, and your tracked application notes remain private to your account unless you apply directly to a HireHub Direct recruiter posting.",
      },
    ],
  },
  {
    path: "/terms",
    title: "Terms of Service",
    subtitle: "Guidelines for using HireHub.",
    sections: [
      {
        heading: "External Listings",
        body: "Aggregated job listings link directly to third-party portals and company career sites. HireHub provides semantic matching, skill-gap diagnostics, and personal tracking tools, while final hiring decisions remain with each employer.",
      },
      {
        heading: "Recruiter Postings",
        body: "Recruiters using HireHub Direct agree to post accurate job details and use candidate resume data strictly for hiring evaluation.",
      },
    ],
  },
];

export const PLACEHOLDER_PAGES = [];

export const FOOTER_COLUMNS = [
  {
    heading: "Product",
    links: [
      { label: "Jobs", to: "/jobs" },
      { label: "Applications", to: "/applications" },
      { label: "Courses", to: "/courses" },
      { label: "Resume", to: "/resume" },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "About", to: "/about" },
      { label: "Contact", to: "/contact" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Privacy Policy", to: "/privacy" },
      { label: "Terms", to: "/terms" },
    ],
  },
];

export function getFooterColumns(user) {
  if (user?.role === "RECRUITER") {
    return [
      {
        heading: "Recruiting",
        links: [{ label: "Recruiter Portal", to: "/recruiter" }],
      },
      ...FOOTER_COLUMNS.slice(1),
    ];
  }
  return FOOTER_COLUMNS;
}

// Replace "#" with the real profile URLs once they exist.
export const SOCIAL_LINKS = [
  { label: "LinkedIn", href: "#", icon: "linkedin" },
  { label: "GitHub", href: "#", icon: "github" },
  { label: "X", href: "#", icon: "x" },
];
