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

// Sections that are part of the product structure but not built yet.
// Each renders the shared "coming soon" page.
export const PLACEHOLDER_PAGES = [
  {
    path: "/interview-prep",
    title: "Interview Prep",
    description: "Role-specific practice questions and mock interviews, matched to the jobs you apply for.",
  },
  {
    path: "/about",
    title: "About HireHub",
    description: "We're building the fastest way for students and early-career talent to find roles that fit.",
  },
  {
    path: "/contact",
    title: "Contact",
    description: "Questions, partnerships or feedback — a contact form is on its way.",
  },
  {
    path: "/privacy",
    title: "Privacy Policy",
    description: "How we collect, store and protect your resume and profile data.",
  },
  {
    path: "/terms",
    title: "Terms of Service",
    description: "The terms that govern your use of HireHub.",
  },
];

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
