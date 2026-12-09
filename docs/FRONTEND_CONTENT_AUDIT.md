# Frontend Content Audit — `skdempire`

Inspected against `/Users/investaplaystudios/Downloads/skdempire` (Next.js 16.5.0, React 19.3.1, TypeScript, Tailwind CSS, GSAP, Lenis).

## 1. Public Routes & Pages

| Route | Source File | Purpose |
| :--- | :--- | :--- |
| `/` | `src/app/page.tsx` | Home page composing 6 sections: `HeroSection`, `DholeraProjectSection`, `FlagshipProjectSection`, `DeliveredProjectsSection`, `TeamSection`, `TestimonialsSection` |
| `/upcoming-projects` | `src/app/upcoming-projects/page.tsx` | Featured & upcoming developments (`SKD Anandvan`, `YEIDA Authority Residential Plots`, `Noida Commercial Tower — Design Proposal`) |
| `/projects/skd-dholera-smart-enclave` | `src/app/projects/skd-dholera-smart-enclave/page.tsx` | Dedicated Dholera SIR enclave page with panoramic hero, growth drivers, timeline, interactive activation map, gallery, and related projects |
| `/projects/[slug]` | `src/app/projects/[slug]/page.tsx` | Dynamic project detail page (`generateStaticParams` over `ALL_PROJECT_ROUTES`), optional `ProjectSectorDetails`, gallery, and related projects |
| `/privacy-policy` | `src/app/privacy-policy/page.tsx` | Legal privacy policy page |
| `/cookie-policy` | `src/app/cookie-policy/page.tsx` | Legal cookie policy page |
| `/terms` | `src/app/terms/page.tsx` | Terms & conditions page |

## 2. Reusable Page Sections & Global Layout

- **Global Layout (`src/app/layout.tsx`)**:
  - `Navbar` (`src/components/layout/Navbar.tsx`) — driven by `NAV_ITEMS` in `src/data/navigation.ts`
  - `Footer` (`src/components/layout/Footer.tsx`) — driven by `FOOTER_QUICK_LINKS`, `SITE_CONTACT`, and `PROJECTS.slice(0, 5)`
  - `WhatsAppAssistant` (`src/components/enquiry/WhatsAppAssistant.tsx`) — floating interactive assistant with 3 enquiry categories (`Project Details`, `Pricing & Availability`, `Schedule a Site Visit`)
  - `CookieConsent` (`src/components/cookies/CookieConsent.tsx`)
- **Home & Project Sections (`src/components/sections/` & `src/components/projects/`)**:
  - `HeroSection` (video background + 3 `HERO_PROJECTS` cards)
  - `DholeraProjectSection` + `DholeraVisionCarousel` (`Connectivity`, `Masterplan`, `Value` slides)
  - `FlagshipProjectSection` + `FlagshipResidencesTrack`
  - `DeliveredProjectsSection` + `DeliveredProjectsGrid`
  - `TeamSection` (`TEAM_MEMBERS`)
  - `TestimonialsSection` (`TESTIMONIALS`)
  - `GrowthDriversSection` (`GROWTH_DRIVERS` — 9 cards)
  - `DholeraTimelineSection` (`DHOLERA_TIMELINE_MILESTONES`)
  - `InteractiveActivationArea` (`DHOLERA_ACTIVATION_ZONES` SVG map + zone details)
  - `ProjectSectorDetails` (YEIDA sector info cards & highlights)

## 3. Hardcoded Data & Project Inventory

- `src/data/projects.ts`: 18 project entries across `Residential`, `Commercial`, `Township`, and `Plotted Development`:
  - Flagship / Dholera / Delivered: `the-aurelia-residences`, `skd-dholera-smart-enclave`, `skd-veranda-heights`, `empire-courtyard-villas`, `skd-monolith-square`, `skd-horizon-greens`
  - Hero aliases: `project-one`, `project-two`, `project-three`
  - Upcoming / Featured: `skd-anandvan`, `yeida-authority-residential-plots`, `noida-commercial-tower-design-proposal`
  - YEIDA Sector Portfolio: `yeida-sector-18-residential-plots`, `yeida-sector-20-residential-plots`, `yeida-sector-22d-residential-apartments`, `yeida-sector-16-residential-plots`, `yeida-sector-17-residential-plots`, `yeida-sector-25-semi-residential-plots`
- `src/data/team.ts`: 4 team members (`Er. Pawan Mishra`, `Mrs. Aarti Mishra`, plus 2 placeholder entries).
- `src/data/testimonials.ts`: 3 sample client testimonials.
- `src/data/navigation.ts`: Navigation links, footer quick links, and placeholder `SITE_CONTACT` (`enquiries@skdempire.example`, `+91 00000 00000`).

## 4. Forms & Lead Capture

- **`EnquiryForm` (`src/components/enquiry/EnquiryForm.tsx`)**:
  - Fields: `fullName` (min 6 chars), `email`, `mobile` (Indian 10-digit `+91` optional), `project` (select), `message` (max 1000 chars, optional), `consent` (required boolean).
  - Submits JSON `POST` via `submitEnquiry()` (`src/lib/submitEnquiry.ts`) to `process.env.NEXT_PUBLIC_ENQUIRY_ENDPOINT`. Currently returns `unconfigured` status when the env var is unset.

## 5. Static Media Assets (`public/`)

- Brand logo: `public/logo/skd-group-logo.webp`
- Hero media: `public/videos/hero.mp4`, `public/videos/hero.webm`, `public/images/hero-poster.svg`, `public/images/hero-poster.webp`
- Projects: 23 files in `public/images/projects/` (`.jpg`, `.webp`, `.png`, `.svg`)
- Growth drivers: 9 `.svg` illustrations in `public/images/growth-drivers/`
- Team: 6 files in `public/images/team/` (`.jpg`, `.svg`)
- Testimonials: 3 `.svg` avatars in `public/images/testimonials/`

## 6. CMS Migration Priorities

1. **Enquiries**: Connect `NEXT_PUBLIC_ENQUIRY_ENDPOINT` to `POST /api/public/sites/skd-empire/enquiries`.
2. **Projects & Galleries**: Replace hardcoded `src/data/projects.ts` and `heroProjects.ts` with CMS `Project` + `ProjectSite` records.
3. **Site Settings & Navigation**: Move `SITE_CONTACT`, `NAV_ITEMS`, and `FOOTER_QUICK_LINKS` to `SiteSetting`.
4. **Team, Testimonials & Dholera Data**: Move `TEAM_MEMBERS`, `TESTIMONIALS`, `GROWTH_DRIVERS`, `DHOLERA_TIMELINE_MILESTONES`, and `DHOLERA_ACTIVATION_ZONES` into CMS `PageSection` / `Testimonial` entities.
5. **SEO Metadata**: Replace static `metadata` exports in `layout.tsx` and page files with `SeoMeta`.
