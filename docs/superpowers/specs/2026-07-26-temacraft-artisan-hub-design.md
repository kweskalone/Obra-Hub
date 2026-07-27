# Obra Hub — Artisan Marketplace Design Spec

**Date:** 2026-07-26
**Author:** Kwesi Skalone (Level 300 IT, University of Cape Coast)
**Status:** Approved for implementation

---

## 1. Overview

Obra Hub is a portfolio-first artisan marketplace that connects skilled local artisans with people who need their work. Artisans get rich, culturally grounded personal pages — a mini-website that showcases their craft, their story, and their work. Clients browse and choose who to hire based on what they see, not a job posting.

*Obra* means "life" or "livelihood" in Twi — a name that speaks to what craft means to the people who practice it.

This is a deliberate departure from job-board competitors (e.g. ArtisanHub GH) where clients post requests and artisans respond. On Obra Hub, the artisan's work speaks first.

**Launch scope:** Tema, Ghana — with architecture designed to scale city-by-city across Ghana and beyond.
**Primary goal:** Build a trusted, locally-adopted platform by earning supply-side (artisan) confidence first, then growing the client base organically through discoverability and word of mouth.

---

## 2. Core Differentiators

- **Portfolio-first, not job-board** — artisans showcase craft; clients browse and choose
- **Cultural identity** — language, craft heritage, local terminology, and visual warmth baked in from day one
- **Mini personal website per artisan** — not a listing card, a full shareable profile with a unique URL
- **Assisted onboarding** — artisans with low tech literacy can request help from the admin team
- **User-centered design throughout** — every decision is evaluated through the lens of real artisan and client behaviour on the ground

---

## 3. System Architecture

### 3.1 Tech Stack

| Layer | Technology | Rationale |
|---|---|---|
| Frontend | Next.js (React) | SSR for SEO — artisan profiles indexed by Google |
| Backend | Node.js + Express | REST API, familiar stack, scalable |
| Database | PostgreSQL | Relational integrity for users, reviews, future bookings |
| Media storage | Cloudinary | Auto image optimisation, generous free tier |
| Frontend hosting | Vercel | Git-connected deploys, free tier |
| Backend hosting | Railway / Render | Simple Node deployment, free tiers available |

### 3.2 User Roles

| Role | Description |
|---|---|
| Artisan | Registers, builds profile, uploads work, manages their page |
| Client | Browses freely — no account required to view or contact |
| Admin | Vets registrations, assists onboarding, manages categories and featured slots |

### 3.3 High-Level Architecture

```
Client Browser
     │
     ▼
Next.js (Vercel) ──── SSR artisan profile pages (SEO-indexed)
     │
     ▼
Node.js / Express API (Railway)
     │
     ├── PostgreSQL (structured data)
     └── Cloudinary (artisan photos & videos)
```

---

## 4. Artisan Profile — The Core Product

Each artisan gets a unique, shareable URL:
`obrahub.com/artisans/[slug]` (e.g. `/artisans/kofi-mensah-carpentry`)

### 4.1 Profile Anatomy

**Hero Section**
- Full-width cover photo or short intro video
- Artisan name and craft title
- Location (city and neighbourhood)
- Availability badge: Open for Work / Currently Busy

**Bio & Story**
- Personal narrative — who they are, where they learned, what drives them
- Language toggle: English / Twi or Ga (artisan writes in their own voice)
- "Craft origin" field: family trade | apprenticeship | formal training | self-taught

**Portfolio Gallery**
- Photo and video grid of past work
- Each item has an optional short caption or story
- Organised by project or craft type

**Skills & Specialisations**
- Structured tags under a craft category
- Example: Woodwork → Furniture, Carving, Custom Builds, Finishing

**Pricing Range**
- Optional: "Starting from GH₵200"
- Shown as a range, not a fixed quote — sets expectations without committing

**Reviews & Ratings**
- Star rating (1–5) with written comment
- Left by clients after a completed job
- Displayed chronologically on the profile

**Contact Section**
- Phase 1: WhatsApp deep link (pre-fills message) + phone number
- Phase 2: In-app enquiry form → admin-mediated
- Phase 3: Direct booking with payment

**Share Button**
- WhatsApp share of the artisan's profile URL (critical distribution channel in Ghana)

---

## 5. Discovery & Browse Experience

### 5.1 Homepage
- Hero with culturally resonant tagline: *"Where craft meets livelihood."*
- Featured artisans carousel (admin-curated, rotates)
- Browse by craft category (visual icon tiles)
- Search bar (name, craft, skill keyword)

### 5.2 Browse / Explore Page
- Artisan card grid: cover photo, name, craft, location, star rating, availability badge
- Filters: craft category | city | neighbourhood | availability | pricing range
- Sort: highest rated | newest | most reviewed
- No account required

### 5.3 Search
- Full-text search across names, craft types, skills, and bio content
- Results return artisan cards, ranked by relevance then rating

### 5.4 Artisan Profile Page (Public)
- SSR-rendered for SEO — Google indexes "carpenter in Tema" → Obra Hub profile
- Share button prominent — WhatsApp forwarding is the expected growth vector

---

## 6. Artisan Onboarding & Admin

### 6.1 Artisan Registration Flow
1. Sign-up form: name, phone number (primary), email (optional), craft category, city, neighbourhood
2. Ghana phone number validation: format hint shown in real time
3. Account created in **Pending Review** state — not publicly visible
4. Artisan builds profile (can save draft and return)
5. Admin reviews and approves or returns with specific, actionable feedback
6. On approval: profile goes **Live** and is SEO-indexed

### 6.2 Assisted Onboarding
- During registration, artisan can flag: "I need help setting up my profile"
- Admin is notified and reaches out via WhatsApp to guide upload and setup
- Artisans who complete assisted onboarding produce higher-quality profiles

### 6.3 Minimum Viable Profile (for approval)
- At least one clear profile photo
- At least 2 portfolio images
- Craft category selected
- Location (city and neighbourhood) specified
- Bio written (even a short one)

### 6.4 Admin Panel Capabilities
- View pending / live / rejected artisan registrations
- Approve or reject with reason
- Edit / assist on any artisan profile
- Manage craft categories
- Manage featured artisan slots on homepage
- View platform analytics: signups, live profiles, contact events

---

## 7. Data Model

### users
| Column | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| phone | VARCHAR | Primary identifier |
| email | VARCHAR | Optional |
| password_hash | VARCHAR | |
| role | ENUM | artisan, admin |
| created_at | TIMESTAMP | |

### artisan_profiles
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| user_id | UUID | FK → users |
| display_name | VARCHAR | |
| slug | VARCHAR | Unique URL segment |
| bio | TEXT | |
| craft_origin | ENUM | family, apprenticeship, formal, self-taught |
| availability_status | ENUM | open, busy |
| pricing_min | INTEGER | GHS, optional |
| pricing_max | INTEGER | GHS, optional |
| cover_image_url | VARCHAR | Cloudinary URL |
| intro_video_url | VARCHAR | Cloudinary URL, optional |
| city | VARCHAR | e.g. "Tema" — enables multi-city filtering |
| neighbourhood | VARCHAR | e.g. "Community 5" |
| is_approved | BOOLEAN | |
| featured | BOOLEAN | Admin-set |

### craft_categories
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| name | VARCHAR | e.g. "Carpentry", "Kente Weaving" |
| icon_url | VARCHAR | |

### artisan_crafts
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| artisan_id | UUID | FK → artisan_profiles |
| category_id | UUID | FK → craft_categories |
| specializations | TEXT[] | Array of skill tags |

### portfolio_items
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| artisan_id | UUID | FK → artisan_profiles |
| media_url | VARCHAR | Cloudinary URL |
| media_type | ENUM | image, video |
| caption | TEXT | Optional |
| created_at | TIMESTAMP | |

### reviews
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| artisan_id | UUID | FK → artisan_profiles |
| reviewer_name | VARCHAR | |
| rating | INTEGER | 1–5 |
| comment | TEXT | |
| created_at | TIMESTAMP | |

### contact_events
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| artisan_id | UUID | FK → artisan_profiles |
| contact_method | ENUM | whatsapp, phone |
| timestamp | TIMESTAMP | |

### onboarding_requests
| Column | Type | Notes |
|---|---|---|
| id | UUID | |
| artisan_id | UUID | FK → artisan_profiles |
| status | ENUM | pending, in_progress, done |
| admin_notes | TEXT | |

---

## 8. HCI Principles — Applied Throughout

User-centered design is not a feature layer — it is the foundation every component is built on.

### Visibility of System Status
- Availability badge on every artisan card and profile
- Artisan onboarding progress bar ("Your profile is 60% complete — add 2 more photos to qualify")
- Approval status clearly communicated at every stage, never left ambiguous

### Match Between System and the Real World
- Labels use local vocabulary: "My Work" not "Portfolio"; "Artisan" not "Service Provider"
- Craft categories use locally recognised names (e.g. "Kente Weaving", "Bead Work")
- Twi / Ga language toggle for artisan bios — artisans write in their own voice

### Error Prevention Over Error Messages
- Ghana phone number format hint shown in real time during registration
- Image upload warns about file size before the upload attempt fails
- Admin rejections include specific, actionable steps to fix — never just "rejected"
- Draft saving throughout profile creation — artisans never lose work

### Recognition Over Recall
- Browse page uses visual craft category tiles — tap what you see, not type what you remember
- Persistent floating contact button on artisan profile — always reachable without scrolling
- Admin panel uses colour-coded status indicators: Pending (yellow), Live (green), Rejected (red)

### Flexibility and Efficiency of Use
- Clients need zero account to browse and contact — minimum friction for casual visitors
- WhatsApp deep link pre-fills a message: "Hi, I found you on Obra Hub and I'd like to discuss a job"
- Artisans can save draft profiles and return — no forced one-sitting completion
- Admin can bulk-approve multiple pending profiles

### Aesthetic and Minimalist Design
- Mobile-first layout — large photos, minimal text clutter, thumb-reachable actions
- Cultural warmth: earthy tones, craft-inspired visual language, not sterile corporate UI
- Each screen surfaces only what is needed for the current task — no unnecessary options

### Accessibility
- Large tap targets throughout (minimum 48×48px) — accounts for artisans using older phones
- High contrast text on all backgrounds
- Alt text on all portfolio images for screen readers
- Offline-friendly: profile pages cache key content for low-connectivity situations

---

## 9. Phased Hiring Flow

| Phase | Hiring Mechanism | Trigger |
|---|---|---|
| 1 (MVP) | WhatsApp deep link + phone number on profile | Launch |
| 2 | In-app enquiry form — client sends message, artisan responds | After user growth validated |
| 3 | Direct booking — client picks time, artisan confirms, in-app payment | After Phase 2 adoption |

Each phase is additive — no prior phase is removed when the next is introduced.

---

## 10. Requirements

### Functional Requirements (MVP)
- Artisan registration with phone as primary identifier
- Draft profile creation with save-and-return
- Admin approval/rejection workflow with guided feedback
- Assisted onboarding request flag
- Public artisan profile page (SSR, SEO-indexed, unique URL)
- Portfolio image and video upload via Cloudinary
- Craft category and specialisation tagging
- Availability status toggle
- Browse page with filters and sort
- Full-text search
- WhatsApp share button on profile
- WhatsApp / phone contact link on profile
- Contact event logging (analytics)
- Review and rating submission
- Admin panel: registrations, categories, featured slots, analytics
- Language toggle (English / Twi or Ga) for artisan bio
- Mobile-first responsive UI

### Non-Functional Requirements
- SSR on artisan profile pages for Google indexability
- Image auto-optimisation via Cloudinary (fast load on mobile data)
- Page load under 3 seconds on a 3G connection for profile pages
- Ghana phone number validation
- JWT-based authentication with secure token storage
- No client account required for browse or contact
- Admin panel access restricted to admin role only
- Graceful degradation — core browse and profile view works without JavaScript

### Out of Scope (MVP)
- In-app messaging (Phase 2)
- Payment processing (Phase 3)
- Client accounts
- Artisan analytics dashboard
- Push notifications
- Multi-city UI (architecture supports it via `city` field; browse defaults to Tema at launch)

---

## 11. Scaling Considerations

The data model includes a `city` field on `artisan_profiles` from day one. Expanding beyond Tema requires:
- Adding city-based filters and a city selector to the browse page
- Seeding craft categories relevant to each new city
- Adjusting the language/tone layer per region as cultural context changes

No structural database migration is required to go multi-city.

---

## 12. Decisions & Deferred Items

- **Language toggle:** Deferred — not in MVP scope. Bio will be written in whatever language the artisan chooses; toggle feature added in a later release.
- **Moderation policy:** Beyond the minimum viable profile checklist, specific rejection criteria to be defined during admin onboarding phase.
- **Pricing:** Free to list at launch. No paid tier in MVP.
