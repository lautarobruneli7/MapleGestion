// Genera el sitio estático de GitHub Pages: portada + documentación renderizada desde los .md del repo.
// Uso: node build.mjs [--out ../_site]    Variables opcionales: REPO_URL, SITE_TITLE, BASE_PATH (p. ej. /MapleGestion/).
// La demo del frontend se compila aparte (ver .github/workflows/pages.yml) dentro de <out>/demo/.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const outArg = process.argv.indexOf('--out');
const out = resolve(here, outArg > 0 ? process.argv[outArg + 1] : '../_site');
const repoUrl = (process.env.REPO_URL || 'https://github.com/lautarobruneli7/MapleGestion').replace(/\/$/, '');
const title = process.env.SITE_TITLE || 'Sistema de gestión';
const basePath = process.env.BASE_PATH || '/MapleGestion/';

/** Documentos publicados: origen en el repo → página del sitio. */
const DOCS = [
  { src: 'docs/especificacion-funcional.md', page: 'especificacion.html', nav: 'Especificación' },
  { src: 'README.md', page: 'guia-tecnica.html', nav: 'Guía técnica' },
];

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function render(md) {
  const toc = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }) {
        const id = slug(text);
        if (depth === 2 || depth === 3) toc.push({ id, depth, text: text.replace(/`/g, '').replace(/\s*\[[OBI]\]/g, '') });
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}">#</a>${this.parser.parseInline(tokens)}</h${depth}>\n`;
      },
      link({ href, tokens }) {
        const doc = DOCS.find((d) => href.replace(/^\.?\//, '') === d.src);
        const isRel = !/^(https?:|mailto:|#)/.test(href);
        const target = doc ? doc.page : isRel ? `${repoUrl}/blob/main/${href.replace(/^\.?\//, '')}` : href;
        return `<a href="${esc(target)}">${this.parser.parseInline(tokens)}</a>`;
      },
    },
  });
  // Envuelve las tablas para que scrolleen en pantallas chicas.
  const html = marked.parse(md).replace(/<table>/g, '<div class="table-wrap"><table>').replace(/<\/table>/g, '</table></div>');
  return { html, toc };
}

function layout({ page, heading, body, wide = false }) {
  const nav = [{ page: 'index.html', nav: 'Inicio' }, ...DOCS, { page: 'demo/', nav: 'Demo' }]
    .map((d) => `<a href="${d.page}"${d.page === page ? ' aria-current="page"' : ''}>${d.nav}</a>`)
    .join('');
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(heading)} · ${esc(title)}</title>
<meta name="description" content="Sistema de gestión comercial y de producción para imprentas: NestJS, PostgreSQL y React.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%2324508f'/%3E%3Cpath d='M9 22V10h6a4 4 0 010 8H9' stroke='white' stroke-width='3' fill='none'/%3E%3C/svg%3E">
<link rel="stylesheet" href="site.css">
</head>
<body>
<header class="top"><div class="wrap">
  <a class="brand" href="index.html"><span class="logo">G</span>${esc(title)}</a>
  <nav>${nav}<a class="gh" href="${repoUrl}">GitHub</a></nav>
</div></header>
<main class="${wide ? 'wrap' : 'wrap doc'}">${body}</main>
<footer><div class="wrap">Generado automáticamente desde <a href="${repoUrl}">el repositorio</a> en cada push a <code>main</code>.</div></footer>
</body>
</html>
`;
}

function docPage(d) {
  const md = readFileSync(join(root, d.src), 'utf8');
  const { html, toc } = render(md);
  const h1 = md.match(/^#\s+(.+)$/m)?.[1] ?? d.nav;
  const tocHtml = toc.length
    ? `<aside class="toc"><strong>En esta página</strong>${toc.map((t) => `<a class="d${t.depth}" href="#${t.id}">${esc(t.text)}</a>`).join('')}<a class="src" href="${repoUrl}/blob/main/${d.src}">Ver en GitHub</a></aside>`
    : '';
  return layout({ page: d.page, heading: h1, body: `<div class="doc-grid">${tocHtml}<article class="prose">${html}</article></div>`, wide: true });
}

function home() {
  const features = [
    ['Clientes y contactos', 'Personas y empresas, con varios contactos, vendedor asignado y origen del cliente.'],
    ['Productos', 'Catálogo con IVA por producto o exento.'],
    ['Presupuestos', 'Varias cotizaciones por cantidad, moneda y vencimiento. Estados de pendiente a aprobado, rechazado o cancelado.'],
    ['Órdenes', 'Se generan al aprobar una cotización. Seguimiento por estados, prioridad y fecha de entrega.'],
  ];
  const roadmap = [
    ['done', 'MVP comercial', 'Clientes, productos, presupuestos con cotizaciones, aprobación que genera la orden.'],
    ['next', 'Órdenes y producción', 'Tickets por sector y máquina, panel del operario con sesiones de tiempo.'],
    ['next', 'Stock y suministros', 'Materiales, insumos y movimientos.'],
    ['next', 'Cotizador automático', 'Precio por costos de máquinas, materiales, procesos y márgenes.'],
    ['next', 'Calidad, expedición y comisiones', ''],
  ];
  const body = `
<section class="hero">
  <p class="eyebrow">ERP + CRM para imprentas y gráficas</p>
  <h1>Presupuestos, órdenes y producción en un solo lugar</h1>
  <p class="lead">Sistema propio de gestión, construido con NestJS, PostgreSQL y React. Esta página se publica sola desde el repositorio e incluye una demo navegable con datos ficticios.</p>
  <div class="cta">
    <a class="btn primary" href="demo/">Probar la demo</a>
    <a class="btn" href="especificacion.html">Leer la especificación</a>
    <a class="btn ghost" href="${repoUrl}">Ver el código</a>
  </div>
  <p class="note">La demo corre entera en tu navegador: no hay servidor detrás y los cambios quedan guardados solo en tu equipo.</p>
</section>

<section>
  <h2>Qué hace hoy</h2>
  <div class="cards">${features.map(([t, d]) => `<div class="card"><h3>${t}</h3><p>${d}</p></div>`).join('')}</div>
</section>

<section class="two">
  <div>
    <h2>Hoja de ruta</h2>
    <ol class="roadmap">${roadmap.map(([s, t, d]) => `<li class="${s}"><strong>${t}</strong>${d ? `<span>${d}</span>` : ''}</li>`).join('')}</ol>
  </div>
  <div>
    <h2>Stack</h2>
    <ul class="stack">
      <li><b>API</b> NestJS + TypeScript, autenticación JWT con roles</li>
      <li><b>Base de datos</b> PostgreSQL con Drizzle ORM y migraciones versionadas</li>
      <li><b>Frontend</b> React + Vite</li>
      <li><b>Deploy</b> GitHub Actions → GitHub Pages (portada, docs y demo)</li>
    </ul>
    <h2>Documentación</h2>
    <ul class="docs">${DOCS.map((d) => `<li><a href="${d.page}">${d.nav}</a></li>`).join('')}</ul>
  </div>
</section>`;
  return layout({ page: 'index.html', heading: 'Inicio', body, wide: true });
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), home());
for (const d of DOCS) writeFileSync(join(out, d.page), docPage(d));
copyFileSync(join(here, 'site.css'), join(out, 'site.css'));
writeFileSync(join(out, '.nojekyll'), '');
writeFileSync(
  join(out, '404.html'),
  // Pages sirve este archivo para cualquier ruta inexistente, desde cualquier profundidad: los enlaces van absolutos.
  layout({ page: '', heading: 'Página no encontrada', body: `<section class="hero"><h1>Página no encontrada</h1><p class="lead">La dirección no existe o cambió.</p><div class="cta"><a class="btn primary" href="${basePath}">Ir al inicio</a></div></section>`, wide: true })
    .replace('<link rel="stylesheet" href="site.css">', `<link rel="stylesheet" href="${basePath}site.css">`)
    .replace(/href="(index\.html|especificacion\.html|guia-tecnica\.html|demo\/)"/g, `href="${basePath}$1"`),
);
console.log(`Sitio generado en ${out}`);
