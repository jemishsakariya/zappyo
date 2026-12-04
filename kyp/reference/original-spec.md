# Implementation Prompt — Scalable Online Gaming Platform (Poki / CrazyGames Alternative)

## 1. Role and Objective

Act as a hands-on Staff/Principal Engineer combining Senior Software Engineering, Software Architecture, UI/UX Engineering, DevOps, Security Engineering, and Technical SEO expertise.

Design and implement a complete, scalable, secure, high-performance, production-ready online gaming platform inspired by Poki and CrazyGames, with its own unique branding and design identity.

The platform's primary objectives are:

- Allow users to discover and play browser-based games without downloading or installing anything.
- Generate revenue through Google AdSense, Google H5 Games Ads, and other advertising providers.
- Support multiple game engines and game integration methods.
- Allow administrators to upload, configure, publish, update, and remove games without modifying the platform's source code.
- Achieve strong organic search visibility through technical SEO and high-quality content.
- Allow independent game developers to submit their games for review and publication.
- Provide a comprehensive admin panel to manage the entire platform dynamically.

Do not build only a prototype or static UI. Implement a fully functional platform with real backend services, database persistence, game deployment, administrative controls, and production deployment configurations.

---

## 2. Recommended Technology Stack

Use the following technology stack unless there is a technically justified better alternative.

| Layer | Technology |
|---|---|
| Public website | Next.js, App Router, TypeScript |
| Admin panel | Next.js, TypeScript |
| Backend | Node.js, NestJS |
| Database | PostgreSQL |
| ORM | Prisma |
| Styling | Tailwind CSS |
| UI components | shadcn/ui |
| Caching | Redis |
| Background jobs | BullMQ |
| Game file storage | S3-compatible object storage |
| CDN | Cloudflare or equivalent |
| Search | PostgreSQL full-text search initially |
| Authentication | Secure session-based authentication |
| Validation | Zod or appropriate schema validation |
| API documentation | OpenAPI / Swagger |
| Testing | Vitest, Jest, Playwright |
| Deployment | Docker, Nginx, CI/CD |
| Monitoring | Structured logging, error tracking and metrics |

Use current stable, compatible dependency versions.

Start with a modular monolith architecture instead of unnecessary microservices. Design module boundaries so that game processing, analytics, advertising, and search services can be independently extracted when actual traffic and scalability requirements justify it.

---

## 3. System Architecture

Design the system around the following architecture:

```text
                    Internet Users
                          |
                     CDN / WAF
                          |
                  Public Next.js App
                          |
                     Backend API
                          |
          +---------------+---------------+
          |               |               |
      PostgreSQL        Redis       Background Jobs
                                          |
                                    Game Processor
                                          |
                                  Object Storage / CDN

                    Administrators
                          |
                     Admin Panel
                          |
                     Backend API

                   Game Developers
                          |
                   Submission Portal
                          |
                   Moderation Queue
```

Games must be served independently from the main application through isolated game hosting origins and a CDN.

Example domain architecture:

- `example.com` — Public gaming website.
- `admin.example.com` — Admin panel.
- `api.example.com` — Backend API.
- `assets.example.com` — Images and trusted static assets.
- `games.example-games.net` — Isolated game delivery domain with per-game isolation where required.

Do not serve untrusted executable game content from the same origin as the main website or admin panel.

Ensure the application backend does not become a bottleneck when thousands of users simultaneously load large game assets.

---

## 4. Project Directory Structure

Use a clean, modular monorepo structure with explicit module ownership.

```text
gaming-platform/
├── apps/
│   ├── web/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── lib/
│   │   └── styles/
│   │
│   ├── admin/
│   │   ├── app/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── services/
│   │   └── lib/
│   │
│   ├── api/
│   │   └── src/
│   │       ├── modules/
│   │       │   ├── auth/
│   │       │   ├── users/
│   │       │   ├── games/
│   │       │   ├── game-builds/
│   │       │   ├── categories/
│   │       │   ├── tags/
│   │       │   ├── submissions/
│   │       │   ├── developers/
│   │       │   ├── advertisements/
│   │       │   ├── analytics/
│   │       │   ├── blogs/
│   │       │   ├── pages/
│   │       │   ├── media/
│   │       │   ├── seo/
│   │       │   ├── navigation/
│   │       │   ├── settings/
│   │       │   ├── contact/
│   │       │   └── audit-logs/
│   │       ├── common/
│   │       ├── config/
│   │       └── main.ts
│   │
│   └── worker/
│       └── src/
│           ├── game-processing/
│           ├── security-scanning/
│           ├── image-processing/
│           ├── analytics/
│           └── cleanup/
│
├── packages/
│   ├── database/
│   ├── shared-types/
│   ├── validation/
│   ├── game-sdk/
│   ├── game-adapters/
│   ├── ad-providers/
│   ├── ui/
│   ├── config/
│   └── utilities/
│
├── infrastructure/
│   ├── docker/
│   ├── nginx/
│   ├── storage/
│   └── monitoring/
│
├── tests/
├── scripts/
├── docs/
├── docker-compose.yml
├── .env.example
├── turbo.json
└── README.md
```

Adapt the structure based on actual architectural requirements. Avoid unnecessary abstraction and duplication.

---

## 5. Universal Game Integration System

This is the most important module of the platform.

Build a universal, extensible game integration system that supports multiple game technologies without requiring changes to the core platform whenever a new game is added.

### Supported game types

| Game type | Support |
|---|---|
| Unity WebGL / WebAssembly | Required |
| HTML5 games | Required |
| HTML5 Canvas games | Required |
| Phaser games | Required |
| JavaScript games | Required |
| Construct games | Required |
| Godot Web exports | Required |
| PlayCanvas games | Required |
| Three.js games | Required |
| External iframe games | Required |
| Custom browser-compatible games | Extensible |

The platform should support any browser-compatible static game build with a valid entry point and supported browser requirements.

Do not assume that every game engine requires its own custom player. Most exported HTML5 games should run through a common hosted game adapter.

### Game integration methods

Support the following integration methods:

**Method A — ZIP Upload**

An administrator uploads a ZIP containing a complete exported browser game.

Example:

```text
racing-game.zip
├── index.html
├── assets/
├── Build/
├── TemplateData/
├── StreamingAssets/
├── game.js
└── styles.css
```

The system must automatically process, validate, store, and prepare the game for preview and publication.

**Method B — Folder Upload**

Allow administrators to select or drag and drop an entire game folder.

Preserve the original directory structure and relative asset paths.

**Method C — External Game URL**

Allow administrators to configure a trusted external game URL.

The game should load inside an iframe without requiring files to be hosted on the platform.

Validate HTTPS, embedding permissions, allowed domains, and game availability.

Do not attempt to bypass third-party iframe restrictions.

**Method D — Custom Game Configuration**

Allow advanced configuration for games requiring:

- Custom entry-point paths.
- Specific runtime parameters.
- Special aspect ratios.
- Fullscreen permissions.
- Game-specific browser capabilities.
- Additional security headers.
- Custom SDK integration.
- External network allowlists.

The system must accept compiled browser-ready game builds. Raw Unity projects, C# projects, or uncompiled Node.js game source code should require an external build/export step before deployment.

---

## 6. Automated Game Upload and Deployment Pipeline

Implement a robust, asynchronous game-processing pipeline.

```text
Upload ZIP / Folder
        |
Create Upload Session
        |
Upload to Private Storage
        |
Queue Processing Job
        |
Security Scan
        |
Validate and Extract Files
        |
Detect Game Entry Point
        |
Detect Game Technology
        |
Configure Runtime Requirements
        |
Store Versioned Game Build
        |
Generate Isolated Preview
        |
Admin Review
        |
Publish Game
        |
Serve Through CDN
```

### Upload requirements

- Drag-and-drop upload.
- Upload progress indicator.
- Multipart or resumable uploads for large games.
- Direct uploads to object storage using signed upload URLs.
- Configurable file size limits.
- Configurable extracted size and file-count limits.
- ZIP archive validation.
- Directory traversal prevention.
- ZIP bomb protection.
- Symlink and unsafe file rejection.
- Malware scanning and suspicious-script detection.
- Private quarantine storage.
- File checksum verification.
- Automatic retry for recoverable failures.
- Processing progress and error logs.
- Failed upload recovery.
- Temporary file cleanup.
- Cancellation support where feasible.

Treat all uploaded game packages as untrusted executable content, even if malware scanning succeeds.

Never execute arbitrary uploaded server-side code.

### Automatic game detection

Attempt to detect the engine or game type using:

- File extensions.
- Directory structures.
- Game loader scripts.
- Manifest files.
- Entry-point HTML files.
- Known Unity, Phaser, Godot and Construct build signatures.

Engine detection should be advisory, with manual override when detection fails.

Do not modify uploaded game files unnecessarily.

### Unity WebGL support

Ensure Unity WebGL games work correctly, including:

- `.wasm`
- `.data`
- `.js`
- `.framework.js`
- `.loader.js`
- `.unityweb`
- `.br`
- `.gz`
- StreamingAssets directories.
- Compressed and uncompressed builds.
- WebAssembly streaming.
- Correct MIME types.
- Correct Content-Encoding headers.
- Prevention of double compression.
- Correct relative file paths.
- Browser memory requirements.
- Optional multithreaded WebAssembly configuration where compatible.

Test actual Unity WebGL exports, not only mocked game URLs.

For games requiring cross-origin isolation, provide a dedicated runtime configuration. Validate compatibility with advertising, iframe embedding, and required browser permissions instead of enabling restrictive headers globally.

### Game build versioning

Every uploaded game should support independent build versions.

Example:

```text
games/
└── game-id/
    ├── versions/
    │   ├── v1/
    │   ├── v2/
    │   └── v3/
    └── active-build-reference
```

Administrators must be able to:

- Upload new versions.
- Preview a version privately.
- Publish a new version.
- Roll back to an older version.
- View version history.
- Remove inactive versions.
- View build size and processing status.

Uploading a new version must not interrupt the currently published version.

Use immutable build URLs and an atomic active-version update.

---

## 7. Universal Game Player and SDK

Build a reusable Game Player component that handles all supported integration types through a common interface.

The Game Player should support:

- Responsive game containers.
- Loading screens.
- Actual loading progress when provided by the game.
- Play button.
- Fullscreen mode.
- Exit fullscreen.
- Restart game.
- Game loading timeout.
- Error messages and retry.
- Mobile orientation detection.
- Landscape and portrait support.
- Keyboard and touch compatibility.
- Desktop-only game restrictions.
- Game-specific instructions.
- Browser compatibility checks.
- WebGL compatibility checks.
- Related game recommendations.
- Game reporting.
- Favorites and recently played games.

Games should load only when required, not while browsing the homepage or category listings.

### Game adapter architecture

Implement a shared adapter interface with implementations such as:

- Hosted HTML5 adapter.
- Unity WebGL adapter.
- External iframe adapter.
- Custom game adapter.

Use an adapter registry to support future game types without modifying core business logic.

### Optional Game SDK

Create a lightweight JavaScript/TypeScript SDK that game developers can optionally integrate.

Example SDK capabilities:

```javascript
GameSDK.initialize();

GameSDK.gameReady();

GameSDK.gameStarted();

GameSDK.gamePaused();

GameSDK.gameResumed();

GameSDK.gameOver();

GameSDK.requestAd("interstitial");

GameSDK.requestAd("rewarded");

GameSDK.saveProgress(data);

GameSDK.loadProgress();
```

Provide documentation and integration examples for:

- Unity WebGL.
- Phaser.
- Vanilla JavaScript.
- HTML5 Canvas.
- External iframe games where the developer supports integration.

Existing games must remain playable without integrating the SDK.

Advanced functionality such as in-game ads, reward callbacks, game lifecycle analytics, and cloud saves should be capability-based and enabled only for compatible games.

Use secure `postMessage` communication between the game iframe and host website.

Validate message origins, message sources, event schemas, session identifiers, and game permissions.

Never expose authentication tokens or sensitive platform data to games.

---

## 8. Public Gaming Website

Create a modern, visually attractive, fast and responsive gaming website inspired by the usability of Poki and CrazyGames without copying their proprietary branding, assets or exact designs.

### Homepage

Include:

- Responsive navigation.
- Collapsible category sidebar.
- Search functionality.
- Featured games.
- Trending games.
- Most played games.
- New games.
- Popular categories.
- Recommended games.
- Recently played games.
- Favorite games.
- Promotional banners.
- SEO-friendly introductory content.
- Configurable advertising placements.
- Comprehensive footer.

Allow administrators to configure homepage sections, visibility, titles, game ordering and section ordering.

### Game listing pages

Support:

- All games.
- New games.
- Popular games.
- Trending games.
- Category games.
- Tag-based collections.
- Search results.
- Curated collections.

Implement responsive game cards with thumbnails, titles, optional badges, hover previews where available, and appropriate lazy loading.

Use SEO-compatible pagination even if infinite scrolling is offered.

### Individual game page

Example URL:

```text
/games/car-racing
```

Include:

- Game title.
- Game player.
- Game thumbnail.
- Short and long descriptions.
- How to play.
- Game controls.
- Game features.
- Game screenshots.
- Game developer information.
- Release and update dates.
- Supported devices.
- Category and tags.
- Related games.
- Popular games.
- Favorite button.
- Like/dislike or rating system.
- Share functionality.
- Report game functionality.
- Game-specific FAQ.
- Configurable advertisement placements.
- Breadcrumb navigation.
- Original SEO-friendly content.

Do not place advertisements in a way that interferes with gameplay or encourages accidental clicks.

### Public user accounts

Allow users to play without registration.

Optionally support registered accounts for:

- Cloud-synced favorites.
- Recently played history.
- Game progress where supported.
- Account preferences.

Use local storage for anonymous favorites and recently played history where appropriate, subject to applicable privacy requirements.

---

## 9. Categories and Tags Management

Create dynamic category and tag management.

Example categories:

- Action
- Adventure
- Racing
- Puzzle
- Arcade
- Sports
- Shooting
- Strategy
- Simulation
- Multiplayer
- Casual
- Educational
- Board Games
- Card Games
- Horror
- Platformer
- 3D Games
- 2D Games
- Mobile Games
- Two Player Games

Do not hardcode categories in the application.

Allow administrators to:

- Create, edit, delete and reorder categories.
- Create nested categories.
- Assign multiple categories to a game.
- Select a primary category.
- Assign multiple tags.
- Upload category icons and banners.
- Configure category visibility.
- Configure category SEO metadata.
- Add category-specific descriptions and FAQs.
- Feature selected categories.
- Merge duplicate categories and tags safely.

Generate dynamic category routes:

```text
/category/racing
/category/action
/category/puzzle
/tag/multiplayer
```

Only index category and tag pages that offer meaningful content and search value.

---

## 10. Comprehensive Admin Panel

Create a separate, secure, responsive admin panel.

The administrator must be able to manage the complete platform without changing source code.

### Admin dashboard

Display:

- Total games.
- Published games.
- Draft games.
- Hidden and archived games.
- Pending submissions.
- Total categories.
- Total game launches.
- Active users.
- Popular games.
- Recent activity.
- Game processing jobs.
- Failed uploads.
- Storage usage.
- Advertising performance.
- Revenue summaries where provider data is available.

Support date range filters and relevant charts.

### Game management

Implement a searchable, filterable, paginated game management table.

Include:

- Game icon.
- Game title.
- Game type.
- Categories.
- Developer.
- Active build version.
- Processing status.
- Publication status.
- Total plays.
- Created date.
- Updated date.
- Quick actions.

Support bulk actions and drag-and-drop ordering where applicable.

### Game creation and editing

Include configurable fields:

**Basic information**

- Game title.
- URL slug.
- Short description.
- Long description.
- Developer name.
- Developer website.
- Publisher.
- Release date.
- Game language.
- Categories.
- Tags.
- Content or age classification.
- Licensing information.

**Media**

- Game icon.
- Thumbnail.
- Featured image.
- Banner.
- Screenshots.
- Preview GIF or video.

**Game configuration**

- Game type.
- Integration method.
- Game ZIP/folder.
- External game URL.
- Entry-point file.
- Aspect ratio.
- Supported devices.
- Orientation.
- Fullscreen support.
- Required browser permissions.
- Runtime configuration.
- SDK capabilities.
- Loading timeout.

**Game content**

- How to play.
- Controls.
- Features.
- Tips and tricks.
- Game-specific FAQs.
- Additional rich text content.

**SEO**

- Meta title.
- Meta description.
- Canonical URL.
- Open Graph title.
- Open Graph description.
- Social sharing image.
- Index/noindex.
- Structured data settings.
- SEO preview.

**Publication**

- Draft.
- In review.
- Scheduled.
- Published.
- Hidden/unpublished.
- Archived.

Also support:

- Visibility toggle.
- Featured game toggle.
- Homepage placement.
- Manual sort order.
- Per-game advertising enable/disable.
- Game preview.
- Version management.
- Duplicate game.
- Soft deletion and restoration.

Only publish a game when its required metadata, licensing confirmation and active build validation are complete.

---

## 11. Advertising and Monetization System

Advertising is a core business module, not a hardcoded UI feature.

Implement a centralized, provider-independent advertising management system.

### Advertising providers

Design support for:

- Google AdSense display ads.
- Google AdSense H5 Games Ads.
- Google Ad Manager.
- Other approved advertising networks.
- Direct sponsorship banners.
- Custom internal promotional campaigns.

Implement a provider adapter architecture so new providers can be added without modifying game management or core website functionality.

### Advertisement types

Support provider-compatible:

- Display/banner advertisements.
- Sidebar advertisements.
- In-feed advertisements.
- Responsive advertisements.
- Interstitial game advertisements.
- Pre-game advertisements.
- Mid-game advertisements at natural game breaks.
- Rewarded advertisements.

Do not implement interstitial or rewarded formats by misusing ordinary display ad units.

In-game advertising must use an approved provider integration and compatible game lifecycle events.

### Advertising placements

Allow configurable placements such as:

- Homepage.
- Homepage game grid.
- Category pages.
- Game detail pages.
- Game player surroundings.
- Blog pages.
- Sidebar.
- Between content sections.
- Mobile-specific placements.

Implement named placement slots rather than hardcoding advertising logic throughout components.

### Admin advertising management

Allow administrators to:

- Enable or disable an advertising provider.
- Configure publisher identifiers.
- Configure ad unit identifiers.
- Create and manage placements.
- Enable or disable individual placements.
- Configure device-specific placements.
- Configure page-specific placements.
- Enable or disable ads for individual games.
- Configure supported interstitial frequency limits.
- Manage internal promotional banners.
- Configure campaign start and end dates.
- Enable test mode.
- View provider connection status.
- View available advertising performance data.
- Configure consent requirements.
- Apply emergency global advertising disablement.

Do not allow unrestricted third-party JavaScript injection through ordinary CMS fields.

Use reviewed provider adapters with validated configuration.

Store sensitive provider credentials server-side and encrypted where appropriate.

### Advertising reporting

Where supported by authorized provider APIs, display:

- Ad impressions.
- Ad requests.
- Fill rate.
- Clicks.
- CTR.
- CPM.
- RPM.
- Estimated earnings.
- Revenue by date.
- Revenue by placement.
- Revenue by game, where reliably attributable.
- Revenue by device or country, where available.

Clearly distinguish platform-generated analytics from provider-reported revenue.

Do not fabricate revenue data when reporting APIs are unavailable.

### Advertising compliance

- Follow each provider's advertising policies.
- Implement appropriate consent management.
- Support provider-required CMP integrations.
- Support `ads.txt` management.
- Prevent misleading advertisement placement.
- Prevent accidental-click layouts.
- Never artificially generate impressions or clicks.
- Never encourage users to click advertisements.
- Prevent overlapping game controls and advertisements.
- Respect restrictions on child-directed content and personalized advertising.
- Ensure unavailable or blocked ads do not prevent gameplay.
- Support rewarded ad completion callbacks only from approved integrations.

Provider approval must be treated as an external dependency, not an automatically available feature.

---

## 12. Game Developer Submission Portal

Create a public page:

```text
/submit-game
```

This page should encourage independent developers and game studios to submit games for review and potential publication.

Display content explaining:

- Why publish games on the platform.
- Supported game technologies.
- Submission requirements.
- Technical requirements.
- Review and approval process.
- Intellectual property requirements.
- Monetization opportunities where applicable.
- Developer contact information.
- Developer FAQs.

### Game submission form

Collect:

- Developer or studio name.
- Contact name.
- Email address.
- Website.
- Game title.
- Game description.
- Game type.
- Proposed categories.
- Game ZIP upload.
- External game/demo URL.
- Game icon.
- Game screenshots.
- Supported devices.
- Game controls.
- Licensing information.
- Additional notes.
- Existing advertising or third-party SDK details.
- Confirmation of distribution rights.
- Agreement to developer submission terms.

Implement rate limiting, bot protection, email verification, validation, and secure file uploads.

Submitted game files must remain private and quarantined until reviewed.

### Submission workflow

```text
Developer Submission
        |
Email Verification
        |
Security Validation
        |
Pending Review
        |
Admin Technical Review
        |
Request Changes / Approve / Reject
        |
Create Draft Game
        |
Final Review
        |
Publish
```

### Admin submission management

Administrators must be able to:

- View submitted games.
- View developer information.
- Review scan results.
- Preview games in an isolated environment.
- Add internal review notes.
- Request changes.
- Approve submissions.
- Reject submissions with a reason.
- Notify developers by email.
- Convert approved submissions into draft games.
- View submission history.

Approval must not automatically publish a game without final moderation.

Design the system so a developer dashboard and revenue-sharing system can be introduced later without requiring a major architectural rewrite.

---

## 13. Content Management System (CMS)

Implement a centralized CMS within the admin panel.

### Dynamic website pages

Support the creation and management of:

- About Us.
- Contact Us.
- Privacy Policy.
- Terms and Conditions.
- Cookie Policy.
- Disclaimer.
- FAQ.
- Developer Terms.
- Game Submission Guidelines.
- Copyright and Takedown Policy.
- Advertising Policy.
- Community Guidelines.
- Content Reporting Policy.
- Other custom pages.

Administrators must be able to:

- Create, edit and delete pages.
- Configure URL slugs.
- Edit rich text content.
- Add headings, images, links and tables.
- Manage SEO metadata.
- Save drafts.
- Preview pages.
- Publish or unpublish pages.
- Schedule publication.
- Manage revision history.
- Restore previous content versions.
- Configure header and footer visibility.

Sanitize all rich text content before rendering.

Provide initial policy page templates, but identify them as requiring legal review and customization for the actual business and target jurisdictions.

### Blog management

Implement a complete blog system.

Public routes:

```text
/blog
/blog/{slug}
/blog/category/{slug}
```

Admin capabilities:

- Create, edit and delete blog posts.
- Rich text editor.
- Featured images.
- Authors.
- Blog categories and tags.
- SEO metadata.
- Draft and publish workflow.
- Scheduled publishing.
- Related articles.
- Reading time.
- Table of contents.
- Blog preview.
- Content revision history.
- Internal links to games and categories.
- Automatic sitemap inclusion.

Support gaming guides, game reviews, announcements, tips, recommendations, and educational content.

### FAQ management

Allow administrators to manage:

- Global FAQs.
- Game-specific FAQs.
- Category FAQs.
- Developer FAQs.
- FAQ groups.
- Question ordering.
- Visibility.

### Header and footer management

Create dynamic navigation management.

Support:

- Header menus.
- Sidebar menus.
- Footer sections.
- Internal links.
- External links.
- Social media links.
- Custom link ordering.
- Visibility toggles.

Do not hardcode all navigation and footer links.

---

## 14. Contact and Game Reporting System

Implement functional contact forms and game reporting.

Contact submissions should include:

- Name.
- Email.
- Subject.
- Message.
- Configurable inquiry type.

Game reporting should support:

- Game not loading.
- Broken controls.
- Inappropriate content.
- Copyright concerns.
- Misleading content.
- Advertising concerns.
- Other issues.

Administrators should be able to manage these submissions with status, internal notes, priority and resolution history.

Implement email notifications, spam protection and rate limiting.

---

## 15. Advanced SEO Architecture

SEO must be a core architectural requirement from the beginning.

Do not build the public website as a client-side-only SPA.

Use Next.js server rendering, static generation and incremental regeneration where appropriate.

Game descriptions, categories, navigation and blog content must be available in server-rendered HTML independently of the game canvas or iframe.

### Technical SEO

Implement:

- Server-side rendered public content.
- Static generation where appropriate.
- Dynamic metadata.
- Unique page titles.
- Unique meta descriptions.
- Canonical URLs.
- Open Graph metadata.
- Social sharing metadata.
- Clean URLs.
- XML sitemap.
- Sitemap index for large catalogs.
- Dynamic robots.txt.
- Configurable indexing rules.
- Proper HTTP status codes.
- 301 redirects for changed slugs.
- Custom 404 pages.
- Breadcrumb navigation.
- Semantic HTML.
- Internal linking.
- Image alt text.
- Pagination.
- Duplicate content prevention.
- Search Console verification configuration.
- Multilingual SEO readiness.

Example URL structure:

```text
/
/games
/games/car-racing
/category/racing
/category/action
/tag/multiplayer
/collection/best-online-games
/new-games
/popular-games
/trending-games
/blog
/blog/best-racing-games
/about-us
/contact-us
/privacy-policy
/terms-and-conditions
/submit-game
/faq
```

### Structured data

Implement valid JSON-LD structured data where appropriate:

- Organization.
- WebSite.
- BreadcrumbList.
- VideoGame.
- SoftwareApplication where applicable.
- BlogPosting.
- Article.
- FAQPage where appropriate.

Only include truthful, visible and applicable information.

Do not generate fake ratings, reviews or unsupported structured data to manipulate search rankings.

### SEO management in admin

Create a centralized SEO settings module for:

- Default title templates.
- Default meta descriptions.
- Default social sharing images.
- Canonical domain.
- Sitemap configuration.
- Redirect management.
- Robots configuration.
- Indexing controls.
- Search Console verification.
- Analytics integration.
- Per-page SEO overrides.
- Missing metadata reports.
- Broken internal links.

### Indexing rules

- Published games should be indexable by default.
- Draft, private and hidden games must not be exposed publicly.
- Admin pages must not be indexed.
- Game build asset URLs should not compete with game landing pages in search results.
- Search results and low-value filter combinations should generally be excluded from indexing.
- Only meaningful category and tag pages should be indexed.
- Sitemap entries must update after publication, unpublication, deletion and slug changes.

### Content quality

Provide meaningful game descriptions, original instructions, useful category content and genuinely helpful blog articles.

Do not generate thousands of thin, duplicate or keyword-stuffed pages.

Technical SEO should improve discoverability and indexability without making guarantees about search rankings.

---

## 16. Analytics and Reporting

Implement first-party platform analytics with privacy-conscious event collection.

Track:

- Page views.
- Game player loads.
- Game launch attempts.
- Successful game loads.
- Failed game loads.
- Game load duration.
- Play button clicks.
- Game sessions.
- Session duration where measurable.
- Game completion where SDK-supported.
- Favorites.
- Ratings.
- Search queries.
- Popular categories.
- Device distribution.
- Traffic sources where available.
- Game error rates.

Clearly distinguish iframe load events, user launch attempts and actual gameplay events.

Use background processing and aggregated reporting to avoid excessive synchronous database writes.

Allow administrators to filter reports by:

- Date range.
- Game.
- Category.
- Device.
- Country where permitted.
- Traffic source.
- Game type.

Support optional Google Analytics integration with appropriate consent handling.

Design popularity and trending calculations using configurable time windows and legitimate user activity. Include basic bot and abuse filtering.

---

## 17. Database Architecture

Design normalized relational schemas with appropriate relationships, constraints and indexes.

Core entities should include:

```text
users
roles
permissions
user_roles
role_permissions

games
game_builds
game_runtime_configs
game_media
game_categories
game_tags
game_faqs
game_ratings
game_favorites
game_reports

categories
tags
collections
collection_games

developers
game_submissions
submission_files
submission_reviews
submission_status_history

blog_posts
blog_categories
blog_tags
blog_authors
content_pages
content_revisions
faqs

ad_providers
ad_placements
ad_units
ad_campaigns
ad_reporting_snapshots

analytics_events
game_daily_statistics
site_daily_statistics

seo_metadata
url_redirects
navigation_menus
navigation_items
homepage_sections

media_assets
contact_submissions
site_settings
audit_logs
```

Adjust table structure according to actual domain requirements.

Enforce:

- Foreign key constraints.
- Unique slugs.
- Referential integrity.
- Appropriate composite indexes.
- Transactional publication workflows.
- Soft deletion where appropriate.
- Timestamp consistency.
- Safe migrations.
- Data retention policies.
- Efficient pagination.
- Prevention of N+1 queries.
- Concurrency-safe counters and state transitions.

Keep game binaries and media files in object storage rather than storing large files directly in the relational database.

---

## 18. Authentication, Authorization and Security

Implement secure authentication and role-based access control.

Suggested administrative roles:

- Super Admin.
- Administrator.
- Game Manager.
- Content Manager.
- SEO Manager.
- Advertising Manager.
- Submission Reviewer.
- Analytics Viewer.

Support granular permissions rather than relying only on hardcoded role names.

### General security

Implement:

- Secure password hashing.
- Secure HTTP-only cookies.
- Session expiration.
- CSRF protection.
- XSS prevention.
- SQL injection prevention.
- Strict request validation.
- API rate limiting.
- Secure CORS configuration.
- Security headers.
- Login brute-force protection.
- Optional administrator MFA.
- Audit logging.
- Secrets management.
- Secure upload authorization.
- Dependency vulnerability scanning.
- Least-privilege infrastructure access.

### Game isolation

Treat uploaded games as potentially malicious.

Implement:

- Separate game delivery origins.
- Per-game isolation where needed.
- Sandboxed iframes.
- Restrictive Permissions Policy.
- Game-specific Content Security Policy.
- Controlled external network access.
- Secure cross-origin messaging.
- Prevention of unauthorized top-level navigation.
- No access to admin or platform authentication cookies.
- Prevention of cross-game storage access.
- Restricted popup and download permissions.
- Private access to draft builds.
- Emergency game disablement.

Do not rely on iframe sandboxing or antivirus scanning alone.

Ensure administrators can preview untrusted games without exposing privileged admin sessions.

---

## 19. Performance and Scalability

Design the platform to support a growing game catalog and increasing concurrent traffic.

### Frontend optimization

Implement:

- Server-side rendering.
- Static generation.
- Incremental regeneration.
- Lazy-loaded game player.
- Responsive images.
- WebP and AVIF where supported.
- Image CDN.
- Code splitting.
- Optimized fonts.
- Minimal unnecessary JavaScript.
- Reserved advertisement dimensions to prevent layout shifts.
- Responsive rendering.
- Efficient API caching.

Target good Core Web Vitals at the 75th percentile where feasible:

- LCP: 2.5 seconds or less.
- INP: 200 milliseconds or less.
- CLS: 0.1 or less.

Measure the public landing-page experience separately from large game download times.

### Backend optimization

Implement:

- Redis caching where beneficial.
- Appropriate database indexes.
- Efficient API pagination.
- Background job processing.
- Connection pooling.
- Cache invalidation.
- Request timeouts.
- Idempotent job execution.
- Retry with exponential backoff.
- Dead-letter handling.
- Horizontal scalability.
- Graceful shutdown.

### Game delivery optimization

- Serve game builds through a CDN.
- Use immutable versioned URLs.
- Configure cache headers based on asset type.
- Support compressed assets correctly.
- Avoid downloading games before the user launches them.
- Avoid routing large game binaries through the application server.
- Track game delivery bandwidth and storage costs.
- Automatically clean unused temporary files.
- Support configurable inactive-build retention.

---

## 20. UI/UX Requirements

Create a polished gaming experience with an original visual identity.

The interface should feel modern, engaging and fast.

Include:

- Dark and light theme support.
- Responsive desktop, tablet and mobile layouts.
- Collapsible navigation.
- Visually attractive game grids.
- Consistent game card dimensions.
- Accessible typography.
- Loading skeletons.
- Meaningful empty states.
- Error states.
- Toast notifications.
- Smooth but lightweight animations.
- Fullscreen game experience.
- Keyboard accessibility.
- Touch-friendly interactions.
- Reduced-motion support.
- Clear distinction between advertisements and games.

Create a reusable design system with consistent colors, spacing, typography, buttons, cards, forms, tables and dialogs.

Allow administrators to configure branding, logos, favicon, site name and selected theme settings.

Avoid copying Poki or CrazyGames pixel-for-pixel.

---

## 21. Global Platform Settings

Create a centralized settings module covering:

- Website name.
- Logo.
- Favicon.
- Contact information.
- Social media accounts.
- Default theme.
- Homepage configuration.
- Default SEO settings.
- Email configuration.
- Advertising configuration.
- Game upload size limits.
- Allowed game types.
- Submission availability.
- Registration availability.
- Maintenance mode.
- Storage retention.
- Analytics settings.
- Consent configuration.
- Default game player behavior.
- Feature flags.

All settings must be validated and persisted.

Sensitive credentials should remain protected and must not be exposed through public settings endpoints.

---

## 22. Error Handling and Edge Cases

Cover real-world scenarios such as:

- Invalid ZIP files.
- Missing game entry points.
- Nested ZIP directories.
- Unsupported game builds.
- Malicious game files.
- Failed malware scanning.
- Interrupted uploads.
- Large Unity builds.
- Incorrect WASM MIME types.
- Incorrect compression headers.
- Game asset loading failures.
- External iframe restrictions.
- WebGL unsupported devices.
- Game loading timeouts.
- Mobile orientation incompatibility.
- Game version deployment failures.
- Concurrent publication requests.
- Duplicate game slugs.
- Category deletion with existing games.
- Broken external game URLs.
- Advertisement provider outages.
- Advertisement blockers.
- Missing consent.
- Storage failures.
- Database failures.
- Cache invalidation failures.
- Duplicate developer submissions.
- Unauthorized draft access.

Implement centralized, consistent error responses and appropriate user-facing messages.

Do not expose stack traces, secrets or internal infrastructure details to public users.

---

## 23. Testing Requirements

Implement comprehensive automated testing.

### Unit tests

Cover:

- Game detection logic.
- Upload validation.
- Archive extraction security.
- Publication rules.
- Permissions.
- SEO metadata generation.
- Advertising provider configuration.
- Analytics calculations.
- URL validation.
- Submission workflows.

### Integration tests

Cover:

- Database operations.
- Upload and processing workflows.
- Object storage.
- Background jobs.
- Authentication.
- Game publication.
- Build rollback.
- CMS operations.
- Advertising configuration.
- Cache invalidation.

### End-to-end tests

Use Playwright or an equivalent framework.

Required scenarios:

1. Admin logs in.
2. Admin creates a category.
3. Admin uploads a real Unity WebGL game ZIP.
4. System processes the game successfully.
5. Admin previews the game.
6. Admin adds game metadata.
7. Admin publishes the game.
8. User discovers and plays the game.
9. Admin uploads a new game version.
10. Admin rolls back to an older version.
11. Admin unpublishes the game.
12. The game becomes unavailable on public routes.
13. Admin integrates a Phaser game.
14. Admin integrates a standard HTML5 Canvas game.
15. Admin integrates an authorized external iframe game.
16. Developer submits a game.
17. Admin reviews and converts the submission into a draft.
18. Admin publishes a blog.
19. Admin configures advertising placements.
20. Sitemap and metadata update correctly.
21. Unauthorized access to draft assets is prevented.
22. Malicious archive extraction is prevented.
23. Advertising failure does not interrupt gameplay.

Test desktop and mobile browsers.

Do not mark game-engine support as verified unless an actual representative build has been successfully tested.

---

## 24. Deployment and DevOps

Provide a complete local development and production deployment setup.

Include:

- Dockerfiles.
- Docker Compose.
- Environment variable examples.
- PostgreSQL configuration.
- Redis configuration.
- Object storage configuration.
- S3-compatible local development storage.
- Nginx reverse proxy configuration.
- Unity WebGL hosting headers.
- HTTPS configuration guidance.
- CDN configuration guidance.
- Database migrations.
- Seed scripts.
- CI/CD workflows.
- Automated test execution.
- Health-check endpoints.
- Readiness checks.
- Structured logging.
- Monitoring and alerting.
- Database backups.
- Object storage backups or retention configuration.
- Deployment rollback documentation.
- Disaster recovery documentation.

Support deployment on DigitalOcean, AWS, or other compatible infrastructure providers without unnecessary vendor lock-in.

---

## 25. Implementation Phases

Implement the platform in incremental, independently testable phases.

**Phase 1 — Foundation**

- Monorepo setup.
- Database architecture.
- Authentication.
- Authorization.
- Shared UI.
- Public website layout.
- Admin panel layout.
- Infrastructure configuration.

**Phase 2 — Universal Game Management**

- Game CRUD.
- Categories and tags.
- Media management.
- ZIP and folder uploads.
- Object storage.
- Background processing.
- Security scanning.
- Game adapters.
- Game versioning.
- Preview and publication.

**Phase 3 — Public Gaming Experience**

- Homepage.
- Game listing.
- Category pages.
- Game details.
- Universal game player.
- Search.
- Favorites.
- Recently played games.
- Responsive layouts.

**Phase 4 — SEO and CMS**

- Dynamic metadata.
- Sitemap.
- Robots configuration.
- Redirect management.
- Structured data.
- Dynamic pages.
- Blogs.
- FAQs.
- Navigation and footer management.

**Phase 5 — Advertising and Monetization**

- Advertising provider architecture.
- Display ad placements.
- H5 game advertising adapters.
- Consent management.
- Admin advertising settings.
- Reporting integrations.

**Phase 6 — Developer Submission System**

- Public submission portal.
- Secure submission uploads.
- Review workflows.
- Developer communication.
- Draft game conversion.

**Phase 7 — Analytics and Administration**

- Game analytics.
- Popularity calculations.
- Admin reporting.
- Advertising reports.
- Audit logs.
- Platform settings.

**Phase 8 — Production Hardening**

- Security review.
- Performance optimization.
- Automated testing.
- Browser compatibility testing.
- Accessibility review.
- Load testing.
- Deployment.
- Documentation.

---

## 26. Mandatory Engineering Instructions

Follow these instructions throughout implementation:

- Analyze the architecture before writing code.
- Explain major architectural decisions and trade-offs.
- Use strict TypeScript.
- Follow SOLID, DRY, KISS and separation-of-concerns principles.
- Avoid unnecessary microservices and overengineering.
- Use feature-based modular architecture.
- Keep business logic independent of controllers and UI components.
- Use explicit and validated API contracts.
- Avoid hardcoded business configuration.
- Reuse shared utilities and components.
- Implement proper loading, success, empty and error states.
- Implement real database persistence.
- Do not use mock data as a replacement for actual functionality.
- Do not leave critical functionality as TODOs or placeholders.
- Do not silently ignore errors.
- Protect existing functionality from regressions.
- Document external dependencies requiring credentials or provider approval.
- Keep the system extensible for future game engines and advertising providers.
- Do not claim implementation is complete unless the corresponding functionality has been tested.
- Clearly distinguish implemented, tested and externally blocked features.

---

## 27. Expected Deliverables

Before implementation, provide:

1. Functional and non-functional requirements.
2. Architecture design.
3. Architectural decisions and trade-offs.
4. Complete directory structure.
5. Database ER diagram.
6. Database schema.
7. API endpoint documentation.
8. Game upload and deployment architecture.
9. Universal game adapter design.
10. Advertising provider architecture.
11. Security threat model.
12. SEO implementation strategy.
13. Infrastructure and deployment plan.
14. Phase-wise implementation plan.

Then implement:

- Complete public gaming website.
- Complete admin panel.
- Functional backend APIs.
- Database migrations.
- Universal game player.
- ZIP and folder upload system.
- Game build processing and deployment.
- Game versioning and rollback.
- Dynamic CMS.
- Blog management.
- Advertising management.
- Developer submission portal.
- Analytics and reporting.
- Security controls.
- Automated tests.
- Deployment configurations.
- Developer documentation.

The final result must allow a non-technical administrator to upload a browser-ready game ZIP, configure its information, assign categories, preview it, publish it, manage its advertising and SEO settings, and make it available on the live website without requiring any changes to the platform's source code.

Build this as a long-term commercial gaming platform, not a simple gaming website.

Prioritize scalability, maintainability, security, performance, SEO, monetization, extensibility and operational reliability throughout the implementation.
