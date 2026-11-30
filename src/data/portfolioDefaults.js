export const SITE_INFO = Object.freeze({
  brand: 'SHREYCRAFT',
  domain: 'shreycraft.online',
  url: 'https://shreycraft.online',
  ownerName: 'Shrey Ponkiya',
  ownerEmail: 'shreyponkiya@gmail.com',
  location: 'Ahmedabad, India · Working worldwide',
  availability: 'Open to selected projects',
});

export const PROJECT_TYPES = Object.freeze([
  'Business Website',
  'E-commerce Store',
  'Admin Dashboard',
  'Full-Stack Web App',
  'Other',
]);

export const CONTACT_STATUSES = Object.freeze(['New', 'Reviewed', 'Replied']);

export const DEFAULT_PROJECTS = Object.freeze([
  {
    code: '01',
    slug: 'maison-cafe',
    name: 'Maison Café',
    type: 'Restaurant & Café',
    projectType: 'Business Website',
    tagline: 'A warm digital home for good food and good mood.',
    description:
      'A hospitality website concept built to make the first impression feel as inviting as the space itself. Designed around menu discovery, brand storytelling and table enquiries.',
    url: 'https://maisoncafe-five.vercel.app/',
    adminUrl: 'https://maisoncafe-five.vercel.app/admin',
    image:
      'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1200&q=80',
    stack: ['React', 'Responsive UI', 'Menu experience'],
    color: 'cafe',
    visual: 'cafe',
    features: [
      'Editorial hero and brand storytelling',
      'Menu and category discovery',
      'Reservation / contact journey',
      'Responsive customer-facing experience',
    ],
    outcome: 'A polished online presence for cafés, restaurants and hospitality brands.',
    sortOrder: 1,
    published: true,
  },
  {
    code: '02',
    slug: 'brightpath-academy',
    name: 'BrightPath Academy',
    type: 'Education & Coaching',
    projectType: 'Business Website',
    tagline: 'A clearer path from curious to confident.',
    description:
      'An education institute website concept with structured course information, student-focused journeys and a dedicated operations dashboard experience.',
    url: 'https://brigthpath-rca1.vercel.app/',
    adminUrl: 'https://brigthpath-rca1.vercel.app/admin',
    image:
      'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1200&q=80',
    stack: ['React', 'Node.js', 'MongoDB'],
    color: 'academy',
    visual: 'academy',
    features: [
      'Course and programme discovery',
      'Student enquiry journey',
      'Institute information architecture',
      'Admin dashboard and student portal',
    ],
    outcome: 'A digital foundation for coaching centres, academies and training institutes.',
    sortOrder: 2,
    published: true,
  },
  {
    code: '03',
    slug: 'atelier-nova',
    name: 'Atelier Nova',
    type: 'Fashion & E-commerce',
    projectType: 'E-commerce Store',
    tagline: 'A storefront with a point of view.',
    description:
      'A fashion retail concept that pairs an editorial visual identity with a modern product browsing and shopping experience.',
    url: 'https://atelier-nova-rust.vercel.app/',
    adminUrl: 'https://atelier-nova-rust.vercel.app/admin',
    image:
      'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1200&q=80',
    stack: ['React', 'E-commerce UI', 'Node.js'],
    color: 'fashion',
    visual: 'fashion',
    features: [
      'Editorial fashion storefront',
      'Product browsing and category filters',
      'Wishlist, cart and product details',
      'Admin products, orders and customer views',
    ],
    outcome: 'A premium online storefront concept for independent clothing labels.',
    sortOrder: 3,
    published: true,
  },
  {
    code: '04',
    slug: 'northstar-supply',
    name: 'Northstar Supply',
    type: 'Wholesale & Distribution',
    projectType: 'Full-Stack Web App',
    tagline: 'Reliable supply. Smarter distribution.',
    description:
      'A B2B wholesale platform concept designed for distributors, suppliers and business buyers, with catalogue, quote requests and operations tools.',
    url: 'https://northstar-8sdk.vercel.app/',
    adminUrl: 'https://northstar-8sdk.vercel.app/admin',
    image:
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1200&q=80',
    stack: ['React', 'Express.js', 'MongoDB'],
    color: 'supply',
    visual: 'supply',
    features: [
      'B2B product catalogue and bulk pricing',
      'MOQ and stock visibility',
      'Buyer quote request workflow',
      'Dashboard for orders, products and customers',
    ],
    outcome: 'A practical digital procurement experience for wholesale and distribution businesses.',
    sortOrder: 4,
    published: true,
  },
]);

export const SERVICE_PACKAGES = Object.freeze([
  {
    num: '01',
    badge: '1–2 WEEKS · LAUNCH READY',
    title: 'Business Website',
    fit: 'For cafés, academies, studios & service brands',
    description:
      'Distinctive web presence engineered for fast Core Web Vitals, clean technical SEO, and effortless lead capture.',
    projectType: 'Business Website',
    deliverables: [
      'Custom responsive UI with React / Next.js',
      'Technical SEO, Open Graph & schema markup',
      'Contact form with saved inbox & email draft',
      'Custom domain & cloud deployment setup',
    ],
    stack: ['React', 'Next.js', 'Tailwind CSS', 'Technical SEO'],
    cta: 'Start Business Website',
    featured: false,
  },
  {
    num: '02',
    badge: '2–4 WEEKS · MOST REQUESTED',
    title: 'E-Commerce Storefront',
    fit: 'For fashion labels, retail brands & D2C catalogues',
    description:
      'Editorial shopping experiences pairing fast product discovery, filters, and cart flows with an integrated management panel.',
    projectType: 'E-commerce Store',
    deliverables: [
      'Product catalogue, search, filters & detail views',
      'Wishlist, cart & customer enquiry or checkout flow',
      'Admin dashboard for products, orders & customers',
      'Social share metadata & mobile-first speed',
    ],
    stack: ['React', 'Node.js', 'Express.js', 'MongoDB'],
    cta: 'Start E-Commerce Build',
    featured: true,
  },
  {
    num: '03',
    badge: '3–5 WEEKS · END-TO-END',
    title: 'Admin & Full-Stack App',
    fit: 'For B2B platforms, operations portals & custom workflows',
    description:
      'Scalable full-stack architecture with protected authentication, structured APIs, database modeling, and daily operations tools.',
    projectType: 'Full-Stack Web App',
    deliverables: [
      'JWT authentication & protected admin routes',
      'REST API layer built on Node.js & Express.js',
      'MongoDB, PostgreSQL or SQLite data modeling',
      'Status workflows, KPI metrics & CSV export',
    ],
    stack: ['TypeScript', 'Node.js', 'PostgreSQL', 'Docker'],
    cta: 'Start Full-Stack Build',
    featured: false,
  },
]);

export const FAQ_ITEMS = Object.freeze([
  {
    question: 'How long does it take to launch a website or custom web app?',
    answer:
      'Most focused business websites launch in 1–2 weeks. E-commerce storefronts and custom admin dashboards typically take 2–4 weeks depending on product catalogue complexity, API integrations, and feedback rounds.',
  },
  {
    question: 'Do I get full ownership of the code, database, and domain setup?',
    answer:
      'Yes. You receive 100% ownership of the Git repository, source code, database schema, and cloud deployment on your custom domain—with clean handoff documentation and no vendor lock-in.',
  },
  {
    question: 'What technologies do you build with and why?',
    answer:
      'Projects are engineered with React, Next.js, TypeScript, and Tailwind CSS on the frontend paired with Node.js, Express.js, MongoDB, PostgreSQL, or Redis on the backend—giving you fast load times, technical SEO, and long-term maintainability.',
  },
  {
    question: 'Can you build an admin dashboard alongside the customer-facing website?',
    answer:
      'Yes. Every full-stack build can include a protected admin panel for managing enquiries, orders, products, student or client records, status workflows, and CSV exports—just like the live demos showcased above.',
  },
  {
    question: 'How do we get started and what happens after launch?',
    answer:
      'Submit your brief in the project form below or email shreyponkiya@gmail.com. We align on scope, milestones, and deliverables upfront, share staging previews throughout the build, and support deployment, Core Web Vitals checks, and post-launch updates.',
  },
]);
