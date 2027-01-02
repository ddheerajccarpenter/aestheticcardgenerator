# Aesthetic Card Studio

A browser-based editor for creating quote cards, typography layouts, posters, and 3D card compositions.

[**Open Studio**](https://aestheticcardgenerator.pages.dev) · [Templates](https://aestheticcardgenerator.pages.dev/templates) · [Guides](https://aestheticcardgenerator.pages.dev/guides) · [Source Code](https://github.com/ddheerajccarpenter/aestheticcardgenerator)

![Astro](https://img.shields.io/badge/Astro-7-BC52EE?style=flat-square&logo=astro&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Cloudflare Pages](https://img.shields.io/badge/Cloudflare_Pages-F38020?style=flat-square&logo=cloudflare&logoColor=white)

---

## Overview

Aesthetic Card Studio has two editing workspaces:

| Workspace | Purpose |
|---|---|
| Card Creator | Design cards using typography, colors, layouts, and textures. |
| Freeform Canvas | Create layered compositions with images, text, and decorative elements. |

The studio also includes reusable design presets, a texture library, custom font support, and image export tools.

## Features

### Card Creator

- Live typography editing.
- Font size, letter spacing, line height, and alignment controls.
- Custom card dimensions and aspect ratios.
- Background and text color controls.
- Color palette extraction from uploaded images.
- 3D card preview using Three.js.
- Social media safe zones and print guides.

### Freeform Canvas

- Add and arrange text, images, and decorative elements.
- Move, resize, rotate, duplicate, delete, and lock layers.
- Replace images while preserving their existing layout properties.
- Snap objects to an 8px grid.
- Contextual layer toolbar.
- Import `.ttf`, `.otf`, `.woff`, and `.woff2` fonts.
- Local font storage using IndexedDB.
- Browser-based background removal using `@imgly/background-removal`.

### Textures and Elements

**Textures**
- Paper grain and handmade cotton.
- Film grain and noise.
- Risograph effects.
- Metallic surfaces.
- Concrete textures.

**Elements**
- Geometric shapes.
- Editorial frames.
- Seals and stamps.
- Floral graphics.
- Minimal symbols.
- Astrological marks.

### Export

**Formats:** PNG, WebP, JPEG.

| Resolution | Output |
|---|---:|
| 2× | Twice the document dimensions |
| 4K | 3840px |
| 8K | 7680px |
| 16K | 15360px |

Additional options include transparent 3D card renders and export settings independent of the editor interface.

## Design Presets

| Preset | Style | Ratios |
|---|---|---|
| Swiss Editorial | Grid layouts and typography | 1:1, 4:5 |
| Vintage Risograph | Paper grain and halftones | 4:5, 9:16 |
| Neon Cyberpunk | Dark surfaces and bright accents | 16:9, 1:1 |
| Minimal Poetry | Typography and negative space | 1:1, 3:4 |
| Collector Card | Metadata and foil details | 2.5:3.5, 3:4 |
| Brutalist Poster | Bold type and structured borders | 9:16, 3:4 |

## Design System

The application uses a dark neutral interface with warm accent colors.

| Token | Value |
|---|---|
| Background | `#101114` |
| Surface | `#181A1E` |
| Secondary Surface | `#202228` |
| Accent | `#E2D9C8` |
| Divider | `#34353A` |

**Typography**

- Murecho — Display headings.
- Funnel Sans — Navigation and labels.
- SamsungOne — Controls and body text.

Application interface colors remain separate from the editable card palette.

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Astro 7 |
| UI | React 19 |
| Language | TypeScript 6 |
| Build tooling | Vite |
| Styling | Tailwind CSS 4, custom CSS |
| 3D rendering | Three.js |
| Background removal | `@imgly/background-removal` |
| Image export | `html-to-image` |
| Local persistence | IndexedDB and browser storage |
| Deployment | Cloudflare Pages |
| Deployment CLI | Wrangler |

## Project Structure

```text
aestheticcardgenerator/
│
├── public/
│   ├── fonts/
│   ├── _headers
│   ├── _redirects
│   ├── ads.txt
│   ├── robots.txt
│   ├── sitemap.xml
│   └── llms.txt
│
├── src/
│   ├── components/
│   ├── data/
│   ├── dev/
│   ├── engines/
│   ├── layouts/
│   ├── pages/
│   ├── services/
│   ├── types/
│   ├── utils/
│   ├── views/
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
│
├── astro.config.mjs
├── package.json
├── tsconfig.json
├── wrangler.jsonc
└── README.md
```

## Local Processing and Privacy

- No account registration is required.
- Editing and image composition happen in the browser.
- Custom fonts and supported editor data use local browser storage.
- Background removal runs through browser-side processing.
- Processing models and external resources may require an internet connection.

## Development

**Requirements:** Node.js `>=22.23.4` and npm.

Clone the repository:

```bash
git clone https://github.com/ddheerajccarpenter/aestheticcardgenerator.git

cd aestheticcardgenerator

npm install
```

**Development server**

```bash
npm run dev
```

**Build**

```bash
npm run build
```

**Lint**

```bash
npm run lint
```

**Tests**

```bash
npm test
```

**Local production preview**

```bash
npm run preview
```

**Deploy to Cloudflare Pages**

```bash
npm run deploy
```

## Deployment

Hosted on Cloudflare Pages.

- Static Astro build.
- Cloudflare routing and response headers.
- `robots.txt` and `sitemap.xml`.
- Search engine metadata and crawler resources.

**Production:** [aestheticcardgenerator.pages.dev](https://aestheticcardgenerator.pages.dev)

## Contact

For bug reports, feedback, or suggestions:

[ddheerajcarpenter@gmail.com](mailto:ddheerajcarpenter@gmail.com)

---

**Aesthetic Card Studio** · [GitHub](https://github.com/ddheerajccarpenter/aestheticcardgenerator) · [Website](https://aestheticcardgenerator.pages.dev)
