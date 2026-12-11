import type { PageSectionType, PageType } from '../../generated/prisma/client.js';

export interface RegistrySectionDefinition {
  sectionKey: string;
  label: string;
  sectionType: PageSectionType;
  sortOrder: number;
  editableFields: string[];
  lockedNotes: string[];
  defaults: {
    title: string | null;
    subtitle: string | null;
    body: string | null;
    ctaLabel: string | null;
    ctaHref: string | null;
    content: Record<string, unknown> | null;
  };
}

export interface RegistryPageDefinition {
  pageKey: string;
  routePath: string;
  title: string;
  pageType: PageType;
  sections: RegistrySectionDefinition[];
}

export const CONTROLLED_PAGE_REGISTRY: RegistryPageDefinition[] = [
  {
    pageKey: 'home',
    routePath: '/',
    title: 'Homepage',
    pageType: 'HOME',
    sections: [
      {
        sectionKey: 'hero_intro',
        label: 'Hero Introduction',
        sectionType: 'HERO',
        sortOrder: 0,
        editableFields: ['subtitle', 'title', 'body', 'ctaLabel', 'ctaHref', 'content'],
        lockedNotes: [
          'Hero background MP4/WebM video, GSAP scroll/reveal animations, glass panel layout, and scroll indicator are design-locked.',
        ],
        defaults: {
          subtitle: 'SKD EMPIRE — ARCHITECTURAL DEVELOPMENTS',
          title: 'Building Today.',
          body: 'Creating remarkable spaces and meaningful developments for generations to come.',
          ctaLabel: 'EXPLORE PROJECTS',
          ctaHref: '#projects',
          content: {
            headlineLine2: 'Shaping Tomorrow.',
          },
        },
      },
      {
        sectionKey: 'dholera_vision',
        label: 'Discover the Dholera Vision',
        sectionType: 'DHOLERA_VISION',
        sortOrder: 1,
        editableFields: ['subtitle', 'title', 'body'],
        lockedNotes: [
          'Dholera carousel project cards are managed by the Projects module. Layout, typography, and spacing are design-locked.',
        ],
        defaults: {
          subtitle: 'SKD EMPIRE · FLAGSHIP ONGOING DEVELOPMENT',
          title: 'Discover the Dholera Vision',
          body: 'Explore SKD Dholera Smart Enclave and discover Dholera SIR planning, infrastructure, connectivity, and regional development highlights.',
          ctaLabel: null,
          ctaHref: null,
          content: null,
        },
      },
      {
        sectionKey: 'leadership',
        label: 'Our Team & Leadership',
        sectionType: 'TEAM',
        sortOrder: 2,
        editableFields: ['subtitle', 'title', 'body', 'content'],
        lockedNotes: [
          'TeamCard layout, 4-column grid, colors, and typography are design-locked.',
        ],
        defaults: {
          subtitle: 'Leadership',
          title: 'Our Team',
          body: 'Guided by experienced leadership dedicated to architectural discipline, execution clarity, and long-term trust.',
          ctaLabel: null,
          ctaHref: null,
          content: {
            members: [
              {
                id: 'team-1',
                name: 'Er. Pawan Mishra',
                designation: 'Founder & CEO, SKD Group',
                experience: 'Over 15 years',
                foundedSince: 'Founder of SKD Group since 2011',
                founderQuote:
                  'True real estate advisory begins with trust, clear titles, and infrastructure-led vision — empowering families and investors across Dholera SIR and YEIDA to build generational value.',
                photo: '/images/team/team-1.jpg',
                mediaId: null,
                biography:
                  'Er. Pawan Mishra is a real estate entrepreneur and investment consultant with over 15 years of experience. He founded SKD Group in 2011 and leads the organization with a focus on property advisory, strategic land opportunities, and infrastructure-led development across Dholera SIR and YEIDA.',
              },
              {
                id: 'team-3',
                name: 'Placeholder Name — Operations',
                designation: 'Head of Engineering & Delivery',
                photo: '/images/team/team-3.svg',
                mediaId: null,
                biography:
                  'Placeholder biography: Directing structural execution, quality assurance, and timely milestone delivery across all SKD Empire sites.',
              },
              {
                id: 'team-4',
                name: 'Placeholder Name — Advisory',
                designation: 'Head of Client Relations & Strategy',
                photo: '/images/team/team-4.svg',
                mediaId: null,
                biography:
                  'Placeholder biography: Guiding homeowner and investor relationships with clarity, responsiveness, and long-term stewardship.',
              },
            ],
          },
        },
      },
    ],
  },
  {
    pageKey: 'upcoming-projects',
    routePath: '/upcoming-projects',
    title: 'Upcoming Projects',
    pageType: 'UPCOMING_PROJECTS',
    sections: [
      {
        sectionKey: 'header',
        label: 'Page Header',
        sectionType: 'CTA_BANNER',
        sortOrder: 0,
        editableFields: ['subtitle', 'title', 'body'],
        lockedNotes: [
          'Upcoming & flagship project cards below the header are managed by the Projects module.',
        ],
        defaults: {
          subtitle: 'Featured Projects & Developments',
          title: 'Upcoming Projects',
          body: 'Discover our featured residential, plotted and commercial developments.',
          ctaLabel: null,
          ctaHref: null,
          content: null,
        },
      },
    ],
  },
  {
    pageKey: 'privacy-policy',
    routePath: '/privacy-policy',
    title: 'Privacy Policy',
    pageType: 'PRIVACY_POLICY',
    sections: [
      {
        sectionKey: 'legal_content',
        label: 'Privacy Policy Content',
        sectionType: 'LEGAL_DOCUMENT',
        sortOrder: 0,
        editableFields: ['subtitle', 'title', 'body', 'content'],
        lockedNotes: ['Legal page container, typography, and back link are design-locked.'],
        defaults: {
          subtitle: 'Legal',
          title: 'Privacy Policy',
          body: "SKD Empire uses the information you submit through enquiry forms to respond to your request and provide relevant project information. Enquiry details are sent only to the endpoint configured by the website operator; they are not stored in this website's cookie consent record.",
          ctaLabel: null,
          ctaHref: null,
          content: {
            blocks: [
              {
                heading: 'Data you provide',
                body: 'Enquiry forms may request your name, email address, mobile number, project interest, message, and explicit permission to be contacted. Please do not include sensitive personal information in free-text enquiry fields.',
              },
              {
                heading: 'Cookies and tracking',
                body: 'This website stores one first-party consent cookie to remember privacy choices for 180 days. Optional analytics and marketing categories are disabled by default.',
              },
              {
                heading: 'Your choices',
                body: 'You can accept, reject, or customize optional categories before browsing analytics or marketing features. Use Cookie Preferences in the footer to update or withdraw consent at any time.',
              },
            ],
          },
        },
      },
    ],
  },
  {
    pageKey: 'cookie-policy',
    routePath: '/cookie-policy',
    title: 'Cookie Policy',
    pageType: 'COOKIE_POLICY',
    sections: [
      {
        sectionKey: 'legal_content',
        label: 'Cookie Policy Content',
        sectionType: 'LEGAL_DOCUMENT',
        sortOrder: 0,
        editableFields: ['subtitle', 'title', 'body', 'content'],
        lockedNotes: ['Legal page container, typography, and cookie preferences button are design-locked.'],
        defaults: {
          subtitle: 'Legal',
          title: 'Cookie Policy',
          body: 'Cookie categories and consent choices used by SKD Empire.',
          ctaLabel: null,
          ctaHref: null,
          content: {
            blocks: [
              {
                heading: 'Essential',
                body: 'skd_cookie_consent is a first-party cookie used to remember your consent categories, consent version, timestamp, and expiry. It is set for 180 days and is not used to store enquiry form details.',
              },
              {
                heading: 'Analytics & Marketing',
                body: 'Optional analytics and marketing scripts remain disabled unless you explicitly grant consent through the cookie banner or footer preferences.',
              },
            ],
          },
        },
      },
    ],
  },
  {
    pageKey: 'terms',
    routePath: '/terms',
    title: 'Terms & Conditions',
    pageType: 'TERMS_AND_CONDITIONS',
    sections: [
      {
        sectionKey: 'legal_content',
        label: 'Terms & Conditions Content',
        sectionType: 'LEGAL_DOCUMENT',
        sortOrder: 0,
        editableFields: ['subtitle', 'title', 'body', 'content'],
        lockedNotes: ['Legal page container, typography, and back link are design-locked.'],
        defaults: {
          subtitle: 'Legal',
          title: 'Terms & Conditions',
          body: 'Placeholder content: This Terms & Conditions page is a structural placeholder for SKD Empire. All architectural visuals, project descriptions, and sample texts on this Phase 1 build are illustrative placeholders only.',
          ctaLabel: null,
          ctaHref: null,
          content: {
            blocks: [],
          },
        },
      },
    ],
  },
];
