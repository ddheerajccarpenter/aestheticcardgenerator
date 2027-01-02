# Aesthetic Card Studio

A browser-based editor for creating typography-focused cards, quote graphics, posters, and 3D card renders.

[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-F38020?style=flat-square&logo=cloudflare&logoColor=white)](https://pages.cloudflare.com/)

**Live website:** [aestheticcardgenerator.pages.dev](https://aestheticcardgenerator.pages.dev)

**Templates:** [Browse templates](https://aestheticcardgenerator.pages.dev/templates)  
**Guides:** [Read the guides](https://aestheticcardgenerator.pages.dev/guides)

---

## Overview

Aesthetic Card Studio provides two editing modes:

- **Card Creator:** Create cards using text, typography controls, layouts, colors, and textures.
- **Freeform Canvas:** Build compositions using images, text, decorative elements, and custom fonts.

Projects are processed in the browser, with local storage used for saving supported editing data and assets.

## Features

### Card Creator

- Live text editing with font size, letter spacing, line height, and alignment controls.
- Adjustable card dimensions and aspect ratios.
- Six predefined design directions.
- Custom background and text colors.
- Photo-based color palette extraction.
- Three.js preview with cursor-based tilt and lighting.
- Safe-zone guides for social media formats and print layouts.

### Freeform Canvas

- Add and arrange text, images, and decorative elements.
- Replace images while preserving their position, dimensions, and rotation.
- Move, resize, rotate, duplicate, delete, and lock layers.
- Snap objects to an 8px grid.
- Contextual toolbar for common layer actions.
- Import custom `.ttf`, `.otf`, `.woff`, and `.woff2` fonts.
- Store imported fonts locally using IndexedDB.
- Background removal using `@imgly/background-removal`, with supported local processing options.

### Textures and Elements

The editor includes a library of procedural textures and decorative elements.

**Textures include:**
- Paper grain and handmade cotton
- Noise and film grain
- Risograph effects
- Metallic surfaces
- Concrete textures

**Decorative elements include:**
- Geometric shapes
- Editorial frames
- Seals and stamps
- Floral graphics
- Minimalist symbols
- Astrological marks

### Export

Export finished designs in:

- PNG
- WebP
- JPEG

Available output sizes include:

| Export size | Resolution |
|---|---:|
| 2x | 2× document dimensions |
| 4K | 3840px |
| 8K | 7680px |
| 16K | 15360px |

Additional export features:
- Transparent 3D card renders.
- Separate export settings for image format and resolution.
- Workspace guides and editor controls excluded from the exported artwork.
- Consistent filenames for downloaded files.

## Design Presets

The studio includes six predefined art directions.

| Preset | Description | Suggested ratios |
|---|---|---|
| Swiss Editorial | Grid-based layouts and strong typography | 1:1, 4:5 |
| Vintage Risograph | Paper textures and halftone effects | 4:5, 9:16 |
| Neon Cyberpunk | Dark backgrounds and bright accent colors | 16:9, 1:1 |
| Minimal Poetry | Simple layouts with generous spacing | 1:1, 3:4 |
| Collector Card | Metadata, labels, and foil-style details | 2.5:3.5, 3:4 |
| Brutalist Poster | Bold typography and structured borders | 9:16, 3:4 |

Custom card colors and backgrounds do not affect the application interface.

## Interface Design

The interface uses a dark, neutral color palette with warm accent colors.

| Purpose | Color |
|---|---|
| Main background | `#101114` |
| Surface | `#181A1E` |
| Elevated surface | `#202228` |
| Primary accent | `#E2D9C8` |
| Dividers | `#34353A` |

### Typography

- **Murecho:** Headings and display text.
- **Funnel Sans:** Labels, badges, and navigation.
- **SamsungOne Bold:** Controls and body text.

The editor workspace and exported artwork use separate styling. This prevents interface elements, guidelines, and ambient lighting from appearing in the final image.

## Technology Stack

| Area | Technology |
|---|---|
| Frontend | React 19 |
| Language | TypeScript 6 |
| Build tool | Vite 8 |
| Styling | Vanilla CSS and Tailwind CSS |
| 3D rendering | Three.js |
| Background removal | `@imgly/background-removal` |
| Image export | `html-to-image` |
| Local storage | IndexedDB |
| Deployment | Cloudflare Pages |

### Project Structure

```text
aestheticcardgenerator/
├── src/
│   ├── components/
│   │   ├── Navigation
│   │   ├── ComparisonDock
│   │   ├── Icons
│   │   └── Modals
│   │
│   ├── views/
│   │   ├── Studio
│   │   ├── CanvasEditor
│   │   ├── Templates
│   │   ├── Guides
│   │   └── Legal
│   │
│   ├── engines/
│   │   ├── Export
│   │   ├── ThreeDStage
│   │   ├── SnapGrid
│   │   └── AmbientStage
│   │
│   ├── services/
│   │   ├── FontManager
│   │   └── ProjectAutoSave
│   │
│   ├── data/
│   │   ├── Textures
│   │   ├── Elements
│   │   └── Templates
│   │
│   ├── utils/
│   │   ├── PaletteExtractor
│   │   └── Filters
│   │
│   ├── types/
│   └── index.css
│
├── public/
├── vite.config.ts
└── wrangler.jsonc
```

## Local Processing and Privacy

Aesthetic Card Studio does not require user accounts or a project database.

- Text editing and image composition happen in the browser.
- Uploaded images are processed locally.
- Custom fonts and supported project data can be stored in IndexedDB.
- Background removal uses browser-side processing.
- No server-side project storage is required.

Any external resources required to load the application or its processing models may still require an internet connection.

## SEO and Deployment

The project is deployed using Cloudflare Pages.

The public deployment includes:

- `sitemap.xml` with 28 configured routes.
- `robots.txt` for crawler access.
- SPA routing configuration.
- Cloudflare deployment headers and rules.

**Production URL:**  
https://aestheticcardgenerator.pages.dev

## Contact

For feedback, bug reports, or feature requests:

**Email:** [ddheerajcarpenter@gmail.com](mailto:ddheerajcarpenter@gmail.com)

---

*Aesthetic Card Studio — Create, edit, and export your designs in the browser.*
